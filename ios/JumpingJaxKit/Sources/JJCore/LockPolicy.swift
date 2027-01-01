import Foundation

public enum LockMode: String, Codable, Sendable {
    case off
    /// Each person turns it on in the app menu.
    case optional
    case required
}

/// When the app must ask for Face ID. Kept free of UI so it can be tested.
public struct LockPolicy: Equatable, Sendable {
    public let mode: LockMode
    public let grace: TimeInterval
    public private(set) var isLocked: Bool
    public private(set) var userEnabled: Bool
    private var leftAt: Date?

    public init(mode: LockMode, grace: TimeInterval, userEnabled: Bool) {
        self.mode = mode; self.grace = grace; self.userEnabled = userEnabled
        isLocked = mode == .required || (mode == .optional && userEnabled)
    }

    public var isActive: Bool { mode == .required || (mode == .optional && userEnabled) }

    public mutating func setEnabled(_ enabled: Bool) {
        userEnabled = enabled
        if !isActive { isLocked = false }
    }

    public mutating func left(at now: Date) { if leftAt == nil { leftAt = now } }

    public mutating func returned(at now: Date) {
        defer { leftAt = nil }
        guard isActive, let leftAt else { return }
        let away = now.timeIntervalSince(leftAt)
        // A clock moved backwards must not extend access.
        if away < 0 || away >= grace { isLocked = true }
    }

    public mutating func unlock() { isLocked = false }
}
