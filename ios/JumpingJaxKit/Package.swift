// swift-tools-version:5.9
import PackageDescription

// JJCore holds every rule that can be tested without a device (roles, sessions,
// networking, offline queue, redaction). JumpingJaxKit adds the iOS layer and
// re-exports JJCore, so apps only import JumpingJaxKit.
let package = Package(
    name: "JumpingJaxKit",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "JumpingJaxKit", targets: ["JumpingJaxKit"])],
    targets: [
        .target(name: "JJCore"),
        .target(name: "JumpingJaxKit", dependencies: ["JJCore"]),
        .testTarget(name: "JJCoreTests", dependencies: ["JJCore"]),
        .testTarget(name: "JumpingJaxKitTests", dependencies: ["JumpingJaxKit"]),
    ]
)
