import AVFoundation
import Foundation
import Observation

/// Records only after a tap, and only while the recording screen is showing.
@MainActor
@Observable
final class VoiceRecorder: NSObject {
  static let limit: TimeInterval = 60 * 60

  private(set) var recordingID: UUID?
  private(set) var startedAt: Date?
  /// Recent input levels, 0...1, written around the dial. Zero until heard.
  private(set) var levels = [Double](repeating: 0, count: 72)
  @ObservationIgnored private var samples = 0
  var isRecording: Bool { recordingID != nil }

  @ObservationIgnored private var recorder: AVAudioRecorder?
  @ObservationIgnored private var onEnd: ((TimeInterval) -> Void)?
  @ObservationIgnored private var meter: Task<Void, Never>?
  @ObservationIgnored private var observer: NSObjectProtocol?

  func requestPermission() async -> Bool { await AVAudioApplication.requestRecordPermission() }

  func start(id: UUID, url: URL, onEnd: @escaping (TimeInterval) -> Void) throws {
    guard !isRecording else { throw CocoaError(.featureUnsupported) }
    let audio = AVAudioSession.sharedInstance()
    try audio.setCategory(.record, mode: .default)
    try audio.setActive(true)
    // An .aac stream stays playable if the app is ended mid-recording. An .m4a would not.
    let recorder = try AVAudioRecorder(url: url, settings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVSampleRateKey: 22_050,
      AVNumberOfChannelsKey: 1,
      AVEncoderBitRateKey: 32_000,
    ])
    recorder.isMeteringEnabled = true
    recorder.delegate = self
    guard recorder.record(forDuration: Self.limit) else {
      try? audio.setActive(false)
      throw CocoaError(.fileWriteUnknown)
    }
    // Encrypted at rest, but still writable if the Watch locks while recording.
    try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUnlessOpen],
                                           ofItemAtPath: url.path)
    self.recorder = recorder
    self.onEnd = onEnd
    recordingID = id
    startedAt = Date()
    observer = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: audio, queue: .main
    ) { [weak self] note in
      let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
      guard raw == AVAudioSession.InterruptionType.began.rawValue else { return }
      Task { @MainActor in self?.stop() }
    }
    meter = Task { [weak self] in
      while !Task.isCancelled {
        self?.readLevel()
        try? await Task.sleep(for: .milliseconds(120))
      }
    }
  }

  func stop() { finish() }

  private func finish() {
    guard isRecording else { return }
    let duration = startedAt.map { min(Date().timeIntervalSince($0), Self.limit) } ?? 0
    let done = onEnd
    meter?.cancel()
    if let observer { NotificationCenter.default.removeObserver(observer) }
    recorder?.delegate = nil
    recorder?.stop()
    recorder = nil
    observer = nil
    onEnd = nil
    recordingID = nil
    startedAt = nil
    levels = levels.map { _ in 0 }
    samples = 0
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    done?(duration)
  }

  private func readLevel() {
    guard let recorder else { return }
    recorder.updateMeters()
    levels[samples % levels.count] = max(0, min(1, Double(recorder.averagePower(forChannel: 0) + 50) / 50))
    samples += 1
  }

  static func duration(of url: URL) -> TimeInterval {
    guard let file = try? AVAudioFile(forReading: url), file.fileFormat.sampleRate > 0 else { return 0 }
    return Double(file.length) / file.fileFormat.sampleRate
  }

  #if DEBUG
  func demo(elapsed: TimeInterval) {
    recordingID = UUID()
    startedAt = Date().addingTimeInterval(-elapsed)
    levels = levels.indices.map { abs(sin(Double($0) * 1.7) * cos(Double($0) * 0.37)) }
  }
  #endif
}

extension VoiceRecorder: AVAudioRecorderDelegate {
  nonisolated func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
    Task { @MainActor in finish() }
  }
  nonisolated func audioRecorderEncodeErrorDidOccur(_ recorder: AVAudioRecorder, error: Error?) {
    Task { @MainActor in finish() }
  }
}
