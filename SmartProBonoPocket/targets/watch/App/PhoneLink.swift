import Foundation
import WatchConnectivity
import WatchKit

/// Uses only WatchConnectivity's persistent queues, which survive app exit, restarts and lost connection.
@MainActor
final class PhoneLink: NSObject {
  static let shared = PhoneLink()

  var onAcknowledged: ((Set<UUID>) -> Void)?
  var onReady: (() -> Void)?
  private var waiting: [WKWatchConnectivityRefreshBackgroundTask] = []
  private var session: WCSession { .default }

  func activate() {
    guard WCSession.isSupported() else { return }
    session.delegate = self
    session.activate()
  }

  var canQueue: Bool {
    WCSession.isSupported() && session.activationState == .activated && session.isCompanionAppInstalled
  }

  var inFlight: Set<UUID> {
    let notes = session.outstandingUserInfoTransfers.compactMap { Self.id(in: $0.userInfo) }
    let files = session.outstandingFileTransfers.compactMap { Self.id(in: $0.file.metadata) }
    return Set(notes + files)
  }

  func queue(_ capture: Capture, audio: URL?) -> Bool {
    guard canQueue, let payload = try? WatchContract.encode(capture) else { return false }
    let message = [WatchContract.payloadKey: payload, "id": capture.id.uuidString]
    if let audio {
      guard FileManager.default.fileExists(atPath: audio.path) else { return false }
      session.transferFile(audio, metadata: message)
    } else {
      session.transferUserInfo(message)
    }
    return true
  }

  func cancel(_ id: UUID) {
    guard WCSession.isSupported() else { return }
    session.outstandingUserInfoTransfers.filter { Self.id(in: $0.userInfo) == id }.forEach { $0.cancel() }
    session.outstandingFileTransfers.filter { Self.id(in: $0.file.metadata) == id }.forEach { $0.cancel() }
  }

  nonisolated func finishWhenDrained(_ task: WKWatchConnectivityRefreshBackgroundTask) {
    Task { @MainActor in
      waiting.append(task)
      drain()
    }
  }

  private func drain() {
    guard session.activationState == .activated, !session.hasContentPending else { return }
    waiting.forEach { $0.setTaskCompletedWithSnapshot(false) }
    waiting = []
  }

  private static func id(in message: [String: Any]?) -> UUID? {
    (message?["id"] as? String).flatMap(UUID.init(uuidString:))
  }
}

extension PhoneLink: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState,
                           error: Error?) {
    Task { @MainActor in
      if state == .activated { onReady?() }
      drain()
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    let ids = WatchContract.acknowledgedIDs(in: userInfo)
    Task { @MainActor in
      if !ids.isEmpty { onAcknowledged?(ids) }
      drain()
    }
  }

  nonisolated func sessionCompanionAppInstalledDidChange(_ session: WCSession) {
    Task { @MainActor in onReady?() }
  }
}
