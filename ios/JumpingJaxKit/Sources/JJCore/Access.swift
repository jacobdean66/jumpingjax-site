import Foundation

public enum StaffRole: String, Codable, Sendable, CaseIterable {
    case owner, employee, driver
}

public struct StaffIdentity: Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let role: StaffRole
    public let readOnly: Bool
    /// The server's own answer, once loaded. Replaces the app's role table.
    public var permissions: Set<Permission>?

    public init(id: String, name: String, role: StaffRole, readOnly: Bool = false, permissions: Set<Permission>? = nil) {
        self.id = id; self.name = name; self.role = role; self.readOnly = readOnly; self.permissions = permissions
    }

    /// The server signs drivers in as employees with a "driver:" id.
    /// Returns nil for a role this version does not know, which grants nothing.
    public init?(id: String, name: String, serverRole: String, readOnly: Bool = false) {
        let role: StaffRole
        switch serverRole {
        case "owner": role = .owner
        case "employee": role = id.hasPrefix("driver:") ? .driver : .employee
        default: return nil
        }
        self.init(id: id, name: name, role: role, readOnly: readOnly)
    }
}

/// A named action such as "view.rentals" or "edit.bookings". Anything not
/// starting with "view." counts as a change and is denied to read-only sessions.
public struct Permission: RawRepresentable, Hashable, Codable, Sendable, ExpressibleByStringLiteral {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public init(stringLiteral value: String) { rawValue = value }
    public init(from decoder: Decoder) throws { rawValue = try decoder.singleValueContainer().decode(String.self) }
    public func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        try box.encode(rawValue)
    }
    public var changesData: Bool { !rawValue.hasPrefix("view.") }
}

/// GET accessPath: what the server allows this person to do.
public struct ServerAccess: Decodable, Sendable {
    public let permissions: Set<Permission>
}

/// Maps roles to permissions. Controls what the app shows; the server decides
/// what is allowed.
public struct AccessPolicy: Equatable, Sendable {
    private let grants: [StaffRole: Set<Permission>]
    private static let everything: Permission = "*"

    public init(grants: [StaffRole: Set<Permission>]) { self.grants = grants }

    public init(configuration: [String: [String]]) throws {
        var result: [StaffRole: Set<Permission>] = [:]
        for (name, permissions) in configuration {
            guard let role = StaffRole(rawValue: name) else { throw ProfileError.invalid("unknown role \(name)") }
            result[role] = Set(permissions.map(Permission.init(rawValue:)))
        }
        grants = result
    }

    public static let standard = AccessPolicy(grants: [
        .owner: [everything],
        .employee: ["view.dashboard", "view.reception", "view.schedule", "view.parties", "view.rentals", "edit.bookings"],
        .driver: ["view.routes", "edit.deliveries"],
    ])

    public func allows(_ permission: Permission, for identity: StaffIdentity?) -> Bool {
        guard let identity, let granted = identity.permissions ?? grants[identity.role] else { return false }
        if identity.readOnly && permission.changesData { return false }
        return granted.contains(Self.everything) || granted.contains(permission)
    }
}
