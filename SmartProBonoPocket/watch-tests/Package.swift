// swift-tools-version:5.9
import PackageDescription

// Runs the Watch core and iPhone inbox on macOS without a simulator: `swift test --package-path watch-tests`.
// The sources are symlinks to the shipped files, so the tests exercise the real code.
let package = Package(
  name: "WatchTests",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "WatchCore"),
    .target(name: "WatchInboxCore"),
    .testTarget(name: "WatchTests", dependencies: ["WatchCore", "WatchInboxCore"]),
  ]
)
