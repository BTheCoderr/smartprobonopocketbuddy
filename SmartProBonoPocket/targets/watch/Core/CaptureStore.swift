import Foundation

/// One file per capture, written atomically. A damaged file can cost at most one record,
/// and is set aside rather than deleted or overwritten.
final class CaptureStore {
  let root: URL
  private let files = FileManager.default
  private var records: URL { root.appendingPathComponent("records", isDirectory: true) }
  private var audio: URL { root.appendingPathComponent("audio", isDirectory: true) }
  private var damaged: URL { root.appendingPathComponent("damaged", isDirectory: true) }

  struct LoadResult: Equatable {
    var captures: [Capture]
    /// Files that could not be read this time, including ones set aside earlier.
    var unreadable: Int
  }

  init(root: URL) throws {
    self.root = root
    for folder in [records, audio, damaged] {
      try files.createDirectory(at: folder, withIntermediateDirectories: true)
    }
  }

  static func standard() throws -> CaptureStore {
    let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                           appropriateFor: nil, create: true)
    return try CaptureStore(root: base.appendingPathComponent("Captures", isDirectory: true))
  }

  func load() throws -> LoadResult {
    var captures: [Capture] = []
    var lockedOut = 0
    for url in try files.contentsOfDirectory(at: records, includingPropertiesForKeys: nil)
    where url.pathExtension == "json" {
      let data: Data
      do { data = try Data(contentsOf: url) } catch {
        // Unreadable is not the same as damaged: the Watch may simply be locked. Leave it.
        lockedOut += 1
        continue
      }
      if let capture = try? JSONDecoder().decode(Capture.self, from: data),
         url.deletingPathExtension().lastPathComponent == capture.id.uuidString {
        captures.append(capture)
      } else {
        let aside = damaged.appendingPathComponent("\(UUID().uuidString)-\(url.lastPathComponent)")
        try? files.moveItem(at: url, to: aside)
      }
    }
    let setAside = (try? files.contentsOfDirectory(atPath: damaged.path).count) ?? 0
    captures.sort { $0.capturedAt > $1.capturedAt }
    return LoadResult(captures: captures, unreadable: lockedOut + setAside)
  }

  func save(_ capture: Capture) throws {
    let data = try JSONEncoder().encode(capture)
    try data.write(to: recordURL(capture.id), options: Self.writeOptions)
  }

  func delete(_ capture: Capture) throws {
    // Audio first: if this is interrupted, the record still exists and can be deleted again.
    if let voice = capture.voice {
      let url = audioURL(fileName: voice.fileName)
      if files.fileExists(atPath: url.path) { try files.removeItem(at: url) }
    }
    let url = recordURL(capture.id)
    if files.fileExists(atPath: url.path) { try files.removeItem(at: url) }
  }

  func audioURL(fileName: String) -> URL {
    audio.appendingPathComponent((fileName as NSString).lastPathComponent)
  }

  func audioBytes(fileName: String) -> Int {
    let attributes = try? files.attributesOfItem(atPath: audioURL(fileName: fileName).path)
    return (attributes?[.size] as? NSNumber)?.intValue ?? 0
  }

  private func recordURL(_ id: UUID) -> URL {
    records.appendingPathComponent(id.uuidString).appendingPathExtension("json")
  }

  private static var writeOptions: Data.WritingOptions {
    #if os(watchOS) || os(iOS)
    return [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
    #else
    return [.atomic]
    #endif
  }
}
