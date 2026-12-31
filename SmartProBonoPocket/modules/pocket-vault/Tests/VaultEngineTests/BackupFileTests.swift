import XCTest
@testable import VaultEngine

final class BackupFileTests: XCTestCase {
  private let text = Data("Officer badge 4471 é 🚗".utf8)
  private let password = "correct horse battery"
  private func sealed() throws -> Data { try BackupFile.seal(text, password: password, rounds: 100_000) }
  private func fails(_ expected: BackupError, line: UInt = #line, _ work: () throws -> Void) {
    XCTAssertThrowsError(try work(), line: line) { XCTAssertEqual($0 as? BackupError, expected, line: line) }
  }

  /// Published PBKDF2-HMAC-SHA256 results, so a backup never depends on one implementation.
  func testKeyDerivationMatchesPublishedVectors() throws {
    func hex(_ rounds: UInt32) throws -> String {
      try BackupFile.derive(Data("password".utf8), salt: Data("salt".utf8), rounds: rounds).map { String(format: "%02x", $0) }.joined()
    }
    XCTAssertEqual(try hex(1), "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b")
    XCTAssertEqual(try hex(4096), "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a")
  }

  func testRoundTripHidesContentAndNeverRepeats() throws {
    let first = try sealed(), second = try sealed()
    XCTAssertEqual(try BackupFile.open(first, password: password), text)
    XCTAssertNil(first.range(of: Data("badge".utf8)))
    XCTAssertNotEqual(first, second)
    XCTAssertNotEqual(first[8..<24], second[8..<24])
  }

  func testDefaultStrengthIsWrittenIntoTheFile() throws {
    let file = try BackupFile.seal(text, password: password)
    XCTAssertEqual([UInt8](file[4..<8]), [0x00, 0x09, 0x27, 0xC0]) // 600,000
    XCTAssertEqual(try BackupFile.open(file, password: password), text)
  }

  func testWrongPasswordIsToldApartFromDamage() throws {
    let file = try sealed()
    fails(.password) { _ = try BackupFile.open(file, password: "correct horse batterY") }
    fails(.password) { _ = try BackupFile.open(file, password: "") }
    for index in [5, 10, 30, 45, file.count - 40, file.count - 1] {
      var copy = file
      copy[index] ^= 1
      fails(.damaged) { _ = try BackupFile.open(copy, password: password) }
    }
    fails(.damaged) { _ = try BackupFile.open(file.dropLast(5), password: password) }
    fails(.damaged) { _ = try BackupFile.open(file.prefix(10), password: password) }
  }

  func testOtherFilesAreNotBackups() {
    fails(.notABackup) { _ = try BackupFile.open(Data(), password: password) }
    fails(.notABackup) { _ = try BackupFile.open(Data("%PDF-1.7 something else entirely".utf8), password: password) }
  }

  func testSameVisiblePasswordOpensFromAnotherKeyboard() throws {
    let file = try BackupFile.seal(text, password: "caf\u{e9} caf\u{e9}", rounds: 100_000)
    XCTAssertEqual(try BackupFile.open(file, password: "cafe\u{301} cafe\u{301}"), text)
  }

  func testEmptyPasswordCannotMakeABackup() {
    fails(.password) { _ = try BackupFile.seal(text, password: "", rounds: 100_000) }
  }
}
