import Foundation
#if canImport(CryptoKit)
import CryptoKit
#else
import Crypto
#endif
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

public enum VaultError: String, Error {
  /// Keychain cannot be read yet (before the first unlock after a restart). Retry later.
  case locked = "VAULT_LOCKED"
  /// Sealed files exist but their key does not. Never create a replacement key silently.
  case keyMissing = "VAULT_KEY_MISSING"
  /// The file was sealed with a different key from the one now in the Keychain.
  case keyMismatch = "VAULT_KEY_MISMATCH"
  case keychain = "VAULT_KEYCHAIN"
  /// Both stored copies failed authentication or have an unknown format.
  case corrupt = "VAULT_CORRUPT"
  case notFound = "VAULT_NOT_FOUND"
  case invalidName = "VAULT_INVALID_NAME"
  case io = "VAULT_IO"
}

public protocol VaultKeyStore {
  /// nil means definitely absent. Any uncertainty must throw instead.
  func load() throws -> SymmetricKey?
  /// Must fail, not replace, when a key already exists.
  func create() throws -> SymmetricKey
  func delete() throws
}

public struct VaultEntry {
  public let name: String
  public let text: String?
  public let error: VaultError?
  /// True when the main copy was unreadable and the second copy was used.
  public let recovered: Bool
}

/// One sealed file per record, plus a second identical copy for damage recovery.
///
/// File: "PBV1" | 8-byte key ID | 12-byte nonce | ciphertext | 16-byte tag.
/// The header, collection and name are authenticated, so a file cannot be passed off as another record.
public final class VaultEngine: @unchecked Sendable {
  private static let magic = Data("PBV1".utf8)
  private static let headerLength = 12
  private static let temporaryPrefix = ".tmp-"
  private let root: URL
  private let keys: VaultKeyStore
  private let lock = NSLock()
  private let files = FileManager.default

  public init(root: URL, keys: VaultKeyStore) {
    self.root = root
    self.keys = keys
  }

  /// "present", "none" (nothing stored yet), "missing" (sealed data without its key) or "locked".
  public func status() throws -> String {
    try locked {
      do {
        if try keys.load() != nil { return "present" }
      } catch VaultError.locked {
        return "locked"
      }
      return try hasSealedFiles() ? "missing" : "none"
    }
  }

  public func names(collection: String) throws -> [String] {
    try locked { try storedNames(collection) }
  }

  public func write(collection: String, name: String, text: String) throws {
    try write(collection: collection, name: name, data: Data(text.utf8))
  }

  /// For binary content such as recordings. The whole value is held in memory while it is sealed.
  public func write(collection: String, name: String, data: Data) throws {
    try locked {
      let directory = try directoryURL(collection)
      try check(name)
      let key = try keyForWriting()
      let sealed = try seal(data, key: key, collection: collection, name: name)
      try makeDirectory(directory)
      try replace(directory.appendingPathComponent(name + ".pbv"), with: sealed)
      // The record is durable now. A failed second copy is repaired on the next read.
      try? replace(directory.appendingPathComponent(name + ".pbm"), with: sealed)
    }
  }

  public func read(collection: String, name: String) throws -> VaultEntry {
    try entry(name, load(collection: collection, name: name))
  }

  public func readData(collection: String, name: String) throws -> Data {
    try load(collection: collection, name: name).data
  }

  private func load(collection: String, name: String) throws -> Opened {
    try locked {
      let directory = try directoryURL(collection)
      try check(name)
      guard try storedNames(collection).contains(name) else { throw VaultError.notFound }
      return try open(directory: directory, collection: collection, name: name, key: requiredKey())
    }
  }

  /// Damaged records are reported individually so one bad file cannot hide the others.
  public func readAll(collection: String) throws -> [VaultEntry] {
    try locked {
      let directory = try directoryURL(collection)
      let names = try storedNames(collection)
      if names.isEmpty { return [] }
      let key = try requiredKey()
      return names.map { name in
        do { return try entry(name, open(directory: directory, collection: collection, name: name, key: key)) }
        catch { return VaultEntry(name: name, text: nil, error: error as? VaultError ?? .io, recovered: false) }
      }
    }
  }

  /// The second copy goes first: an interrupted deletion leaves a visible record, never a hidden leftover.
  public func remove(collection: String, name: String) throws {
    try locked {
      let directory = try directoryURL(collection)
      try check(name)
      for suffix in [".pbm", ".pbv"] {
        let file = directory.appendingPathComponent(name + suffix)
        if unlink(file.path) != 0 && errno != ENOENT { throw VaultError.io }
      }
      syncDirectory(directory)
    }
  }

  /// Deletes the key first, so any file that survives an interruption is already unreadable.
  public func destroy() throws {
    try locked {
      try keys.delete()
      if files.fileExists(atPath: root.path) {
        do { try files.removeItem(at: root) } catch { throw VaultError.io }
      }
    }
  }

  private typealias Opened = (data: Data, recovered: Bool)

  private func entry(_ name: String, _ opened: Opened) throws -> VaultEntry {
    guard let text = String(data: opened.data, encoding: .utf8) else { throw VaultError.corrupt }
    return VaultEntry(name: name, text: text, error: nil, recovered: opened.recovered)
  }

  // MARK: - Keys

  private func requiredKey() throws -> SymmetricKey {
    guard let key = try keys.load() else { throw VaultError.keyMissing }
    return key
  }

  private func keyForWriting() throws -> SymmetricKey {
    if let key = try keys.load() { return key }
    if try hasSealedFiles() { throw VaultError.keyMissing }
    return try keys.create()
  }

  private func keyID(_ key: SymmetricKey) -> Data {
    Data(HMAC<SHA256>.authenticationCode(for: Data("pocketbuddy.vault.key-id".utf8), using: key)).prefix(8)
  }

  // MARK: - Sealing

  private func context(_ header: Data, _ collection: String, _ name: String) -> Data {
    header + Data("|\(collection)|\(name)".utf8)
  }

  private func seal(_ plain: Data, key: SymmetricKey, collection: String, name: String) throws -> Data {
    let header = Self.magic + keyID(key)
    guard let box = try AES.GCM.seal(plain, using: key, authenticating: context(header, collection, name)).combined else {
      throw VaultError.io
    }
    return header + box
  }

  private func unseal(_ file: Data, key: SymmetricKey, collection: String, name: String) throws -> Data {
    guard file.count >= Self.headerLength + 28, file.prefix(4) == Self.magic else { throw VaultError.corrupt }
    let header = Data(file.prefix(Self.headerLength))
    guard let box = try? AES.GCM.SealedBox(combined: Data(file.dropFirst(Self.headerLength))) else { throw VaultError.corrupt }
    guard let plain = try? AES.GCM.open(box, using: key, authenticating: context(header, collection, name)) else {
      throw header.suffix(8) == keyID(key) ? VaultError.corrupt : VaultError.keyMismatch
    }
    return plain
  }

  private func open(directory: URL, collection: String, name: String, key: SymmetricKey) throws -> Opened {
    let main = directory.appendingPathComponent(name + ".pbv")
    let copy = directory.appendingPathComponent(name + ".pbm")
    let mainData = try contents(main)
    let copyData = try contents(copy)
    var failure = VaultError.corrupt
    if let mainData = mainData {
      do {
        let data = try unseal(mainData, key: key, collection: collection, name: name)
        if copyData != mainData { try? replace(copy, with: mainData) }
        return (data, false)
      } catch { failure = error as? VaultError ?? .corrupt }
    }
    if let copyData = copyData, let data = try? unseal(copyData, key: key, collection: collection, name: name) {
      try? replace(main, with: copyData)
      return (data, true)
    }
    throw failure
  }

  // MARK: - Files

  private func locked<T>(_ work: () throws -> T) rethrows -> T {
    lock.lock()
    defer { lock.unlock() }
    return try work()
  }

  private func check(_ value: String) throws {
    let allowed = value.utf8.allSatisfy { byte in
      (48...57).contains(byte) || (65...90).contains(byte) || (97...122).contains(byte) || byte == 45 || byte == 95
    }
    guard allowed, (1...100).contains(value.utf8.count) else { throw VaultError.invalidName }
  }

  private func directoryURL(_ collection: String) throws -> URL {
    try check(collection)
    return root.appendingPathComponent(collection, isDirectory: true)
  }

  private func entries(_ directory: URL) throws -> [String] {
    guard files.fileExists(atPath: directory.path) else { return [] }
    do { return try files.contentsOfDirectory(atPath: directory.path) } catch { throw VaultError.io }
  }

  private func storedNames(_ collection: String) throws -> [String] {
    let directory = try directoryURL(collection)
    var names = Set<String>()
    for file in try entries(directory) {
      if file.hasPrefix(Self.temporaryPrefix) {
        // Left by an interrupted write. It was never confirmed to the user and holds only ciphertext.
        try? files.removeItem(at: directory.appendingPathComponent(file))
      } else if file.hasSuffix(".pbv") || file.hasSuffix(".pbm") {
        names.insert(String(file.dropLast(4)))
      }
    }
    return names.sorted()
  }

  private func hasSealedFiles() throws -> Bool {
    for collection in try entries(root) where (try? check(collection)) != nil {
      if try !storedNames(collection).isEmpty { return true }
    }
    return false
  }

  /// nil means the file does not exist. Unreadable files throw, so they are never treated as absent.
  private func contents(_ file: URL) throws -> Data? {
    guard files.fileExists(atPath: file.path) else { return nil }
    do { return try Data(contentsOf: file) } catch { throw VaultError.io }
  }

  private var protection: [FileAttributeKey: Any] {
    #if os(iOS)
    // Matches the Keychain key: available after the first unlock, so capture works while the phone is locked.
    return [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
    #else
    return [:]
    #endif
  }

  private func makeDirectory(_ directory: URL) throws {
    do { try files.createDirectory(at: directory, withIntermediateDirectories: true, attributes: protection) }
    catch { throw VaultError.io }
  }

  /// Write, flush, then rename: a crash leaves either the old file or the new one, never a partial file.
  private func replace(_ destination: URL, with data: Data) throws {
    let directory = destination.deletingLastPathComponent()
    let temporary = directory.appendingPathComponent(Self.temporaryPrefix + UUID().uuidString)
    do {
      guard files.createFile(atPath: temporary.path, contents: nil, attributes: protection) else { throw VaultError.io }
      let handle = try FileHandle(forWritingTo: temporary)
      defer { try? handle.close() }
      try handle.write(contentsOf: data)
      #if canImport(Darwin)
      if fcntl(handle.fileDescriptor, F_FULLFSYNC) == -1 { try handle.synchronize() }
      #else
      try handle.synchronize()
      #endif
      guard rename(temporary.path, destination.path) == 0 else { throw VaultError.io }
    } catch {
      try? files.removeItem(at: temporary)
      throw VaultError.io
    }
    syncDirectory(directory)
  }

  private func syncDirectory(_ directory: URL) {
    let descriptor = openReadOnly(directory.path)
    if descriptor >= 0 { _ = fsync(descriptor); _ = close(descriptor) }
  }
}

/// Outside the class so that it calls the system function, not VaultEngine.open.
private func openReadOnly(_ path: String) -> Int32 { open(path, O_RDONLY) }
