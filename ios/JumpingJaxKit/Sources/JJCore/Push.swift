import Foundation

/// Sent to the profile's registrationPath.
public struct PushDevice: Codable, Equatable, Sendable {
    public enum Environment: String, Codable, Sendable { case development, production }
    public let token: String
    public let platform: String
    public let environment: Environment
    public let bundleId: String
    public let appVersion: String

    public init(token: Data, environment: Environment, bundleId: String, appVersion: String) {
        self.token = token.map { String(format: "%02x", $0) }.joined()
        platform = "ios"
        self.environment = environment; self.bundleId = bundleId; self.appVersion = appVersion
    }
}

public enum PushMessage {
    /// Payloads carry {"path": "/admin/rentals"} beside "aps". Anything outside
    /// the app's own pages is ignored.
    public static func destination(in payload: [AnyHashable: Any], profile: AppProfile, identity: StaffIdentity?) -> String? {
        guard let identity else { return nil }
        return (payload["path"] as? String).flatMap { profile.destination(for: $0, identity: identity) }
    }
}

/// Registers the device once per person and token, and again after a failure.
public actor PushRegistrar {
    private let path: String
    private var done: (owner: String, device: PushDevice)?
    public init(path: String) { self.path = path }

    public func register(_ device: PushDevice, identity: StaffIdentity, send: @Sendable (APIRequest) async throws -> Void) async throws {
        if let done, done.owner == identity.id, done.device == device { return }
        try await send(APIRequest(.post, path, body: try JSONEncoder().encode(device)))
        done = (identity.id, device)
    }

    /// Call before signing out so alerts stop on a shared phone.
    public func unregister(_ device: PushDevice, send: @Sendable (APIRequest) async throws -> Void) async throws {
        done = nil
        try await send(APIRequest(.delete, path, body: try JSONEncoder().encode(device)))
    }
}
