import Foundation

/// A personal reminder on this Watch. It contacts nobody, and the UI says so.
struct CheckIn: Codable, Equatable {
  static let choices = [5, 15, 30, 45, 60, 90, 120, 180]
  static let extensionMinutes = 15

  let startedAt: Date
  var endsAt: Date

  init(minutes: Int, now: Date = Date()) {
    startedAt = now
    endsAt = now.addingTimeInterval(TimeInterval(minutes * 60))
  }

  func isDue(at now: Date) -> Bool { now >= endsAt }

  /// Extends from the end if time remains, otherwise from now, so it never extends into the past.
  mutating func extend(now: Date = Date()) {
    endsAt = max(endsAt, now).addingTimeInterval(TimeInterval(Self.extensionMinutes * 60))
  }

  /// First reminder at the end, then two nudges.
  var reminders: [Date] { [0, 120, 300].map { endsAt.addingTimeInterval($0) } }
}
