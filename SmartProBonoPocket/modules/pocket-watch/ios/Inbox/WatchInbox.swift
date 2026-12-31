import Foundation

/// The part of PocketVault's engine used here, so the inbox can be tested without a Keychain.
protocol SealedStorage {
  func write(collection: String, name: String, data: Data) throws
  func readData(collection: String, name: String) throws -> Data
  func names(collection: String) throws -> [String]
  func remove(collection: String, name: String) throws
}

/// Holds Watch deliveries, encrypted, until the app has saved them as incidents.
/// The Watch is told "received" only after the vault has written them.
final class WatchInbox {
  enum Failure: Error { case invalidPayload, unsupportedVersion, incompleteAudio }

  static let version = 1
  static let maxPayloadBytes = 64 * 1024
  private static let records = "watch-inbox"
  private static let audio = "watch-audio"
  private static let removed = "watch-audio-removed"

  private struct Header: Decodable {
    struct Voice: Decodable { var bytes: Int }
    var v: Int
    var id: String
    var voice: Voice?
  }

  private let vault: SealedStorage
  /// Holds one decrypted recording while it is played or shared.
  private let playback: URL
  private let files = FileManager.default
  private let lock = NSLock()

  init(vault: SealedStorage, playback: URL) {
    self.vault = vault
    self.playback = playback
    clearPlayback()
  }

  /// Returns the ID that is now safe to acknowledge. Throws if it was not stored.
  @discardableResult
  func receive(payload: String, file: URL? = nil) throws -> String {
    lock.lock()
    defer { lock.unlock() }
    guard payload.utf8.count <= Self.maxPayloadBytes,
          let header = try? JSONDecoder().decode(Header.self, from: Data(payload.utf8)),
          let id = try? clean(header.id) else { throw Failure.invalidPayload }
    guard header.v == Self.version else { throw Failure.unsupportedVersion }

    // Audio the user deleted here must not come back with a repeated delivery.
    if let voice = header.voice, try !vault.names(collection: Self.removed).contains(id) {
      if let file {
        let data = try Data(contentsOf: file)
        guard voice.bytes > 0, data.count == voice.bytes else { throw Failure.incompleteAudio }
        try vault.write(collection: Self.audio, name: id, data: data)
      } else {
        throw Failure.incompleteAudio
      }
    }
    try vault.write(collection: Self.records, name: id, data: Data(payload.utf8))
    return id
  }

  /// A record that cannot be opened is returned as an empty string, so it is counted and never hidden.
  func pending() throws -> [String] {
    try vault.names(collection: Self.records).sorted().map { name in
      (try? vault.readData(collection: Self.records, name: name)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    }
  }

  func complete(id: String) throws {
    lock.lock()
    defer { lock.unlock() }
    try vault.remove(collection: Self.records, name: clean(id))
  }

  func audioIDs() throws -> [String] { try vault.names(collection: Self.audio).sorted() }

  /// Decrypts one recording to a protected temporary file. Call `clearPlayback` when finished with it.
  func openAudio(id: String) throws -> URL {
    let id = try clean(id)
    clearPlayback()
    let data = try vault.readData(collection: Self.audio, name: id)
    try files.createDirectory(at: playback, withIntermediateDirectories: true)
    let url = playback.appendingPathComponent("Watch recording.aac")
    #if os(iOS)
    try data.write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
    #else
    try data.write(to: url, options: .atomic)
    #endif
    return url
  }

  func clearPlayback() { try? files.removeItem(at: playback) }

  func deleteAudio(id: String) throws {
    lock.lock()
    defer { lock.unlock() }
    let id = try clean(id)
    // Best effort: a full disk must not stop someone from deleting a recording.
    try? vault.write(collection: Self.removed, name: id, data: Data("1".utf8))
    clearPlayback()
    try vault.remove(collection: Self.audio, name: id)
  }

  private func clean(_ id: String) throws -> String {
    guard let uuid = UUID(uuidString: id) else { throw Failure.invalidPayload }
    return uuid.uuidString.lowercased()
  }
}
