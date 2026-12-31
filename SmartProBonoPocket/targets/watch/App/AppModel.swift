import Foundation
import Observation
import WatchKit

@MainActor
@Observable
final class AppModel {
  static let shared = AppModel()

  enum Route: Hashable {
    case capture(UUID)
    case history
    case kind(UUID)
    case checkIn
  }

  private(set) var captures: [Capture] = []
  private(set) var unreadable = 0
  private(set) var checkIn: CheckIn?
  var remindersAllowed = true
  var path: [Route] = []
  var showsRecorder = false
  var alert: String?

  let recorder = VoiceRecorder()
  let locator = PlaceFinder()
  private var store: CaptureStore?
  private var started = false
  private var syncs = true

  private init() {}

  func start() {
    guard !started else { return }
    started = true
    #if DEBUG
    if let demo = Demo.requested {
      syncs = false
      store = demo.store
      captures = demo.captures
      checkIn = demo.checkIn
      demo.present(in: self)
      return
    }
    #endif
    do {
      store = try CaptureStore.standard()
    } catch {
      alert = "Storage on this Watch is unavailable. New records cannot be saved."
    }
    reload()
    recoverInterruptedRecordings()
    checkIn = CheckInStorage.load()
    PhoneLink.shared.onAcknowledged = { [weak self] ids in self?.confirm(ids) }
    PhoneLink.shared.onReady = { [weak self] in self?.sync() }
    PhoneLink.shared.activate()
  }

  func becameActive() {
    start()
    guard syncs else { return }
    reload()
    sync()
    if checkIn != nil { Task { remindersAllowed = await Reminders.allowed() } }
  }

  func enteredBackground() {
    guard syncs, !recorder.isRecording else { return }
    sealOpenCaptures()
    sync()
  }

  // MARK: Captures

  var today: [Capture] { captures.filter { Calendar.current.isDateInToday($0.capturedAt) } }

  func capture(_ id: UUID) -> Capture? { captures.first { $0.id == id } }

  /// Saves first, then shows the details. Leaving at any point keeps the record.
  func markMoment() {
    let capture = Capture()
    guard persist(capture) else { return }
    WKInterfaceDevice.current().play(.success)
    showsRecorder = false
    path = [.capture(capture.id)]
  }

  func update(_ id: UUID, _ change: (inout Capture) -> Void) {
    guard var next = capture(id), next.isOpen else { return }
    change(&next)
    if next.note.count > Capture.noteLimit { next.note = String(next.note.prefix(Capture.noteLimit)) }
    persist(next)
  }

  func finish(_ id: UUID) {
    seal(id)
    path = []
    sync()
  }

  func addPlace(to id: UUID) async {
    do {
      let place = try await locator.find()
      update(id) { $0.place = place }
    } catch PlaceFinder.Failure.denied {
      alert = "Location is off for PocketBuddy. You can turn it on in Settings on your Watch."
    } catch {
      alert = "Couldn’t find your location. The record is still saved."
    }
  }

  func delete(_ capture: Capture) {
    do {
      PhoneLink.shared.cancel(capture.id)
      try store?.delete(capture)
      captures.removeAll { $0.id == capture.id }
    } catch {
      alert = "Couldn’t delete this record. Try again."
    }
  }

  // MARK: Recording

  func startRecording() async {
    guard let store else { return }
    // The record exists before the audio, so an interrupted recording is still accounted for.
    let id = UUID()
    let fileName = "\(id.uuidString).aac"
    guard await recorder.requestPermission() else {
      alert = "Microphone access is off for PocketBuddy. You can turn it on in Settings on your Watch."
      return
    }
    let capture = Capture(id: id, voice: VoiceNote(fileName: fileName, duration: 0, bytes: 0))
    guard persist(capture) else { return }
    do {
      try recorder.start(id: id, url: store.audioURL(fileName: fileName)) { [weak self] duration in
        self?.recordingEnded(id, duration: duration)
      }
      WKInterfaceDevice.current().play(.start)
    } catch {
      delete(capture)
      alert = "Recording couldn’t start. Nothing was recorded."
    }
  }

  private func recordingEnded(_ id: UUID, duration: TimeInterval) {
    guard let store, let capture = capture(id), let voice = capture.voice else { return }
    let bytes = store.audioBytes(fileName: voice.fileName)
    WKInterfaceDevice.current().play(.stop)
    showsRecorder = false
    guard bytes > 0 else {
      delete(capture)
      alert = "No audio was captured, so nothing was saved."
      return
    }
    update(id) { $0.voice = VoiceNote(fileName: voice.fileName, duration: duration, bytes: bytes) }
    path = [.capture(id)]
  }

  /// If the app was ended mid-recording, keep whatever audio reached storage.
  private func recoverInterruptedRecordings() {
    guard let store else { return }
    for capture in captures where capture.isOpen {
      guard let voice = capture.voice, voice.bytes == 0 else { continue }
      let bytes = store.audioBytes(fileName: voice.fileName)
      update(capture.id) {
        if bytes > 0 {
          let seconds = VoiceRecorder.duration(of: store.audioURL(fileName: voice.fileName))
          $0.voice = VoiceNote(fileName: voice.fileName, duration: seconds, bytes: bytes)
          $0.note = "Recording was interrupted. The audio may be incomplete."
        } else {
          $0.voice = nil
          $0.note = "Recording was interrupted before any audio was saved."
        }
      }
    }
  }

  // MARK: Check-in

  func startCheckIn(minutes: Int) async {
    remindersAllowed = await Reminders.request()
    setCheckIn(CheckIn(minutes: minutes))
    WKInterfaceDevice.current().play(.start)
  }

  func extendCheckIn() {
    guard var next = checkIn else { return }
    next.extend()
    setCheckIn(next)
    WKInterfaceDevice.current().play(.click)
  }

  func endCheckIn() {
    setCheckIn(nil)
    WKInterfaceDevice.current().play(.success)
  }

  private func setCheckIn(_ value: CheckIn?) {
    checkIn = value
    guard syncs else { return }
    CheckInStorage.save(value)
    Reminders.schedule(value)
  }

  // MARK: Storage and sync

  private func reload() {
    guard let store else { return }
    do {
      let result = try store.load()
      captures = result.captures
      unreadable = result.unreadable
    } catch {
      alert = "Records couldn’t be read. Nothing was changed."
    }
  }

  @discardableResult
  private func persist(_ capture: Capture) -> Bool {
    do {
      guard let store else { throw CocoaError(.fileWriteUnknown) }
      try store.save(capture)
      captures.removeAll { $0.id == capture.id }
      captures.append(capture)
      captures.sort { $0.capturedAt > $1.capturedAt }
      return true
    } catch {
      WKInterfaceDevice.current().play(.failure)
      alert = "Not saved. Your Watch may be out of storage."
      return false
    }
  }

  private func seal(_ id: UUID) {
    update(id) { $0.delivery = .saved }
  }

  private func sealOpenCaptures() {
    let recording = recorder.recordingID
    for capture in captures where capture.isOpen && capture.id != recording { seal(capture.id) }
  }

  func sync(now: Date = Date()) {
    guard syncs, let store, PhoneLink.shared.canQueue else { return }
    for old in SyncPlanner.expired(captures, now: now) { delete(old) }
    for capture in SyncPlanner.toSend(captures, inFlight: PhoneLink.shared.inFlight, now: now) {
      let audio = capture.voice.map { store.audioURL(fileName: $0.fileName) }
      guard PhoneLink.shared.queue(capture, audio: audio) else { continue }
      var sent = capture
      sent.delivery = .queued(at: now)
      persist(sent)
    }
  }

  private func confirm(_ ids: Set<UUID>) {
    for capture in captures where ids.contains(capture.id) && !capture.isOpen && !capture.isOnPhone {
      var confirmed = capture
      confirmed.delivery = .onPhone(at: Date())
      persist(confirmed)
    }
  }
}
