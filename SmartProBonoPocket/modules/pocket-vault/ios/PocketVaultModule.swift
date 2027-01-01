import ExpoModulesCore
import Foundation
import LocalAuthentication
import UIKit

/// Shared by the JavaScript bridge and other native code, such as Watch delivery.
public enum PocketVault {
  public static let shared = engine("PocketVault", KeychainKeyStore())

  /// Contacts, session history and similar app data. It has its own key, so losing or erasing one
  /// store never blocks the other: someone must be able to add an emergency contact even while
  /// their old incident notes cannot be opened.
  public static let personal = engine("PocketVaultPersonal", KeychainKeyStore(service: "com.bferrell514.smartpocketbuddy.vault.personal"))
  fileprivate static let personalCollection = "personal"

  fileprivate static func holding(_ collection: String) -> VaultEngine {
    collection == personalCollection ? personal : shared
  }

  private static func engine(_ folder: String, _ keys: VaultKeyStore) -> VaultEngine {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return VaultEngine(root: support.appendingPathComponent(folder, isDirectory: true), keys: keys)
  }
}

public class PocketVaultModule: Module {
  /// UIKit does not keep its delegate alive.
  private var saver: BackupSaver?

  public func definition() -> ModuleDefinition {
    Name("PocketVault")

    AsyncFunction("status") { () throws -> String in
      try coded { try PocketVault.shared.status() }
    }

    AsyncFunction("names") { (collection: String) throws -> [String] in
      try coded { try PocketVault.holding(collection).names(collection: collection) }
    }

    AsyncFunction("write") { (collection: String, name: String, text: String) throws in
      try coded { try PocketVault.holding(collection).write(collection: collection, name: name, text: text) }
    }

    AsyncFunction("read") { (collection: String, name: String) throws -> [String: Any] in
      try coded { payload(try PocketVault.holding(collection).read(collection: collection, name: name)) }
    }

    AsyncFunction("readAll") { (collection: String) throws -> [[String: Any]] in
      try coded { try PocketVault.holding(collection).readAll(collection: collection).map(payload) }
    }

    AsyncFunction("remove") { (collection: String, name: String) throws in
      try coded { try PocketVault.holding(collection).remove(collection: collection, name: name) }
    }

    AsyncFunction("destroy") { () throws in
      try coded { try PocketVault.shared.destroy() }
    }

    AsyncFunction("personalStatus") { () throws -> String in
      try coded { try PocketVault.personal.status() }
    }

    AsyncFunction("personalDestroy") { () throws in
      try coded { try PocketVault.personal.destroy() }
    }

    // Seals text with the owner's password and returns a temporary file to save.
    AsyncFunction("exportBackup") { (text: String, password: String, fileName: String) throws -> String in
      try coded { try BackupExport.write(text, password: password, fileName: fileName).absoluteString }
    }

    // Opens Files so the owner can choose a place. Resolves true only after the file is saved there.
    AsyncFunction("saveBackupExport") { (uri: String, promise: Promise) in
      guard self.saver == nil, let url = URL(string: uri), url.isFileURL,
            let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("BACKUP_FAILED", "The Files screen could not be opened.")
        return
      }
      let saver = BackupSaver { [weak self] saved in
        self?.saver = nil
        promise.resolve(saved)
      }
      self.saver = saver
      let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
      picker.delegate = saver
      picker.presentationController?.delegate = saver
      presenter.present(picker, animated: true)
    }.runOnQueue(.main)

    AsyncFunction("discardBackupExports") { () in
      BackupExport.discard()
    }

    AsyncFunction("openBackup") { (uri: String, password: String) throws -> String in
      try coded { try BackupExport.read(uri, password: password) }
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

private final class BackupSaver: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private var finish: ((Bool) -> Void)?

  init(finish: @escaping (Bool) -> Void) { self.finish = finish }

  private func done(_ saved: Bool) {
    let finish = self.finish
    self.finish = nil
    finish?(saved)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { done(!urls.isEmpty) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { done(false) }
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { done(false) }
}

/// Holds only sealed files, briefly, while the owner chooses where to keep one.
private enum BackupExport {
  private static let folder = FileManager.default.temporaryDirectory.appendingPathComponent("PocketBackup", isDirectory: true)

  static func write(_ text: String, password: String, fileName: String) throws -> URL {
    discard()
    let sealed = try BackupFile.seal(Data(text.utf8), password: password)
    let file = folder.appendingPathComponent((fileName as NSString).lastPathComponent)
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try sealed.write(to: file, options: .atomic)
    } catch { throw BackupError.failed }
    return file
  }

  static func discard() { try? FileManager.default.removeItem(at: folder) }

  static func read(_ uri: String, password: String) throws -> String {
    guard let url = URL(string: uri), url.isFileURL else { throw BackupError.failed }
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize else { throw BackupError.failed }
    guard size <= BackupFile.maximumSize else { throw BackupError.notABackup }
    guard let data = try? Data(contentsOf: url) else { throw BackupError.failed }
    guard let text = String(data: try BackupFile.open(data, password: password), encoding: .utf8) else { throw BackupError.damaged }
    return text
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
    let code = (error as? BackupError)?.rawValue ?? (error as? VaultError ?? .io).rawValue
    throw Exception(name: "PocketVaultError", description: "Vault operation failed: \(code)", code: code)
  }
}
