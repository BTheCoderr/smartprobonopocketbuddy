import Foundation
import UserNotifications

enum CheckInStorage {
  private static let key = "checkIn"
  static func load() -> CheckIn? {
    UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(CheckIn.self, from: $0) }
  }
  static func save(_ value: CheckIn?) {
    UserDefaults.standard.set(value.flatMap { try? JSONEncoder().encode($0) }, forKey: key)
  }
}

/// Local notifications on the wearer's own Watch. Nothing is sent to anyone.
enum Reminders {
  private static let ids = ["checkin.0", "checkin.1", "checkin.2"]

  static func request() async -> Bool {
    (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
  }

  static func allowed() async -> Bool {
    await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .authorized
  }

  static func schedule(_ checkIn: CheckIn?) {
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: ids)
    center.removeDeliveredNotifications(withIdentifiers: ids)
    guard let checkIn else { return }
    for (id, date) in zip(ids, checkIn.reminders) {
      let delay = date.timeIntervalSinceNow
      guard delay > 0 else { continue }
      let content = UNMutableNotificationContent()
      content.title = "Time to check in"
      content.body = "Open PocketBuddy to end or extend your timer."
      content.sound = .default
      center.add(UNNotificationRequest(identifier: id, content: content,
        trigger: UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)))
    }
  }
}
