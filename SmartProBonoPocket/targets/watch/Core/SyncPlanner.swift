import Foundation

/// Decides what to send. Pure, so every offline and duplicate case can be tested.
enum SyncPlanner {
  /// A capture the system says it delivered, but the iPhone has not confirmed, is resent after this.
  static let resendAfter: TimeInterval = 10 * 60
  /// Confirmed captures leave the Watch after this. The iPhone copy is not affected.
  static let keepConfirmed: TimeInterval = 7 * 24 * 60 * 60

  /// Oldest first. `inFlight` is what WatchConnectivity still holds in its own queue.
  static func toSend(_ captures: [Capture], inFlight: Set<UUID>, now: Date) -> [Capture] {
    captures.filter { capture in
      guard !inFlight.contains(capture.id) else { return false }
      switch capture.delivery {
      case .open, .onPhone: return false
      case .saved: return true
      case .queued(let at):
        // A clock moved backwards must not block a resend forever.
        let age = now.timeIntervalSince(at)
        return age >= resendAfter || age < 0
      }
    }.sorted { $0.capturedAt < $1.capturedAt }
  }

  static func expired(_ captures: [Capture], now: Date) -> [Capture] {
    captures.filter {
      if case .onPhone(let at) = $0.delivery { return now.timeIntervalSince(at) >= keepConfirmed }
      return false
    }
  }
}
