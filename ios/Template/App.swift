import SwiftUI
import JumpingJaxKit

@main
struct FoundationApp: App {
    @UIApplicationDelegateAdaptor(FoundationAppDelegate.self) private var delegate
    var body: some Scene { WindowGroup { FoundationRoot() } }
}
