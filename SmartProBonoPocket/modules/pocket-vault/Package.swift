// swift-tools-version:5.9
// Test harness only: lets VaultEngine run under `swift test` without Expo or Xcode projects.
// The app consumes ios/PocketVault.podspec, not this package.
import PackageDescription

#if os(Linux)
let dependencies: [Package.Dependency] = [.package(url: "https://github.com/apple/swift-crypto.git", from: "3.0.0")]
let crypto: [Target.Dependency] = [.product(name: "Crypto", package: "swift-crypto")]
#else
let dependencies: [Package.Dependency] = []
let crypto: [Target.Dependency] = []
#endif

let package = Package(
  name: "VaultEngine",
  platforms: [.macOS(.v12), .iOS(.v15)],
  dependencies: dependencies,
  targets: [
    .target(name: "VaultEngine", dependencies: crypto, path: "ios", exclude: ["PocketVault.podspec", "PocketVaultModule.swift"],
            sources: ["VaultEngine.swift", "KeychainKeyStore.swift", "BackupFile.swift"]),
    .testTarget(name: "VaultEngineTests", dependencies: ["VaultEngine"], path: "Tests/VaultEngineTests"),
  ]
)
