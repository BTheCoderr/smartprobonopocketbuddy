import XCTest
#if canImport(CryptoKit)
import CryptoKit
#else
import Crypto
#endif
@testable import VaultEngine

private final class MemoryKeys: VaultKeyStore {
  var key: SymmetricKey?
  var isLocked = false
  var created = 0
  func load() throws -> SymmetricKey? { if isLocked { throw VaultError.locked }; return key }
  func create() throws -> SymmetricKey {
    if key != nil { throw VaultError.keychain }
    created += 1
    key = SymmetricKey(size: .bits256)
    return key!
  }
  func delete() throws { if isLocked { throw VaultError.locked }; key = nil }
}

final class VaultEngineTests: XCTestCase {
  private var root: URL!
  private var keys: MemoryKeys!
  private var vault: VaultEngine!
  private let secret = "Officer badge 4471 é 🚗"

  override func setUp() {
    root = FileManager.default.temporaryDirectory.appendingPathComponent("vault-" + UUID().uuidString)
    keys = MemoryKeys()
    vault = VaultEngine(root: root, keys: keys)
  }
  override func tearDown() { try? FileManager.default.removeItem(at: root) }

  private func file(_ name: String) -> URL { root.appendingPathComponent("incidents/" + name) }
  private func save(_ name: String = "a", _ text: String? = nil) throws {
    try vault.write(collection: "incidents", name: name, text: text ?? secret)
  }
  private func damage(_ name: String) throws {
    var data = try Data(contentsOf: file(name))
    data[data.count - 1] ^= 1
    try data.write(to: file(name))
  }
  private func fails(_ expected: VaultError, line: UInt = #line, _ work: () throws -> Void) {
    XCTAssertThrowsError(try work(), line: line) { XCTAssertEqual($0 as? VaultError, expected, line: line) }
  }

  func testRoundTripAndReopen() throws {
    XCTAssertEqual(try vault.status(), "none")
    try save()
    XCTAssertEqual(try vault.status(), "present")
    let reopened = VaultEngine(root: root, keys: keys)
    let entry = try reopened.read(collection: "incidents", name: "a")
    XCTAssertEqual(entry.text, secret)
    XCTAssertFalse(entry.recovered)
  }

  func testBinaryRoundTrip() throws {
    let bytes = Data((0..<200_000).map { UInt8(truncatingIfNeeded: $0 &* 31) })
    try vault.write(collection: "recordings", name: "a", data: bytes)
    XCTAssertEqual(try vault.readData(collection: "recordings", name: "a"), bytes)
    fails(.corrupt) { _ = try vault.read(collection: "recordings", name: "a") }
  }

  func testNoPlaintextOnDiskAndFreshNonceEachWrite() throws {
    try save()
    let first = try Data(contentsOf: file("a.pbv"))
    XCTAssertNil(first.range(of: Data("badge".utf8)))
    try save()
    let second = try Data(contentsOf: file("a.pbv"))
    XCTAssertNotEqual(first[12..<24], second[12..<24])
    XCTAssertEqual(second, try Data(contentsOf: file("a.pbm")))
  }

  func testEveryFlippedByteIsDetected() throws {
    try save()
    let original = try Data(contentsOf: file("a.pbv"))
    for index in original.indices {
      var changed = original
      changed[index] ^= 0x01
      try changed.write(to: file("a.pbv"))
      try changed.write(to: file("a.pbm"))
      XCTAssertThrowsError(try vault.read(collection: "incidents", name: "a"), "byte \(index)")
    }
  }

  func testTruncatedAndEmptyFilesAreDetected() throws {
    try save()
    let original = try Data(contentsOf: file("a.pbv"))
    for length in [0, 3, 12, 39, original.count - 1] {
      try original.prefix(length).write(to: file("a.pbv"))
      try original.prefix(length).write(to: file("a.pbm"))
      fails(.corrupt) { _ = try vault.read(collection: "incidents", name: "a") }
    }
  }

  func testDamagedMainRecoversAndRepairs() throws {
    try save()
    try damage("a.pbv")
    let entry = try vault.read(collection: "incidents", name: "a")
    XCTAssertEqual(entry.text, secret)
    XCTAssertTrue(entry.recovered)
    XCTAssertFalse(try vault.read(collection: "incidents", name: "a").recovered)
  }

  func testMissingMainRecovers() throws {
    try save()
    try FileManager.default.removeItem(at: file("a.pbv"))
    XCTAssertEqual(try vault.readAll(collection: "incidents").first?.text, secret)
  }

  func testStaleSecondCopyIsRepairedFromMain() throws {
    try save("a", "old")
    let old = try Data(contentsOf: file("a.pbm"))
    try save("a", "new")
    try old.write(to: file("a.pbm"))
    XCTAssertEqual(try vault.read(collection: "incidents", name: "a").text, "new")
    XCTAssertEqual(try Data(contentsOf: file("a.pbm")), try Data(contentsOf: file("a.pbv")))
  }

  func testOneDamagedRecordDoesNotHideOthersOrGetDeleted() throws {
    try save("a"); try save("b", "fine")
    try damage("a.pbv"); try damage("a.pbm")
    let all = try vault.readAll(collection: "incidents")
    XCTAssertEqual(all.map(\.name), ["a", "b"])
    XCTAssertEqual(all[0].error, .corrupt)
    XCTAssertEqual(all[1].text, "fine")
    XCTAssertTrue(FileManager.default.fileExists(atPath: file("a.pbv").path))
  }

  func testSwappedFilesAreRejected() throws {
    try save("a", "one"); try save("b", "two")
    let b = try Data(contentsOf: file("b.pbv"))
    try b.write(to: file("a.pbv")); try b.write(to: file("a.pbm"))
    fails(.corrupt) { _ = try vault.read(collection: "incidents", name: "a") }
    try FileManager.default.createDirectory(at: root.appendingPathComponent("other"), withIntermediateDirectories: true)
    try b.write(to: root.appendingPathComponent("other/b.pbv"))
    fails(.corrupt) { _ = try vault.read(collection: "other", name: "b") }
  }

  func testLostKeyBlocksReadsAndWritesWithoutReplacingIt() throws {
    try save()
    keys.key = nil
    XCTAssertEqual(try vault.status(), "missing")
    fails(.keyMissing) { _ = try vault.readAll(collection: "incidents") }
    fails(.keyMissing) { try save("b") }
    fails(.keyMissing) { try vault.write(collection: "watch-inbox", name: "b", text: "x") }
    XCTAssertEqual(keys.created, 1)
    XCTAssertNil(keys.key)
  }

  func testDifferentKeyIsReportedAsMismatch() throws {
    try save()
    keys.key = SymmetricKey(size: .bits256)
    fails(.keyMismatch) { _ = try vault.read(collection: "incidents", name: "a") }
  }

  func testLockedKeychainNeverCreatesAKeyOrWrites() throws {
    keys.isLocked = true
    XCTAssertEqual(try vault.status(), "locked")
    fails(.locked) { try save() }
    XCTAssertEqual(keys.created, 0)
    XCTAssertEqual(try vault.names(collection: "incidents"), [])
    keys.isLocked = false
    try save()
    XCTAssertEqual(try vault.read(collection: "incidents", name: "a").text, secret)
  }

  func testInterruptedWriteKeepsOldRecordAndCleansUp() throws {
    try save()
    try Data("partial".utf8).write(to: file(".tmp-crash"))
    XCTAssertEqual(try vault.readAll(collection: "incidents").map(\.text), [secret])
    XCTAssertFalse(FileManager.default.fileExists(atPath: file(".tmp-crash").path))
  }

  func testFailedWriteThrowsAndPreservesNothingPartial() throws {
    // A directory in the destination's place makes the final rename fail, even when run as root.
    try FileManager.default.createDirectory(at: file("a.pbv/child"), withIntermediateDirectories: true)
    keys.key = SymmetricKey(size: .bits256)
    fails(.io) { try save() }
    let left = try FileManager.default.contentsOfDirectory(atPath: root.appendingPathComponent("incidents").path)
    XCTAssertEqual(left, ["a.pbv"])
  }

  func testRemoveDeletesBothCopiesAndIsRepeatable() throws {
    try save()
    try vault.remove(collection: "incidents", name: "a")
    try vault.remove(collection: "incidents", name: "a")
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: root.appendingPathComponent("incidents").path), [])
    fails(.notFound) { _ = try vault.read(collection: "incidents", name: "a") }
  }

  func testDestroyRemovesKeyAndFilesThenAllowsAFreshStart() throws {
    try save()
    let old = keys.key
    try vault.destroy()
    XCTAssertNil(keys.key)
    XCTAssertFalse(FileManager.default.fileExists(atPath: root.path))
    try save("n", "new")
    XCTAssertNotEqual(keys.key, old)
  }

  func testUnsafeNamesAreRejected() throws {
    for name in ["", "../x", "a/b", ".tmp-1", "a.b", "é", String(repeating: "a", count: 101)] {
      fails(.invalidName) { try save(name) }
      fails(.invalidName) { try vault.write(collection: name, name: "a", text: "x") }
    }
  }

  func testConcurrentWritersKeepEveryRecordAndOneKey() throws {
    let vault = self.vault!
    DispatchQueue.concurrentPerform(iterations: 40) { index in
      try? vault.write(collection: index % 2 == 0 ? "incidents" : "watch-inbox", name: "r\(index)", text: "\(index)")
    }
    XCTAssertEqual(try vault.readAll(collection: "incidents").count + vault.readAll(collection: "watch-inbox").count, 40)
    XCTAssertEqual(keys.created, 1)
  }

  #if canImport(Security)
  func testRealKeychainLifecycle() throws {
    let store = KeychainKeyStore(service: "pocketvault.tests." + UUID().uuidString)
    defer { try? store.delete() }
    XCTAssertNil(try store.load())
    let key = try store.create()
    XCTAssertEqual(try store.load(), key)
    XCTAssertThrowsError(try store.create())
    XCTAssertEqual(try store.load(), key)
    try store.delete()
    XCTAssertNil(try store.load())
  }
  #endif
}
