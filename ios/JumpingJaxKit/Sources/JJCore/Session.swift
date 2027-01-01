import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum Credential: Codable, Equatable, Sendable {
    case cookie(name: String, value: String)
    case bearer(String)
}

public struct AppSession: Codable, Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    public var identity: StaffIdentity
    public let credential: Credential
    public let expiresAt: Date

    public init(identity: StaffIdentity, credential: Credential, expiresAt: Date) {
        self.identity = identity; self.credential = credential; self.expiresAt = expiresAt
    }

    public func isValid(at now: Date = Date()) -> Bool { now < expiresAt }
    // Keep credentials out of logs and crash messages.
    public var description: String { "AppSession(\(identity.role.rawValue), credential hidden)" }
    public var debugDescription: String { description }
}

/// The website's staff cookie: base64url(JSON).signature, valid for 12 hours
/// from issuedAt. The app cannot check the signature and does not need to:
/// this only decides what to show. The server verifies it on every request.
public enum StaffCookie {
    public static let name = "jumpingjax-admin-session"
    public static let lifetime: TimeInterval = 12 * 60 * 60

    private struct Payload: Decodable {
        let id, name, role: String
        let readOnly: Bool?
        let issuedAt: Double
        let agentExpiresAt: Double?
    }

    public static func session(from value: String, now: Date = Date()) -> AppSession? {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 2, !parts[1].isEmpty, let data = Data(base64URL: String(parts[0])),
              let payload = try? JSONDecoder().decode(Payload.self, from: data),
              let identity = StaffIdentity(id: payload.id, name: payload.name, serverRole: payload.role,
                                           readOnly: payload.readOnly ?? false) else { return nil }
        var expires = Date(timeIntervalSince1970: payload.issuedAt / 1000).addingTimeInterval(lifetime)
        if payload.readOnly == true {
            guard let limit = payload.agentExpiresAt else { return nil }
            expires = min(expires, Date(timeIntervalSince1970: limit / 1000))
        }
        let session = AppSession(identity: identity, credential: .cookie(name: name, value: value), expiresAt: expires)
        return session.isValid(at: now) ? session : nil
    }
}

extension Data {
    init?(base64URL text: String) {
        var plain = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        plain += String(repeating: "=", count: (4 - plain.count % 4) % 4)
        self.init(base64Encoded: plain)
    }
}

/// Secrets storage. KeychainStore implements this on device.
public protocol SecureStore: Sendable {
    func read(_ key: String) throws -> Data?
    func write(_ data: Data, for key: String) throws
    func delete(_ key: String) throws
}

public final class MemoryStore: SecureStore, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]
    public init() {}
    public func read(_ key: String) throws -> Data? { lock.withLock { values[key] } }
    public func write(_ data: Data, for key: String) throws { lock.withLock { values[key] = data } }
    public func delete(_ key: String) throws { _ = lock.withLock { values.removeValue(forKey: key) } }
}

public struct SignInForm: Sendable {
    public let username, password: String
    public init(username: String, password: String) { self.username = username; self.password = password }
}

public protocol Authenticator: Sendable {
    func signIn(_ form: SignInForm, using client: APIClient) async throws -> AppSession
    func signOut(_ session: AppSession, using client: APIClient) async throws
}

/// POST /api/admin/session, used by owners and employees.
public struct StaffAuthenticator: Authenticator {
    private let path = "/api/admin/session"
    public init() {}

    public func signIn(_ form: SignInForm, using client: APIClient) async throws -> AppSession {
        let body = try JSONEncoder().encode(["username": form.username, "password": form.password])
        let response = try await client.send(APIRequest(.post, path, body: body), session: nil)
        guard let value = response.cookie(StaffCookie.name), let session = StaffCookie.session(from: value, now: client.now())
        else { throw APIError.unexpectedResponse }
        return session
    }

    /// The server only asks the client to drop its cookie. It cannot revoke a
    /// copy made earlier, which stays valid until its 12 hours are up.
    public func signOut(_ session: AppSession, using client: APIClient) async throws {
        _ = try await client.send(APIRequest(.delete, path), session: session)
    }
}

/// POST /api/driver/mobile/session, used by the Driver app.
public struct DriverAuthenticator: Authenticator {
    private let path = "/api/driver/mobile/session"
    private let deviceID, deviceLabel: String
    public init(deviceID: String, deviceLabel: String) { self.deviceID = deviceID; self.deviceLabel = deviceLabel }

    private struct Reply: Decodable {
        struct Driver: Decodable { let id, name: String }
        let sessionToken: String
        let driver: Driver
    }

    public func signIn(_ form: SignInForm, using client: APIClient) async throws -> AppSession {
        let body = try JSONEncoder().encode(["username": form.username, "password": form.password,
                                             "deviceId": deviceID, "deviceLabel": deviceLabel])
        let response = try await client.send(APIRequest(.post, path, body: body), session: nil)
        guard let reply = try? JSONDecoder().decode(Reply.self, from: response.data), !reply.sessionToken.isEmpty
        else { throw APIError.unexpectedResponse }
        // The server owns the real lifetime and answers 401 when it ends.
        return AppSession(identity: StaffIdentity(id: reply.driver.id, name: reply.driver.name, role: .driver),
                          credential: .bearer(reply.sessionToken),
                          expiresAt: client.now().addingTimeInterval(StaffCookie.lifetime))
    }

    public func signOut(_ session: AppSession, using client: APIClient) async throws {
        _ = try await client.send(APIRequest(.delete, path), session: session)
    }
}

/// Owns the signed-in session. One per app.
public actor SessionManager {
    private static let key = "session"
    private let client: APIClient
    private let authenticator: Authenticator
    private let store: SecureStore
    private var session: AppSession?
    private var loaded = false

    public init(client: APIClient, authenticator: Authenticator, store: SecureStore) {
        self.client = client; self.authenticator = authenticator; self.store = store
    }

    /// The valid session, or nil. Expired or unreadable sessions are removed.
    public func current() -> AppSession? {
        if !loaded {
            // A locked Keychain throws: leave `loaded` false so a later call retries.
            guard let data = try? store.read(Self.key) else { return nil }
            session = try? JSONDecoder().decode(AppSession.self, from: data)
            loaded = true
        }
        if let session, session.isValid(at: client.now()) { return session }
        if loaded { forget() }
        return nil
    }

    @discardableResult
    public func signIn(_ form: SignInForm) async throws -> AppSession {
        let result = try await authenticator.signIn(form, using: client)
        try adopt(result)
        return result
    }

    /// Stores a session obtained elsewhere, such as a sign-in on the website.
    public func adopt(_ value: AppSession) throws {
        try store.write(try JSONEncoder().encode(value), for: Self.key)
        session = value
        loaded = true
    }

    /// Always signs out on this device. Returns false when the server could
    /// not be told, for example while offline.
    @discardableResult
    public func signOut() async -> Bool {
        let old = current()
        forget()
        guard let old else { return true }
        do { try await authenticator.signOut(old, using: client); return true }
        catch { return false }
    }

    public func forget() {
        session = nil
        loaded = true
        try? store.delete(Self.key)
    }

    /// Sends with the current session. A 401 ends that session locally, unless
    /// someone signed in again while the request was running.
    public func send(_ request: APIRequest) async throws -> APIResponse {
        guard let used = current() else { throw APIError.notSignedIn }
        do { return try await client.send(request, session: used) }
        catch APIError.unauthorized {
            if session == used { forget() }
            throw APIError.unauthorized
        }
    }
}
