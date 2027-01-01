#if canImport(UIKit)
import SwiftUI
import UIKit
import WebKit

/// The shared state behind an app: who is signed in, whether it is locked,
/// and the services its screens use. Create one per app.
@MainActor
public final class AppFoundation: ObservableObject {
    public let profile: AppProfile
    public let client: APIClient
    public let sessions: SessionManager
    public let log: DiagnosticsLog
    public let cache: OfflineCache
    public let queue: ChangeQueue
    public let connection = ConnectionMonitor()

    @Published public private(set) var session: AppSession?
    @Published public private(set) var ready = false
    @Published public private(set) var lock: LockPolicy
    @Published public private(set) var lockMessage: String?
    @Published public private(set) var clearing = false
    /// Changes when local data is cleared, which rebuilds the web view.
    @Published public private(set) var generation = UUID()

    private static let lockKey = "lock.enabled"
    private let store: SecureStore
    private let authenticator: Authenticator
    private let ownerCheck: OwnerCheck
    let web: WKWebsiteDataStore
    private let crashes: CrashReporter
    private var watcher: CookieWatcher?
    private var registrar: PushRegistrar?
    private var checking = false
    private var starting = false
    private var accessRequest = UUID()
    private var installingCookie = false
    private var prompted = false

    public init(profile: AppProfile, authenticator: Authenticator = StaffAuthenticator(), queueKinds: [ChangeQueue.Kind] = [],
                store: SecureStore = KeychainStore(), ownerCheck: OwnerCheck = DeviceOwnerCheck(),
                web: WKWebsiteDataStore = .default(), transport: Transport? = nil, folder: URL? = nil) {
        self.profile = profile
        self.store = store
        self.authenticator = authenticator
        self.ownerCheck = ownerCheck
        self.web = web
        let folder = folder ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Foundation")
        client = APIClient(origin: profile.origin, transport: transport, agent: "JumpingJaxKit/\(AppVersion.short)")
        sessions = SessionManager(client: client, authenticator: authenticator, store: store)
        log = DiagnosticsLog(file: folder.appendingPathComponent("diagnostics.json"))
        cache = OfflineCache(folder: folder.appendingPathComponent("cache"))
        queue = ChangeQueue(file: folder.appendingPathComponent("queue.json"), kinds: queueKinds)
        crashes = CrashReporter(log: log)
        let enabled: Bool
        // If the setting cannot be read, stay locked.
        do { enabled = try store.read(Self.lockKey) != nil } catch { enabled = true }
        lock = LockPolicy(mode: profile.security.lock, grace: profile.security.graceSeconds, userEnabled: enabled)
        if profile.push.enabled, let path = profile.push.registrationPath { registrar = PushRegistrar(path: path) }
    }

    deinit {
        // WebKit does not keep observers alive, so it must forget this one first.
        if let watcher { Task { @MainActor [web] in web.httpCookieStore.remove(watcher) } }
    }

    public var identity: StaffIdentity? { session?.identity }
    public var pages: [AppProfile.Page] { profile.visiblePages(for: identity) }
    public func can(_ permission: Permission) -> Bool { profile.access.allows(permission, for: identity) }

    // MARK: Session

    public func start() async {
        guard !ready, !starting else { return }
        starting = true
        defer { starting = false }
        if profile.signIn == .staff, let saved = await sessions.current() {
            await WebSession.install(saved, in: web.httpCookieStore, origin: profile.origin)
            session = saved
        }
        let watcher = CookieWatcher { [weak self] in Task { await self?.syncWithWeb() } }
        web.httpCookieStore.add(watcher)
        self.watcher = watcher
        if profile.signIn == .web { await syncWithWeb() }
        ready = true
        if profile.signIn == .staff { await loadAccess() }
        if profile.push.enabled { await PushController.shared.refresh() }
        await registerPush()
        await sendQueued()
    }

    public func signIn(_ form: SignInForm) async throws {
        do {
            let result = try await sessions.signIn(form)
            installingCookie = true
            if let previous = identity, previous.id != result.identity.id { await discardAccountData() }
            await WebSession.install(result, in: web.httpCookieStore, origin: profile.origin)
            session = result
            installingCookie = false
            await loadAccess()
            await registerPush()
            await sendQueued()
        } catch {
            log.record("sign-in", error)
            throw error
        }
    }

    /// The website can also sign people in and out. Follow what it did.
    func syncWithWeb() async {
        guard !installingCookie, !clearing else { return }
        let previous = session?.credential
        if case .bearer(_)? = previous { return }
        let found = await WebSession.read(from: web.httpCookieStore, origin: profile.origin)
        guard previous == session?.credential, found?.credential != previous, !clearing, !installingCookie else { return }
        if profile.signIn == .staff {
            // During native sign-in the cookie lands before the session is set.
            guard session != nil else { return }
            if let found {
                do { try await sessions.adopt(found) }
                catch { log.record("session", error); await clear(); return }
            } else { await sessions.forget() }
        }
        let switched = identity != nil && identity?.id != found?.identity.id
        session = found
        if switched { await discardAccountData() }
        await loadAccess()
        await registerPush()
    }

    /// Most recent request wins, even when two refreshes use the same cookie.
    func loadAccess() async {
        guard let path = profile.accessPath, let asked = session else { return }
        let request = UUID()
        accessRequest = request
        session?.identity.permissions = []
        guard let access = try? await load(APIRequest(.get, path)).decode(ServerAccess.self) else { return }
        guard accessRequest == request, session?.credential == asked.credential else { return }
        session?.identity.permissions = access.permissions
    }

    /// Signs out here and removes website data, cached pages and diagnostics.
    /// Discards unsent work along with the account.
    public func clear() async {
        guard !clearing else { return }
        clearing = true
        let old = session
        await sessions.forget()
        session = nil
        await web.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        await discardAccountData()
        clearing = false
        generation = UUID()
        // Local data is gone first. Telling the server must not hold that up.
        if let old {
            let device = pushDevice
            Task { [client, registrar, authenticator, profile] in
                if let registrar, let device {
                    try? await registrar.unregister(device) { _ = try await client.send($0, session: old) }
                }
                if profile.signIn == .staff { try? await authenticator.signOut(old, using: client) }
            }
        }
    }

    private func discardAccountData() async {
        PushController.shared.opened = nil
        log.clear()
        do { try await cache.removeAll() } catch { log.record("cache", error) }
        do { try await queue.removeAll() } catch { log.record("queue", error) }
    }

    /// Sends with whichever session is active, native or web.
    public func send(_ request: APIRequest) async throws {
        _ = try await load(request)
    }

    public func load(_ request: APIRequest) async throws -> APIResponse {
        let used = session?.credential
        do {
            if profile.signIn == .staff { return try await sessions.send(request) }
            guard let session else { throw APIError.notSignedIn }
            return try await client.send(request, session: session)
        } catch {
            if let issue = error as? APIError, issue == .unauthorized || issue == .notSignedIn,
               used != nil, session?.credential == used { await clear() }
            log.record("network", error)
            throw error
        }
    }

    public func sendQueued() async {
        guard let session, session.isValid(), !clearing, !lock.isLocked else { return }
        do {
            _ = try await queue.flush(as: session.identity) { [self] request in
                guard await self.session?.credential == session.credential else { throw APIError.notSignedIn }
                _ = try await client.send(request, session: session)
            }
        }
        catch { log.record("queue", error) }
    }

    // MARK: Push

    private var pushDevice: PushDevice? {
        guard let token = PushController.shared.token else { return nil }
        #if DEBUG
        let environment = PushDevice.Environment.development
        #else
        let environment = PushDevice.Environment.production
        #endif
        return PushDevice(token: token, environment: environment, bundleId: Bundle.main.bundleIdentifier ?? "", appVersion: AppVersion.full)
    }

    func registerPush() async {
        guard let registrar, let device = pushDevice, let identity else { return }
        do { try await registrar.register(device, identity: identity) { [self] in try await send($0) } }
        catch { log.record("push", error) }
    }

    // MARK: Lock

    func phaseChanged(_ phase: ScenePhase) {
        if phase == .background {
            lock.left(at: Date())
            log.flush()
            return
        }
        let wasLocked = lock.isLocked
        lock.returned(at: Date())
        if lock.isLocked && !wasLocked { prompted = false; lockMessage = nil }
        if phase == .active {
            // Ask once by itself. After a cancel, wait for the button.
            if lock.isLocked && !prompted { prompted = true; Task { await unlock() } }
            if let session, !session.isValid() { Task { await expire() } }
            else if ready && !lock.isLocked { Task { await loadAccess() } }
        }
    }

    private func expire() async {
        if let session, !session.isValid() { await clear() }
    }

    public func unlock() async {
        guard lock.isLocked, !checking else { return }
        checking = true
        defer { checking = false }
        switch await ownerCheck.confirm("Unlock \(profile.name)") {
        case .passed: lock.unlock(); lockMessage = nil; await loadAccess(); await sendQueued()
        case .cancelled: lockMessage = nil
        case .failed: lockMessage = "That did not match. Try again."
        case .unavailable: lockMessage = "Set a passcode in the Settings app to unlock, or sign out."
        }
    }

    /// Turning the lock on or off always needs Face ID or the passcode.
    public func setLock(_ enabled: Bool) async -> String? {
        guard lock.mode == .optional, enabled != lock.userEnabled, !checking else { return nil }
        checking = true
        defer { checking = false }
        switch await ownerCheck.confirm(enabled ? "Turn on app lock" : "Turn off app lock") {
        case .passed:
            do { if enabled { try store.write(Data([1]), for: Self.lockKey) } else { try store.delete(Self.lockKey) } }
            catch { log.record("lock", error); return "The setting could not be saved." }
            lock.setEnabled(enabled)
            return nil
        case .cancelled: return nil
        case .failed: return "That did not match. The setting was not changed."
        case .unavailable: return "Set a passcode in the Settings app first."
        }
    }

    /// The way out when Face ID and the passcode are unavailable: everything
    /// behind the lock is removed first, then the app opens signed out.
    public func signOutFromLock() async {
        await clear()
        lock.unlock()
        lockMessage = nil
    }
}

public enum AppVersion {
    public static var short: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0" }
    public static var build: String { Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "0" }
    public static var full: String { "\(short) (\(build))" }
}
#endif
