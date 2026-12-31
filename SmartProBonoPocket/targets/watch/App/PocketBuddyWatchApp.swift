import SwiftUI
import WatchKit

@main
struct PocketBuddyWatchApp: App {
  @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var delegate
  @Environment(\.scenePhase) private var scenePhase
  @State private var model = AppModel.shared

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(model)
        .tint(Theme.teal)
        #if DEBUG
        .modifier(DemoTextSize())
        #endif
    }
    .onChange(of: scenePhase) { _, phase in
      switch phase {
      case .active: model.becameActive()
      case .background: model.enteredBackground()
      default: break
      }
    }
  }
}

final class WatchAppDelegate: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    Task { @MainActor in AppModel.shared.start() }
  }

  /// Keeps connectivity wake-ups alive until every waiting confirmation is read.
  func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
    for task in backgroundTasks {
      if let connectivity = task as? WKWatchConnectivityRefreshBackgroundTask {
        PhoneLink.shared.finishWhenDrained(connectivity)
      } else {
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }
}
