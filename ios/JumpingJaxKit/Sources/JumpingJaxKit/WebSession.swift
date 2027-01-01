#if canImport(UIKit)
import WebKit

/// Keeps the website's cookie and the app's session in step.
@MainActor
enum WebSession {
    static func read(from store: WKHTTPCookieStore, origin: Origin) async -> AppSession? {
        await store.allCookies()
            .filter { $0.name == StaffCookie.name && $0.domain.lowercased() == origin.host }
            .compactMap { StaffCookie.session(from: $0.value) }.first
    }

    /// Lets someone who signed in natively open web pages without a second
    /// sign-in. Keeps the HttpOnly, Secure and SameSite settings the site uses.
    static func install(_ session: AppSession, in store: WKHTTPCookieStore, origin: Origin) async {
        guard case .cookie(let name, let value) = session.credential else { return }
        let age = max(0, Int(session.expiresAt.timeIntervalSinceNow))
        let header = ["Set-Cookie": "\(name)=\(value); Path=/; Max-Age=\(age); Secure; HttpOnly; SameSite=Lax"]
        for cookie in HTTPCookie.cookies(withResponseHeaderFields: header, for: origin.url) { await store.setCookie(cookie) }
    }
}

final class CookieWatcher: NSObject, WKHTTPCookieStoreObserver {
    private let changed: @MainActor () -> Void
    init(_ changed: @escaping @MainActor () -> Void) { self.changed = changed }
    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) { Task { @MainActor in changed() } }
}
#endif
