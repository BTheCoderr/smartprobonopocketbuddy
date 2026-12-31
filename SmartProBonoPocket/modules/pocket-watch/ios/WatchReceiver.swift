import ExpoModulesCore
import Foundation
import WatchConnectivity

/// Starts with the app, including background launches, so deliveries never wait for JavaScript.
public class PocketWatchAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication,
                          didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    WatchReceiver.shared.activate()
    return true
  }
}

final class WatchReceiver: NSObject, WCSessionDelegate {
  static let shared = WatchReceiver()
  static let changed = Notification.Name("PocketWatchChanged")

  let inbox: WatchInbox? = {
    guard let base = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                  appropriateFor: nil, create: true) else { return nil }
    let root = base.appendingPathComponent("WatchInbox", isDirectory: true)
    guard let records = try? ProtectedFileRecords(folder: root.appendingPathComponent("records")) else { return nil }
    return try? WatchInbox(records: records, audio: root.appendingPathComponent("audio"))
  }()

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  var status: [String: Bool] {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated else {
      return ["supported": WCSession.isSupported(), "paired": false, "installed": false]
    }
    return ["supported": true, "paired": WCSession.default.isPaired,
            "installed": WCSession.default.isWatchAppInstalled]
  }

  private func accept(_ message: [String: Any], file: URL?, session: WCSession) {
    guard let payload = message["pocketbuddy.capture"] as? String, let inbox else { return }
    // On failure nothing is acknowledged, so the Watch keeps its copy and sends again.
    guard let id = try? inbox.receive(payload: payload, file: file) else { return }
    session.transferUserInfo(["pocketbuddy.ack": [id]])
    NotificationCenter.default.post(name: Self.changed, object: nil)
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    accept(userInfo, file: nil, session: session)
  }

  /// The system deletes the file when this returns, so it is copied synchronously.
  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    accept(file.metadata ?? [:], file: file.fileURL, session: session)
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
               error: Error?) {
    NotificationCenter.default.post(name: Self.changed, object: nil)
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    NotificationCenter.default.post(name: Self.changed, object: nil)
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
