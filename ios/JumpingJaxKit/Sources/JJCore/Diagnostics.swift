import Foundation

/// Removes customer details and credentials from text before it is stored.
public enum Redactor {
    private static let rules: [(NSRegularExpression, String)] = [
        (#"(?i)\b(bearer|basic)\s+\S+"#, "$1 [hidden]"),
        (#"(?i)\b(password|token|secret|cookie|authorization|session)\b(["']?\s*[:=]\s*)("[^"]*"|[^\s,;&}]+)"#, "$1$2[hidden]"),
        (#"(https?://[^\s?#"]+)[?#][^\s"]*"#, "$1?[hidden]"),
        (#"(?i)[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}"#, "[email]"),
        (#"\+?\d[\d\s().\-]{8,}\d"#, "[number]"),
        (#"[A-Za-z0-9_\-+/=.]{32,}"#, "[token]"),
    ].map { (try! NSRegularExpression(pattern: $0.0), $0.1) }

    public static func clean(_ text: String) -> String {
        var result = String(text.prefix(2000))
        for (rule, replacement) in rules {
            result = rule.stringByReplacingMatches(in: result, range: NSRange(result.startIndex..., in: result), withTemplate: replacement)
        }
        return result
    }
}

public struct DiagnosticEvent: Codable, Equatable, Sendable {
    public enum Level: String, Codable, Sendable { case info, warning, error, crash }
    public let correlationID: UUID?
    public let date: Date
    public let level: Level
    public let area: String
    public let message: String
}

/// Recent problems, kept only on this device. Nothing is sent anywhere: a
/// person shares the report from the app menu. Names and addresses typed into
/// free text cannot be recognised, so log events, never form contents.
public final class DiagnosticsLog: @unchecked Sendable {
    private let lock = NSLock()
    private let queue = DispatchQueue(label: "diagnostics")
    private let file: URL?
    private let limit: Int
    private let now: @Sendable () -> Date
    private var events: [DiagnosticEvent] = []

    public init(file: URL?, limit: Int = 300, now: @escaping @Sendable () -> Date = { Date() }) {
        self.file = file; self.limit = limit; self.now = now
        if let file, let data = try? ProtectedFile.read(file), let saved = try? JSONDecoder().decode([DiagnosticEvent].self, from: data) {
            events = saved.suffix(limit)
        }
    }

    public func record(_ level: DiagnosticEvent.Level, _ area: String, _ message: String) {
        let event = DiagnosticEvent(correlationID: UUID(), date: now(), level: level, area: Redactor.clean(area), message: Redactor.clean(message))
        lock.withLock { events = (events + [event]).suffix(limit) }
        persist()
    }

    public func record(_ area: String, _ error: Error) {
        let issue = error as NSError
        // Codes only: system descriptions can contain addresses and file names.
        record(.error, area, "\(issue.domain) \(issue.code)")
    }

    public var recent: [DiagnosticEvent] { lock.withLock { events } }

    public func clear() { lock.withLock { events = [] }; persist() }

    public func report(app: String, version: String, system: String) -> String {
        let stamp = ISO8601DateFormatter()
        let lines = recent.map { "\(stamp.string(from: $0.date)) [\($0.level.rawValue)] \($0.area): \($0.message) \($0.correlationID?.uuidString ?? "")" }
        return (["\(app) \(version)", system, "Created \(stamp.string(from: now()))", ""] + (lines.isEmpty ? ["No problems recorded."] : lines)).joined(separator: "\n")
    }

    /// Waits for pending writes. Used before the app is suspended and in tests.
    public func flush() { queue.sync {} }

    private func persist() {
        guard let file else { return }
        queue.async { [self] in
            guard let data = try? JSONEncoder().encode(recent) else { return }
            try? ProtectedFile.write(data, to: file, level: .afterFirstUnlock)
        }
    }
}
