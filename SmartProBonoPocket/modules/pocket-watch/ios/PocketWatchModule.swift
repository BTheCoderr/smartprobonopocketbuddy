import ExpoModulesCore
import Foundation

public class PocketWatchModule: Module {
  private var observer: NSObjectProtocol?

  private func inbox() throws -> WatchInbox {
    guard let inbox = WatchReceiver.shared.inbox else { throw NSError(domain: "PocketWatch", code: 1) }
    return inbox
  }

  public func definition() -> ModuleDefinition {
    Name("PocketWatch")
    Events("onChange")

    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(
        forName: WatchReceiver.changed, object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onChange", [:]) }
    }
    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }

    Function("status") { () -> [String: Bool] in WatchReceiver.shared.status }
    AsyncFunction("pending") { () throws -> [String] in try self.inbox().pending() }
    AsyncFunction("complete") { (id: String) throws in try self.inbox().complete(id: id) }
    AsyncFunction("audioIds") { () throws -> [String] in try self.inbox().audioIDs() }
    AsyncFunction("audioUri") { (id: String) throws -> String? in
      try self.inbox().audioURL(id: id)?.absoluteString
    }
    AsyncFunction("deleteAudio") { (id: String) throws in try self.inbox().deleteAudio(id: id) }
  }
}
