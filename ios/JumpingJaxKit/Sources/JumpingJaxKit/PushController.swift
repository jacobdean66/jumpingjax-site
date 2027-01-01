#if canImport(UIKit)
import UIKit
import UserNotifications

/// Asks for permission, holds the device token and passes on tapped alerts.
/// Does nothing until the profile enables push.
@MainActor
public final class PushController: NSObject, ObservableObject {
    public static let shared = PushController()
    @Published public private(set) var status: UNAuthorizationStatus = .notDetermined
    @Published public private(set) var token: Data?
    @Published public private(set) var problem: String?
    /// Payload of a tapped alert, until a screen handles it.
    @Published public var opened: [AnyHashable: Any]?

    /// Registers again on each launch: Apple can change the token.
    public func refresh() async {
        status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if status == .authorized || status == .provisional { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// Shows Apple's permission prompt. Call from a button, never at launch.
    public func enable() async {
        problem = nil
        do {
            _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
            await refresh()
            if status == .denied { problem = "Notifications are off. Turn them on in the Settings app." }
        } catch { problem = "Notifications could not be turned on." }
    }

    func received(_ token: Data) { self.token = token; problem = nil }
    func registrationFailed() { problem = "This device could not register for notifications." }
}

/// Use with @UIApplicationDelegateAdaptor in every app.
public final class FoundationAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    public func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        PushController.shared.received(token)
    }
    public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        PushController.shared.registrationFailed()
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                       withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound, .list])
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                       withCompletionHandler done: @escaping () -> Void) {
        let payload = response.notification.request.content.userInfo
        DispatchQueue.main.async { PushController.shared.opened = payload; done() }
    }
}
#endif
