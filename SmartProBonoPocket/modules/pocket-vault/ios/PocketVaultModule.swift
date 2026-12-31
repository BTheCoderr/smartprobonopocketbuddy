import ExpoModulesCore
import Foundation
import LocalAuthentication

/// Shared by the JavaScript bridge and other native code, such as Watch delivery.
public enum PocketVault {
  public static let shared: VaultEngine = {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return VaultEngine(root: support.appendingPathComponent("PocketVault", isDirectory: true), keys: KeychainKeyStore())
  }()
}

public class PocketVaultModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PocketVault")

    AsyncFunction("status") { () throws -> String in
      try coded { try PocketVault.shared.status() }
    }

    AsyncFunction("names") { (collection: String) throws -> [String] in
      try coded { try PocketVault.shared.names(collection: collection) }
    }

    AsyncFunction("write") { (collection: String, name: String, text: String) throws in
      try coded { try PocketVault.shared.write(collection: collection, name: name, text: text) }
    }

    AsyncFunction("read") { (collection: String, name: String) throws -> [String: Any] in
      try coded { payload(try PocketVault.shared.read(collection: collection, name: name)) }
    }

    AsyncFunction("readAll") { (collection: String) throws -> [[String: Any]] in
      try coded { try PocketVault.shared.readAll(collection: collection).map(payload) }
    }

    AsyncFunction("remove") { (collection: String, name: String) throws in
      try coded { try PocketVault.shared.remove(collection: collection, name: name) }
    }

    AsyncFunction("destroy") { () throws in
      try coded { try PocketVault.shared.destroy() }
    }

    // Face ID or Touch ID with the device passcode as fallback.
    AsyncFunction("authenticate") { (reason: String, promise: Promise) in
      let context = LAContext()
      var error: NSError?
      guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
        promise.resolve("unavailable")
        return
      }
      context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, _ in
        promise.resolve(success ? "success" : "failed")
      }
    }
  }
}

private func payload(_ entry: VaultEntry) -> [String: Any] {
  var result: [String: Any] = ["name": entry.name, "recovered": entry.recovered]
  if let text = entry.text { result["text"] = text }
  if let error = entry.error { result["error"] = error.rawValue }
  return result
}

/// Error codes only. Messages must never carry record content.
private func coded<T>(_ work: () throws -> T) throws -> T {
  do { return try work() } catch {
    let code = (error as? VaultError ?? .io).rawValue
    throw Exception(name: "PocketVaultError", description: "Vault operation failed: \(code)", code: code)
  }
}
