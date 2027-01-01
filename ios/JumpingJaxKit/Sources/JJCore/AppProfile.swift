import Foundation

public enum ProfileError: Error, Equatable, LocalizedError {
    case missing
    case invalid(String)
    public var errorDescription: String? {
        switch self {
        case .missing: return "Profiles.json is missing from the app."
        case .invalid(let reason): return "Profiles.json: \(reason)"
        }
    }
}

/// Everything that makes one app different from another. Decoded from the app's
/// Profiles.json. Only `name`, `origin` and `pages` are required, so the
/// original Operations file remains valid.
public struct AppProfile: Decodable, Sendable {
    public struct Page: Decodable, Identifiable, Hashable, Sendable {
        public let title: String
        public let icon: String
        public let path: String
        /// Hides the tab from roles without this permission. The server must
        /// still enforce access: hiding a tab is not a security boundary.
        public let permission: Permission?
        public var id: String { path }
    }

    public enum SignIn: String, Decodable, Sendable {
        /// People sign in on the website inside the app.
        case web
        /// People sign in on the shared native screen.
        case staff
    }

    public struct Security: Decodable, Sendable {
        public var lock: LockMode = .optional
        public var graceSeconds: TimeInterval = 300
        public init() {}
        private enum Keys: String, CodingKey { case lock, graceSeconds }
        public init(from decoder: Decoder) throws {
            let box = try decoder.container(keyedBy: Keys.self)
            lock = try box.decodeIfPresent(LockMode.self, forKey: .lock) ?? .optional
            graceSeconds = try box.decodeIfPresent(TimeInterval.self, forKey: .graceSeconds) ?? 300
        }
    }

    public struct Push: Decodable, Sendable {
        public var enabled = false
        /// Server route that stores device tokens. Required when enabled.
        public var registrationPath: String?
        public init() {}
        private enum Keys: String, CodingKey { case enabled, registrationPath }
        public init(from decoder: Decoder) throws {
            let box = try decoder.container(keyedBy: Keys.self)
            enabled = try box.decodeIfPresent(Bool.self, forKey: .enabled) ?? false
            registrationPath = try box.decodeIfPresent(String.self, forKey: .registrationPath)
        }
    }

    public let name: String
    public let origin: Origin
    public let pages: [Page]
    public let brand: Brand
    public let signIn: SignIn
    public let security: Security
    public let push: Push
    public let access: AccessPolicy
    /// Server route that returns {"permissions": [...]}, normally
    /// /api/mobile/me. Without it the app uses its own role table.
    public let accessPath: String?

    private enum Keys: String, CodingKey { case name, origin, pages, brand, signIn, security, push, roles, accessPath }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: Keys.self)
        name = try box.decode(String.self, forKey: .name)
        let url = try box.decode(URL.self, forKey: .origin)
        guard let origin = Origin(url) else { throw ProfileError.invalid("origin must be a plain https address") }
        self.origin = origin
        pages = try box.decode([Page].self, forKey: .pages)
        brand = try box.decodeIfPresent(Brand.self, forKey: .brand) ?? Brand()
        signIn = try box.decodeIfPresent(SignIn.self, forKey: .signIn) ?? .web
        security = try box.decodeIfPresent(Security.self, forKey: .security) ?? Security()
        push = try box.decodeIfPresent(Push.self, forKey: .push) ?? Push()
        accessPath = try box.decodeIfPresent(String.self, forKey: .accessPath)
        if accessPath != nil {
            // Missing and unavailable server grants deny every protected action.
            access = AccessPolicy(grants: [:])
        } else if let custom = try box.decodeIfPresent([String: [String]].self, forKey: .roles) {
            access = try AccessPolicy(configuration: custom)
        } else {
            access = .standard
        }
        try validate()
    }

    private func validate() throws {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else { throw ProfileError.invalid("name is empty") }
        guard let first = pages.first else { throw ProfileError.invalid("pages is empty") }
        guard Set(pages.map(\.path)).count == pages.count else { throw ProfileError.invalid("page paths must be unique") }
        for page in pages where !Origin.isSafe(path: page.path) {
            throw ProfileError.invalid("page path \(page.path) is not allowed")
        }
        guard first.permission == nil else {
            throw ProfileError.invalid("the first page is the landing page and cannot require a permission")
        }
        if let accessPath, !Origin.isSafe(path: accessPath) { throw ProfileError.invalid("accessPath is not allowed") }
        guard security.graceSeconds >= 0 else { throw ProfileError.invalid("graceSeconds cannot be negative") }
        if push.enabled {
            guard let path = push.registrationPath, Origin.isSafe(path: path) else {
                throw ProfileError.invalid("push needs a registrationPath")
            }
        }
        guard brand.primary.contrast(with: brand.accent) >= 3, brand.primary.contrast(with: .white) >= 4.5 else {
            throw ProfileError.invalid("brand colors are too close to read: primary must be dark and accent light")
        }
    }

    public static func decode(_ data: Data) throws -> AppProfile {
        do { return try JSONDecoder().decode(AppProfile.self, from: data) }
        catch let error as ProfileError { throw error }
        catch { throw ProfileError.invalid("the file does not match the expected format") }
    }

    public static func load(from bundle: Bundle = .main) throws -> AppProfile {
        guard let file = bundle.url(forResource: "Profiles", withExtension: "json") else { throw ProfileError.missing }
        return try decode(try Data(contentsOf: file))
    }

    public func visiblePages(for identity: StaffIdentity?) -> [Page] {
        pages.filter { page in
            guard let needed = page.permission else { return true }
            return access.allows(needed, for: identity)
        }
    }

    /// Resolves an in-app destination. Nil unless it sits under a page this
    /// person can see, so notifications cannot open arbitrary addresses.
    public func destination(for path: String, identity: StaffIdentity?) -> String? {
        guard Origin.isSafe(path: path),
              let page = pages.filter({ path == $0.path || path.hasPrefix($0.path + "/") })
                .max(by: { $0.path.count < $1.path.count }),
              visiblePages(for: identity).contains(page) else { return nil }
        return path
    }
}

/// A single https site. All requests, cookies and navigation are checked here.
public struct Origin: Hashable, Sendable {
    public let url: URL

    public init?(_ url: URL) {
        guard url.scheme?.lowercased() == "https", let host = url.host, !host.isEmpty,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.isEmpty || url.path == "/" else { return nil }
        self.url = url
    }

    public var host: String { url.host!.lowercased() }

    public func owns(_ other: URL) -> Bool {
        other.scheme?.lowercased() == "https" && other.host?.lowercased() == host
            && (other.port ?? 443) == (url.port ?? 443) && other.user == nil && other.password == nil
    }

    public static func isSafe(path: String) -> Bool {
        path.hasPrefix("/") && !path.hasPrefix("//") && !path.contains("..")
            && path.rangeOfCharacter(from: CharacterSet(charactersIn: "\\?#%").union(.controlCharacters).union(.whitespacesAndNewlines)) == nil
    }

    public func url(path: String, query: [URLQueryItem] = []) -> URL? {
        guard Origin.isSafe(path: path), var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        parts.path = path
        parts.queryItems = query.isEmpty ? nil : query
        guard let result = parts.url, owns(result) else { return nil }
        return result
    }
}
