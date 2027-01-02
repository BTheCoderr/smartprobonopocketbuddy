#if canImport(Security)
import CryptoKit
import Foundation
import Security

/// Holds the vault key as a Keychain item. The key never crosses into JavaScript.
///
/// AfterFirstUnlock allows capture while the phone is locked. The item is deliberately not
/// ThisDeviceOnly, so it moves with an encrypted computer backup or a direct iPhone transfer.
/// It is not synchronizable, so it is not added to iCloud Keychain.
public final class KeychainKeyStore: VaultKeyStore {
  private let service: String
  private let account = "vault-key-v1"

  public init(service: String = "com.bferrell514.smartpocketbuddy.vault") { self.service = service }

  private var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecAttrSynchronizable as String: false,
    ]
  }

  public func load() throws -> SymmetricKey? {
    var request = query
    request[kSecReturnData as String] = true
    request[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    switch SecItemCopyMatching(request as CFDictionary, &result) {
    case errSecSuccess:
      guard let data = result as? Data, data.count == 32 else { throw VaultError.keychain }
      return SymmetricKey(data: data)
    case errSecItemNotFound: return nil
    case errSecInteractionNotAllowed: throw VaultError.locked
    default: throw VaultError.keychain
    }
  }

  public func create() throws -> SymmetricKey {
    let key = SymmetricKey(size: .bits256)
    var item = query
    item[kSecValueData as String] = key.withUnsafeBytes { Data($0) }
    item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
    switch SecItemAdd(item as CFDictionary, nil) {
    case errSecSuccess: break
    case errSecInteractionNotAllowed: throw VaultError.locked
    default: throw VaultError.keychain
    }
    // Confirm the stored key before anything is sealed with it.
    guard let stored = try load(), stored == key else { throw VaultError.keychain }
    return key
  }

  public func delete() throws {
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw VaultError.keychain }
  }
}
#endif
