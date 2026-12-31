#if DEBUG
import SwiftUI

/// The simulator cannot change Watch text size, so CI sets it here.
struct DemoTextSize: ViewModifier {
  @ViewBuilder func body(content: Content) -> some View {
    if UserDefaults.standard.bool(forKey: "demoLargeText") {
      content.dynamicTypeSize(.accessibility2)
    } else {
      content
    }
  }
}

/// Fictional data for rendering screens in CI: `-demoScreen <name>`. Not in release builds.
@MainActor
struct Demo {
  let name: String
  let store: CaptureStore
  var captures: [Capture] = []
  var checkIn: CheckIn?

  static var requested: Demo? {
    guard let name = UserDefaults.standard.string(forKey: "demoScreen") else { return nil }
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    guard let store = try? CaptureStore(root: root) else { return nil }
    var demo = Demo(name: name, store: store)
    let now = Date()
    func at(_ minutesAgo: Double) -> Date { now.addingTimeInterval(-minutesAgo * 60) }
    if name != "home" && name != "empty" {
      demo.captures = [
        Capture(capturedAt: now),
        Capture(kind: .accident, capturedAt: at(38), note: "Gray sedan stopped short ahead of me.",
                place: Place(latitude: 0, longitude: 0, accuracy: 12, recordedAt: now), delivery: .queued(at: now)),
        Capture(kind: .workplace, capturedAt: at(190), voice: VoiceNote(fileName: "a.aac", duration: 84, bytes: 9),
                delivery: .onPhone(at: now)),
        Capture(kind: .familyExchange, capturedAt: at(1500), delivery: .onPhone(at: now)),
      ]
      demo.captures.forEach { try? store.save($0) }
    }
    if name == "checkin-running" { demo.checkIn = CheckIn(minutes: 30, now: at(6)) }
    if name == "checkin-due" { demo.checkIn = CheckIn(minutes: 30, now: at(31)) }
    return demo
  }

  func present(in model: AppModel) {
    switch name {
    case "capture": model.path = [.capture(captures[0].id)]
    case "sent": model.path = [.capture(captures[1].id)]
    case "history", "empty": model.path = [.history]
    case "checkin", "checkin-running", "checkin-due": model.path = [.checkIn]
    case "notice":
      UserDefaults.standard.set(false, forKey: "recordingNoticeAccepted")
      model.showsRecorder = true
    case "record", "recording":
      UserDefaults.standard.set(true, forKey: "recordingNoticeAccepted")
      if name == "recording" { model.recorder.demo(elapsed: 84) }
      model.showsRecorder = true
    default: break
    }
  }
}
#endif
