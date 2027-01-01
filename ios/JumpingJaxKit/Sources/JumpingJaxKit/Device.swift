#if canImport(UIKit)
import Foundation
import LocalAuthentication
import MetricKit
import Network
import Security

/// Keychain storage that never leaves this device or its backups.
public struct KeychainStore: SecureStore {
    public struct Failure: Error, Equatable { public let status: OSStatus }
    private let service: String
    private let accessible: CFString

    /// Pass `availableInBackground` only for apps that send while the phone is
    /// locked, such as Driver location updates.
    public init(service: String = Bundle.main.bundleIdentifier ?? "JumpingJaxKit", availableInBackground: Bool = false) {
        self.service = service
        accessible = availableInBackground ? kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly : kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    }

    private func query(_ key: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: key]
    }

    public func read(_ key: String) throws -> Data? {
        var request = query(key)
        request[kSecReturnData] = true
        request[kSecMatchLimit] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw Failure(status: status) }
        return result as? Data
    }

    public func write(_ data: Data, for key: String) throws {
        let values: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: accessible]
        var status = SecItemUpdate(query(key) as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query(key).merging(values) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw Failure(status: status) }
    }

    public func delete(_ key: String) throws {
        let status = SecItemDelete(query(key) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure(status: status) }
    }
}

public enum OwnerCheckResult: Equatable, Sendable {
    case passed, cancelled, failed
    /// The device has no passcode, so nobody can be checked.
    case unavailable
}

public protocol OwnerCheck: Sendable {
    func confirm(_ reason: String) async -> OwnerCheckResult
}

/// Face ID or Touch ID, with the device passcode as a fallback.
public struct DeviceOwnerCheck: OwnerCheck {
    public init() {}
    public func confirm(_ reason: String) async -> OwnerCheckResult {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { return .unavailable }
        do { return try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) ? .passed : .failed }
        catch let error as LAError {
            switch error.code {
            case .userCancel, .appCancel, .systemCancel: return .cancelled
            case .passcodeNotSet: return .unavailable
            default: return .failed
            }
        } catch { return .failed }
    }
}

@MainActor
public final class ConnectionMonitor: ObservableObject {
    @Published public private(set) var isOnline = true
    private let monitor = NWPathMonitor()

    public init() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor in
                guard let self, self.isOnline != online else { return }
                self.isOnline = online
            }
        }
        monitor.start(queue: DispatchQueue(label: "connection"))
    }
    deinit { monitor.cancel() }
}

/// Records crash and hang summaries that iOS hands over on a later launch.
final class CrashReporter: NSObject, MXMetricManagerSubscriber {
    private let log: DiagnosticsLog
    init(log: DiagnosticsLog) {
        self.log = log
        super.init()
        MXMetricManager.shared.add(self)
    }
    deinit { MXMetricManager.shared.remove(self) }

    func didReceive(_ payloads: [MXMetricPayload]) {}
    func didReceive(_ payloads: [MXDiagnosticPayload]) {
        for payload in payloads {
            for crash in payload.crashDiagnostics ?? [] {
                log.record(.crash, "app", "Crash in \(crash.applicationVersion) build \(crash.metaData.applicationBuildVersion) signal \(crash.signal?.stringValue ?? "-") type \(crash.exceptionType?.stringValue ?? "-")")
            }
            for hang in payload.hangDiagnostics ?? [] {
                log.record(.warning, "app", "Hang of \(Int(hang.hangDuration.converted(to: .seconds).value)) s in \(hang.applicationVersion)")
            }
        }
    }
}
#endif
