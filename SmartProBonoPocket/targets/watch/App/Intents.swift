import AppIntents

struct MarkMomentIntent: AppIntent {
  static let title: LocalizedStringResource = "Mark a Moment"
  static let description = IntentDescription("Saves the current time as a new record on your Watch.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    AppModel.shared.start()
    AppModel.shared.markMoment()
    return .result()
  }
}

struct OpenCheckInIntent: AppIntent {
  static let title: LocalizedStringResource = "Open Check-In Timer"
  static let description = IntentDescription("Opens your personal check-in timer.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    AppModel.shared.start()
    AppModel.shared.path = [.checkIn]
    return .result()
  }
}

struct PocketBuddyShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: MarkMomentIntent(), phrases: ["Mark a moment in \(.applicationName)"],
                shortTitle: "Mark Moment", systemImageName: "bookmark.fill")
    AppShortcut(intent: OpenCheckInIntent(), phrases: ["Open my \(.applicationName) check-in"],
                shortTitle: "Check-In", systemImageName: "timer")
  }
}
