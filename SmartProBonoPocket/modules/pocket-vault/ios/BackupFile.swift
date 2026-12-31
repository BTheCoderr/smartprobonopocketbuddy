import Foundation
#if canImport(CryptoKit)
import CommonCrypto
import CryptoKit
#else
import Crypto
#endif

public enum BackupError: String, Error {
  case password = "BACKUP_PASSWORD"
  /// The file changed since it was made, so no password could open it.
  case damaged = "BACKUP_DAMAGED"
  case notABackup = "BACKUP_UNKNOWN"
  case failed = "BACKUP_FAILED"
}

/// A backup the owner can keep outside the app. It opens only with the password, on any iPhone.
///
/// File: "PBB1" | PBKDF2 rounds (UInt32, big endian) | 16-byte salt | 12-byte nonce | ciphertext | 16-byte tag | SHA-256.
/// The key is PBKDF2-HMAC-SHA256 of the password. Everything before the nonce is authenticated.
/// The final hash covers bytes that are already public. It only separates damage from a wrong password.
public enum BackupFile {
  static let defaultRounds: UInt32 = 600_000
  /// Bounds the work that a hostile file can demand, and refuses weakened files.
  private static let allowedRounds: ClosedRange<UInt32> = 100_000...5_000_000
  private static let magic = Data("PBB1".utf8)
  private static let headerLength = 24
  private static let hashLength = 32
  public static let maximumSize = 64 * 1024 * 1024

  public static func seal(_ plain: Data, password: String) throws -> Data {
    try seal(plain, password: password, rounds: defaultRounds)
  }

  static func seal(_ plain: Data, password: String, rounds: UInt32) throws -> Data {
    var generator = SystemRandomNumberGenerator()
    let salt = Data((0..<16).map { _ in UInt8.random(in: .min ... .max, using: &generator) })
    let header = magic + withUnsafeBytes(of: rounds.bigEndian) { Data($0) } + salt
    let key = try key(password, salt: salt, rounds: rounds)
    guard let box = try? AES.GCM.seal(plain, using: key, authenticating: header).combined else { throw BackupError.failed }
    let body = header + box
    return body + Data(SHA256.hash(data: body))
  }

  public static func open(_ source: Data, password: String) throws -> Data {
    let file = Data(source) // Rebased, so that offsets start at zero.
    guard file.prefix(4) == magic else { throw BackupError.notABackup }
    guard file.count >= headerLength + 28 + hashLength else { throw BackupError.damaged }
    let body = Data(file.dropLast(hashLength))
    guard Data(SHA256.hash(data: body)) == file.suffix(hashLength) else { throw BackupError.damaged }
    let rounds = body[4..<8].reduce(UInt32(0)) { $0 << 8 | UInt32($1) }
    guard allowedRounds.contains(rounds) else { throw BackupError.damaged }
    let header = Data(body.prefix(headerLength))
    let key = try key(password, salt: Data(body[8..<headerLength]), rounds: rounds)
    guard let box = try? AES.GCM.SealedBox(combined: Data(body.dropFirst(headerLength))) else { throw BackupError.damaged }
    guard let plain = try? AES.GCM.open(box, using: key, authenticating: header) else { throw BackupError.password }
    return plain
  }

  private static func key(_ password: String, salt: Data, rounds: UInt32) throws -> SymmetricKey {
    // Keyboards can produce the same visible character as different bytes.
    let bytes = Data(password.precomposedStringWithCompatibilityMapping.utf8)
    guard !bytes.isEmpty else { throw BackupError.password }
    return SymmetricKey(data: try derive(bytes, salt: salt, rounds: rounds))
  }

  /// PBKDF2-HMAC-SHA256 with a 32-byte result.
  static func derive(_ password: Data, salt: Data, rounds: UInt32) throws -> Data {
    #if canImport(CryptoKit)
    var output = [UInt8](repeating: 0, count: 32)
    let status = password.withUnsafeBytes { secret in
      salt.withUnsafeBytes { salt in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2),
                             secret.bindMemory(to: CChar.self).baseAddress, secret.count,
                             salt.bindMemory(to: UInt8.self).baseAddress, salt.count,
                             CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), rounds, &output, output.count)
      }
    }
    guard status == kCCSuccess else { throw BackupError.failed }
    return Data(output)
    #else
    // Linux test runs only. The app always uses CommonCrypto.
    let key = SymmetricKey(data: password)
    var block = Data(HMAC<SHA256>.authenticationCode(for: salt + Data([0, 0, 0, 1]), using: key))
    var output = [UInt8](block)
    for _ in 1..<max(rounds, 1) {
      block = Data(HMAC<SHA256>.authenticationCode(for: block, using: key))
      for (index, byte) in block.enumerated() { output[index] ^= byte }
    }
    return Data(output)
    #endif
  }
}
