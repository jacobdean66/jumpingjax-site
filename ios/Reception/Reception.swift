import SwiftUI
import JumpingJaxKit

// Jumping Jax Operations. Everything specific to this app is in Profiles.json;
// behavior lives in ios/JumpingJaxKit and is shared with the other apps.
@main
struct OperationsApp: App {
    @UIApplicationDelegateAdaptor(FoundationAppDelegate.self) private var delegate
    var body: some Scene { WindowGroup { FoundationRoot() } }
}
