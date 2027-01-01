import Foundation

/// Saved copies of server reads, separated by person. Always show `savedAt`
/// next to cached data so nobody mistakes it for the current state.
public actor OfflineCache {
    public struct Entry: Codable, Equatable, Sendable {
        public let savedAt: Date
        public let data: Data
    }
    private let folder: URL
    private let now: @Sendable () -> Date

    public init(folder: URL, now: @escaping @Sendable () -> Date = { Date() }) { self.folder = folder; self.now = now }

    private func file(_ key: String, _ identity: StaffIdentity) -> URL? {
        // File names are hex, so the limit stays under the 255 byte maximum.
        guard !key.isEmpty, key.utf8.count <= 120, !identity.id.isEmpty, identity.id.utf8.count <= 120 else { return nil }
        return folder.appendingPathComponent(identity.id.fileSafe).appendingPathComponent(key.fileSafe)
    }

    public func save(_ data: Data, key: String, for identity: StaffIdentity) throws {
        guard let url = file(key, identity) else { throw APIError.invalidRequest }
        try ProtectedFile.write(try JSONEncoder().encode(Entry(savedAt: now(), data: data)), to: url, level: .whileUnlocked)
    }

    public func read(_ key: String, for identity: StaffIdentity, maxAge: TimeInterval) -> Entry? {
        guard let url = file(key, identity), let raw = try? ProtectedFile.read(url),
              let entry = try? JSONDecoder().decode(Entry.self, from: raw) else { return nil }
        let age = now().timeIntervalSince(entry.savedAt)
        return age >= 0 && age <= maxAge ? entry : nil
    }

    public func removeAll() throws {
        if FileManager.default.fileExists(atPath: folder.path) { try FileManager.default.removeItem(at: folder) }
    }
}

public struct QueuedChange: Codable, Equatable, Identifiable, Sendable {
    public enum State: String, Codable, Sendable { case waiting, sending, needsReview }
    /// Also sent as the Idempotency-Key.
    public let id: UUID
    public let ownerID: String
    public let kind: String
    public let method: APIRequest.Method
    public let path: String
    public let body: Data?
    public let createdAt: Date
    public internal(set) var state: State
    public internal(set) var problem: String?
}

public enum QueueError: Error, Equatable { case kindNotAllowed, full, damaged, notFound }

/// Changes made offline, sent in order when the connection returns.
///
/// Only operations listed in `kinds` can be queued. Mark one `replaySafe` only
/// when its server route ignores a repeated Idempotency-Key (or repeats are
/// harmless). Anything else whose result is unknown stops for a person to
/// review, so a booking or payment is never silently repeated.
public actor ChangeQueue {
    public struct Kind: Sendable {
        public let name: String
        public let replaySafe: Bool
        public init(_ name: String, replaySafe: Bool) { self.name = name; self.replaySafe = replaySafe }
    }
    public struct Result: Equatable, Sendable { public var sent = 0; public var needsReview = 0; public var waiting = 0 }

    private let file: URL
    private let kinds: [String: Kind]
    private let limit: Int
    private let now: @Sendable () -> Date
    private var items: [QueuedChange]?
    private var flushing = false

    public init(file: URL, kinds: [Kind], limit: Int = 500, now: @escaping @Sendable () -> Date = { Date() }) {
        self.file = file
        self.kinds = Dictionary(kinds.map { ($0.name, $0) }, uniquingKeysWith: { _, last in last })
        self.limit = limit
        self.now = now
    }

    private func load() throws -> [QueuedChange] {
        if let items { return items }
        var result: [QueuedChange] = []
        if let data = try ProtectedFile.read(file) {
            // Never overwrite a file that cannot be read: it may hold unsent work.
            guard let saved = try? JSONDecoder().decode([QueuedChange].self, from: data) else { throw QueueError.damaged }
            result = saved
        }
        // The app stopped mid-send: the server may have applied the change.
        for index in result.indices where result[index].state == .sending { settleUnknown(&result[index]) }
        items = result
        return result
    }

    private func save(_ next: [QueuedChange]) throws {
        try ProtectedFile.write(try JSONEncoder().encode(next), to: file, level: .afterFirstUnlock)
        items = next
    }

    private func settleUnknown(_ item: inout QueuedChange) {
        if kinds[item.kind]?.replaySafe == true { item.state = .waiting; return }
        item.state = .needsReview
        item.problem = APIError.outcomeUnknown.errorDescription
    }

    @discardableResult
    public func add(_ kind: String, method: APIRequest.Method = .post, path: String, body: Data?, for identity: StaffIdentity) throws -> QueuedChange {
        guard kinds[kind] != nil else { throw QueueError.kindNotAllowed }
        guard method != .get, Origin.isSafe(path: path) else { throw APIError.invalidRequest }
        let list = try load()
        guard list.count < limit else { throw QueueError.full }
        let item = QueuedChange(id: UUID(), ownerID: identity.id, kind: kind, method: method, path: path, body: body,
                                createdAt: now(), state: .waiting, problem: nil)
        try save(list + [item])
        return item
    }

    public func changes(for identity: StaffIdentity) throws -> [QueuedChange] {
        try load().filter { $0.ownerID == identity.id }
    }

    /// Call after a person has looked at a change that needed review.
    public func resolve(_ id: UUID, resend: Bool) throws {
        var list = try load()
        guard let index = list.firstIndex(where: { $0.id == id && $0.state == .needsReview }) else { throw QueueError.notFound }
        if resend { list[index].state = .waiting; list[index].problem = nil } else { list.remove(at: index) }
        try save(list)
    }

    public func removeAll() throws { try save([]) }

    /// Sends this person's waiting changes. Another person's stay queued, so
    /// work is never submitted under the wrong name.
    @discardableResult
    public func flush(as identity: StaffIdentity, send: @Sendable (APIRequest) async throws -> Void) async throws -> Result {
        var result = Result()
        guard !flushing else { return result }
        flushing = true
        defer { flushing = false }

        let waiting = try load().filter { $0.ownerID == identity.id && $0.state == .waiting }.map(\.id)
        for id in waiting {
            // Reload each time: the list can change while a request is running.
            guard let item = try update(id, { $0.state = .sending }) else { continue }
            do {
                try await send(APIRequest(item.method, item.path, body: item.body, idempotencyKey: item.id.uuidString))
                try remove(id)
                result.sent += 1
            } catch {
                let stop = try settle(id, after: (error as? APIError) ?? .outcomeUnknown)
                if stop { break }
            }
        }
        let left = try changes(for: identity)
        result.needsReview = left.filter { $0.state == .needsReview }.count
        result.waiting = left.filter { $0.state == .waiting }.count
        return result
    }

    private func update(_ id: UUID, _ change: (inout QueuedChange) -> Void) throws -> QueuedChange? {
        var list = try load()
        guard let index = list.firstIndex(where: { $0.id == id }) else { return nil }
        change(&list[index])
        try save(list)
        return list[index]
    }

    private func remove(_ id: UUID) throws { try save(try load().filter { $0.id != id }) }

    /// Returns true when sending should stop for now.
    private func settle(_ id: UUID, after error: APIError) throws -> Bool {
        switch error {
        case .offline, .notSignedIn, .unauthorized, .insecureConnection:
            _ = try update(id) { $0.state = .waiting }
            return true
        case .outcomeUnknown, .timedOut, .cancelled, .unexpectedResponse, .server:
            // A 5xx can also follow a saved change.
            _ = try update(id) { self.settleUnknown(&$0) }
            return true
        case .invalidRequest, .forbidden, .rejected, .redirectBlocked:
            _ = try update(id) { $0.state = .needsReview; $0.problem = error.errorDescription }
            return false
        }
    }
}
