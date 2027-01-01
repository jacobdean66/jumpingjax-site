import XCTest
@testable import JJCore

private actor Recorder {
    var requests: [APIRequest] = []
    var outcomes: [APIError?]
    init(_ outcomes: APIError?...) { self.outcomes = outcomes }
    func send(_ request: APIRequest) throws {
        requests.append(request)
        if !outcomes.isEmpty, let error = outcomes.removeFirst() { throw error }
    }
}

final class OfflineTests: XCTestCase {
    private let file = temporaryFolder().appendingPathComponent("queue.json")
    private let kinds = [ChangeQueue.Kind("booking", replaySafe: false), .init("location", replaySafe: true)]
    private func queue() -> ChangeQueue { ChangeQueue(file: file, kinds: kinds, limit: 3, now: { issued }) }
    override func tearDown() { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }

    func testSendsInOrderAfterRelaunch() async throws {
        let first = queue()
        let a = try await first.add("booking", path: "/a", body: nil, for: zoe)
        try await first.add("booking", path: "/b", body: nil, for: zoe)
        let server = Recorder()
        let result = try await queue().flush(as: zoe) { try await server.send($0) }
        XCTAssertEqual(result, .init(sent: 2))
        let sent = await server.requests
        XCTAssertEqual(sent.map(\.path), ["/a", "/b"])
        XCTAssertEqual(sent[0].idempotencyKey, a.id.uuidString)
        let left = try await queue().changes(for: zoe)
        XCTAssertTrue(left.isEmpty)
    }

    func testOfflineKeepsEverything() async throws {
        let q = queue()
        try await q.add("booking", path: "/a", body: nil, for: zoe)
        try await q.add("booking", path: "/b", body: nil, for: zoe)
        let server = Recorder(.offline)
        let result = try await q.flush(as: zoe) { try await server.send($0) }
        XCTAssertEqual(result, .init(waiting: 2))
        let count = await server.requests.count
        XCTAssertEqual(count, 1)
    }

    func testUnknownResultIsNeverResentUnlessReplaySafe() async throws {
        let q = queue()
        let booking = try await q.add("booking", path: "/a", body: nil, for: zoe)
        let server = Recorder(.outcomeUnknown)
        let result = try await q.flush(as: zoe) { try await server.send($0) }
        XCTAssertEqual(result, .init(needsReview: 1))
        _ = try await q.flush(as: zoe) { try await server.send($0) }
        var count = await server.requests.count
        XCTAssertEqual(count, 1, "not sent again on its own")
        try await q.resolve(booking.id, resend: true)
        _ = try await q.flush(as: zoe) { try await server.send($0) }
        count = await server.requests.count
        XCTAssertEqual(count, 2)

        let point = try await q.add("location", path: "/l", body: nil, for: dan)
        let gps = Recorder(.outcomeUnknown)
        _ = try await q.flush(as: dan) { try await gps.send($0) }
        _ = try await q.flush(as: dan) { try await gps.send($0) }
        let keys = await gps.requests.map(\.idempotencyKey)
        XCTAssertEqual(keys, [point.id.uuidString, point.id.uuidString])
    }

    func testStoppedMidSendNeedsReview() async throws {
        try await queue().add("booking", path: "/a", body: nil, for: zoe)
        let text = try String(contentsOf: file, encoding: .utf8).replacingOccurrences(of: "waiting", with: "sending")
        try text.write(to: file, atomically: true, encoding: .utf8)
        let states = try await queue().changes(for: zoe).map(\.state)
        XCTAssertEqual(states, [.needsReview])
    }

    func testRejectedChangeDoesNotBlockTheNext() async throws {
        let q = queue()
        try await q.add("booking", path: "/a", body: nil, for: zoe)
        try await q.add("booking", path: "/b", body: nil, for: zoe)
        let server = Recorder(.rejected(status: 409), nil)
        let result = try await q.flush(as: zoe) { try await server.send($0) }
        XCTAssertEqual(result, .init(sent: 1, needsReview: 1))
    }

    func testPeopleAreKeptApart() async throws {
        let q = queue()
        try await q.add("booking", path: "/a", body: nil, for: zoe)
        let server = Recorder()
        _ = try await q.flush(as: dan) { try await server.send($0) }
        let count = await server.requests.count
        XCTAssertEqual(count, 0)
        let waiting = try await q.changes(for: zoe).count
        XCTAssertEqual(waiting, 1)
    }

    func testOverlappingFlushesSendOnce() async throws {
        let q = queue()
        try await q.add("booking", path: "/a", body: nil, for: zoe)
        let server = Recorder()
        let send: @Sendable (APIRequest) async throws -> Void = {
            try await Task.sleep(nanoseconds: 50_000_000)
            try await server.send($0)
        }
        async let one = q.flush(as: zoe, send: send)
        async let two = q.flush(as: zoe, send: send)
        _ = try await (one, two)
        let count = await server.requests.count
        XCTAssertEqual(count, 1)
    }

    func testRefusesUnlistedFullAndDamaged() async throws {
        let q = queue()
        await assertThrows(QueueError.kindNotAllowed) { try await q.add("refund", path: "/a", body: nil, for: zoe) }
        for _ in 0..<3 { try await q.add("booking", path: "/a", body: nil, for: zoe) }
        await assertThrows(QueueError.full) { try await q.add("booking", path: "/a", body: nil, for: zoe) }
        try Data("broken".utf8).write(to: file)
        await assertThrows(QueueError.damaged) { try await queue().add("booking", path: "/a", body: nil, for: zoe) }
        XCTAssertEqual(try Data(contentsOf: file), Data("broken".utf8))
    }

    func testCache() async throws {
        let clock = Clock(), folder = temporaryFolder()
        let cache = OfflineCache(folder: folder, now: { clock.now })
        try await cache.save(Data("x".utf8), key: "/api/routes?d=1", for: dan)
        let hit = await cache.read("/api/routes?d=1", for: dan, maxAge: 60)
        XCTAssertEqual(hit, .init(savedAt: issued, data: Data("x".utf8)))
        let other = await cache.read("/api/routes?d=1", for: zoe, maxAge: 60)
        XCTAssertNil(other)
        clock.advance(61)
        let old = await cache.read("/api/routes?d=1", for: dan, maxAge: 60)
        XCTAssertNil(old)
        try await cache.removeAll()
        XCTAssertFalse(FileManager.default.fileExists(atPath: folder.path))
    }

    func testPushRegistersOncePerPersonAndRetriesFailures() async throws {
        let device = PushDevice(token: Data([0x0a, 0xff]), environment: .production, bundleId: "b", appVersion: "1")
        XCTAssertEqual(device.token, "0aff")
        let registrar = PushRegistrar(path: "/api/push"), server = Recorder(.offline)
        let send: @Sendable (APIRequest) async throws -> Void = { try await server.send($0) }
        await assertThrows(APIError.offline) { try await registrar.register(device, identity: zoe, send: send) }
        try await registrar.register(device, identity: zoe, send: send)
        try await registrar.register(device, identity: zoe, send: send)
        try await registrar.register(device, identity: owner, send: send)
        let count = await server.requests.count
        XCTAssertEqual(count, 3)
    }
}

final class DiagnosticsTests: XCTestCase {
    func testRedaction() {
        let cases = [
            "mail jane.doe@example.com now": "jane.doe", "call +1 (555) 123-4567": "4567", "Authorization: Bearer abc.def": "abc.def",
            #"{"password":"hunter2"}"#: "hunter2", "GET https://x.test/a?token=123": "123",
            "cookie \(staffCookie)": String(staffCookie.prefix(40)), "card 4242 4242 4242 4242": "4242",
        ]
        for (text, secret) in cases { XCTAssertFalse(Redactor.clean(text).contains(secret), Redactor.clean(text)) }
        XCTAssertEqual(Redactor.clean("HTTP 503 at /admin/rentals"), "HTTP 503 at /admin/rentals")
    }

    func testKeepsRecentEventsAcrossLaunches() {
        let file = temporaryFolder().appendingPathComponent("log.json")
        let log = DiagnosticsLog(file: file, limit: 3, now: { issued })
        for n in 1...5 { log.record(.error, "web", "HTTP 50\(n)") }
        log.flush()
        let next = DiagnosticsLog(file: file, limit: 3)
        XCTAssertEqual(next.recent.map(\.message), ["HTTP 503", "HTTP 504", "HTTP 505"])
        XCTAssertTrue(next.report(app: "T", version: "1 (2)", system: "iOS").contains("[error] web: HTTP 505"))
        next.clear(); next.flush()
        XCTAssertTrue(DiagnosticsLog(file: file).recent.isEmpty)
    }
}
