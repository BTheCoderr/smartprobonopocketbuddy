import Foundation

/// Where waiting text records live. PocketVault will implement this once it lands.
protocol InboxRecords {
  func write(name: String, text: String) throws
  func readAll() throws -> [String: String]
  func remove(name: String) throws
}

/// Holds Watch deliveries on disk until the app has saved them as incidents.
/// The Watch is told "received" only after a write here has succeeded.
final class WatchInbox {
  enum Failure: Error { case invalidPayload, unsupportedVersion, incompleteAudio }

  static let version = 1
  static let maxPayloadBytes = 64 * 1024

  private struct Header: Decodable {
    struct Voice: Decodable { var bytes: Int }
    var v: Int
    var id: String
    var voice: Voice?
  }

  private let records: InboxRecords
  private let audio: URL
  private let files = FileManager.default
  private let lock = NSLock()

  init(records: InboxRecords, audio: URL) throws {
    self.records = records
    self.audio = audio
    try files.createDirectory(at: audio, withIntermediateDirectories: true)
  }

  /// Returns the ID that is now safe to acknowledge. Throws if nothing durable was stored.
  @discardableResult
  func receive(payload: String, file: URL? = nil) throws -> String {
    lock.lock()
    defer { lock.unlock() }
    guard payload.utf8.count <= Self.maxPayloadBytes,
          let header = try? JSONDecoder().decode(Header.self, from: Data(payload.utf8)),
          let uuid = UUID(uuidString: header.id) else { throw Failure.invalidPayload }
    guard header.v == Self.version else { throw Failure.unsupportedVersion }
    let id = uuid.uuidString.lowercased()

    if let voice = header.voice {
      // Audio the user deleted here must not come back with a repeated delivery.
      if !files.fileExists(atPath: tombstone(id).path) {
        guard let file, size(of: file) == voice.bytes, voice.bytes > 0 else { throw Failure.incompleteAudio }
        try store(file, id: id)
      }
    }
    try records.write(name: id, text: payload)
    return id
  }

  func pending() throws -> [String] {
    lock.lock()
    defer { lock.unlock() }
    return try records.readAll().sorted { $0.key < $1.key }.map(\.value)
  }

  func complete(id: String) throws {
    lock.lock()
    defer { lock.unlock() }
    try records.remove(name: try clean(id))
  }

  func audioURL(id: String) throws -> URL? {
    let url = audioFile(try clean(id))
    return files.fileExists(atPath: url.path) ? url : nil
  }

  func audioIDs() -> [String] {
    ((try? files.contentsOfDirectory(at: audio, includingPropertiesForKeys: nil)) ?? [])
      .filter { $0.pathExtension == "aac" }
      .map { $0.deletingPathExtension().lastPathComponent }
      .sorted()
  }

  func deleteAudio(id: String) throws {
    lock.lock()
    defer { lock.unlock() }
    let id = try clean(id)
    try Data().write(to: tombstone(id))
    let url = audioFile(id)
    if files.fileExists(atPath: url.path) { try files.removeItem(at: url) }
  }

  private func store(_ file: URL, id: String) throws {
    let destination = audioFile(id)
    guard size(of: destination) != size(of: file) else { return }
    let staging = audio.appendingPathComponent("\(id).partial")
    try? files.removeItem(at: staging)
    try files.copyItem(at: file, to: staging)
    #if os(iOS)
    // Can be written while the iPhone is locked, and read only after it is unlocked.
    try files.setAttributes([.protectionKey: FileProtectionType.completeUnlessOpen], ofItemAtPath: staging.path)
    #endif
    if files.fileExists(atPath: destination.path) { try files.removeItem(at: destination) }
    try files.moveItem(at: staging, to: destination)
  }

  private func clean(_ id: String) throws -> String {
    guard let uuid = UUID(uuidString: id) else { throw Failure.invalidPayload }
    return uuid.uuidString.lowercased()
  }

  private func audioFile(_ id: String) -> URL { audio.appendingPathComponent("\(id).aac") }
  private func tombstone(_ id: String) -> URL { audio.appendingPathComponent("\(id).deleted") }
  private func size(of url: URL) -> Int {
    ((try? files.attributesOfItem(atPath: url.path))?[.size] as? NSNumber)?.intValue ?? -1
  }
}

/// Interim store using iOS file protection, until PocketVault is available on this branch.
final class ProtectedFileRecords: InboxRecords {
  private let folder: URL
  private let files = FileManager.default

  init(folder: URL) throws {
    self.folder = folder
    try files.createDirectory(at: folder, withIntermediateDirectories: true)
  }

  func write(name: String, text: String) throws {
    #if os(iOS)
    let options: Data.WritingOptions = [.atomic, .completeFileProtectionUnlessOpen]
    #else
    let options: Data.WritingOptions = [.atomic]
    #endif
    try Data(text.utf8).write(to: url(name), options: options)
  }

  func readAll() throws -> [String: String] {
    var result: [String: String] = [:]
    for file in try files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    where file.pathExtension == "json" {
      result[file.deletingPathExtension().lastPathComponent] = try String(contentsOf: file, encoding: .utf8)
    }
    return result
  }

  func remove(name: String) throws {
    if files.fileExists(atPath: url(name).path) { try files.removeItem(at: url(name)) }
  }

  private func url(_ name: String) -> URL { folder.appendingPathComponent("\(name).json") }
}
