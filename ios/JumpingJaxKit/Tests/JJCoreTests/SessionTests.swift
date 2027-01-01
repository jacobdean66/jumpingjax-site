import XCTest
@testable import JJCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class SessionTests: XCTestCase {
    private let form = SignInForm(username: "zoe", password: "pw")
    private func signedIn(_: URLRequest) -> (Int, Data, [String: String]) {
        (200, Data(#"{"ok":true}"#.utf8), ["Set-Cookie": "\(StaffCookie.name)=\(staffCookie); Path=/; Max-Age=43200; HttpOnly; SameSite=lax"])
    }

    func testReadsTheWebsitesCookie() throws {
        let session = try XCTUnwrap(StaffCookie.session(from: staffCookie, now: issued))
        XCTAssertEqual(session.identity, zoe)
        XCTAssertEqual(session.expiresAt, issued + 43200)
        XCTAssertNil(StaffCookie.session(from: staffCookie, now: issued + 43200))
        let agent = try XCTUnwrap(StaffCookie.session(from: agentCookie, now: issued))
        XCTAssertTrue(agent.identity.readOnly)
        XCTAssertEqual(agent.expiresAt, issued + 600)
        for bad in ["", ".", "abc", "abc.def", "e30.x", staffCookie + ".x"] { XCTAssertNil(StaffCookie.session(from: bad, now: issued), bad) }
        XCTAssertFalse("\(session) \(String(reflecting: session))".contains(staffCookie))
    }

    func testStaffSignInSendsAndStoresSession() async throws {
        let clock = Clock(), store = MemoryStore()
        let transport = FakeTransport(signedIn, { _ in (200, Data("{}".utf8), [:]) })
        let manager = SessionManager(client: client(transport, clock: clock), authenticator: StaffAuthenticator(), store: store)
        try await manager.signIn(form)
        XCTAssertNil(transport.requests[0].value(forHTTPHeaderField: "Cookie"))
        XCTAssertEqual(transport.requests[0].url?.path, "/api/admin/session")
        _ = try await manager.send(APIRequest(.get, "/api/x"))
        XCTAssertEqual(transport.requests[1].value(forHTTPHeaderField: "Cookie"), "\(StaffCookie.name)=\(staffCookie)")

        // A new launch restores it, and it expires on time.
        let relaunch = SessionManager(client: client(transport, clock: clock), authenticator: StaffAuthenticator(), store: store)
        let restored = await relaunch.current()
        XCTAssertEqual(restored?.identity, zoe)
        clock.advance(43200)
        let expired = await relaunch.current()
        XCTAssertNil(expired)
        XCTAssertNil(try store.read("session"))
        await assertThrows(APIError.notSignedIn) { try await relaunch.send(APIRequest(.get, "/api/x")) }
    }

    func testFailedSignIn() async {
        let refused = SessionManager(client: client(FakeTransport({ _ in (401, Data(), [:]) })), authenticator: StaffAuthenticator(), store: MemoryStore())
        await assertThrows(APIError.unauthorized) { try await refused.signIn(form) }
        let odd = SessionManager(client: client(FakeTransport({ _ in (200, Data("{}".utf8), [:]) })), authenticator: StaffAuthenticator(), store: MemoryStore())
        await assertThrows(APIError.unexpectedResponse) { try await odd.signIn(form) }
    }

    func testRejectedSessionIsRemoved() async throws {
        let store = MemoryStore()
        let manager = SessionManager(client: client(FakeTransport(signedIn, { _ in (401, Data(), [:]) })), authenticator: StaffAuthenticator(), store: store)
        try await manager.signIn(form)
        await assertThrows(APIError.unauthorized) { try await manager.send(APIRequest(.get, "/api/x")) }
        XCTAssertNil(try store.read("session"))
    }

    func testSignOutWorksOffline() async throws {
        let store = MemoryStore()
        let manager = SessionManager(client: client(FakeTransport(signedIn, { _ in throw URLError(.notConnectedToInternet) })), authenticator: StaffAuthenticator(), store: store)
        try await manager.signIn(form)
        let told = await manager.signOut()
        XCTAssertFalse(told)
        XCTAssertNil(try store.read("session"))
    }

    func testDriverSignIn() async throws {
        let transport = FakeTransport({ _ in (200, Data(#"{"ok":true,"sessionId":"s","sessionToken":"tok","driver":{"id":"driver:dan","name":"Dan"}}"#.utf8), [:]) })
        let manager = SessionManager(client: client(transport), authenticator: DriverAuthenticator(deviceID: "d", deviceLabel: "iPhone"), store: MemoryStore())
        let session = try await manager.signIn(form)
        XCTAssertEqual(session.identity, dan)
        _ = try await manager.send(APIRequest(.post, "/api/driver/mobile/location", body: Data("{}".utf8)))
        XCTAssertEqual(transport.requests[1].value(forHTTPHeaderField: "Authorization"), "Bearer tok")
    }
}

final class APIClientTests: XCTestCase {
    func testReadsRetryButChangesNeverDo() async throws {
        let reads = FakeTransport({ _ in throw URLError(.timedOut) }, { _ in (503, Data(), [:]) }, { _ in (200, Data("ok".utf8), [:]) })
        let response = try await client(reads).send(APIRequest(.get, "/x"), session: nil)
        XCTAssertEqual(response.data, Data("ok".utf8))
        XCTAssertEqual(reads.requests.count, 3)

        for code in [URLError.Code.timedOut, .networkConnectionLost, .cancelled] {
            let changes = FakeTransport({ _ in throw URLError(code) })
            await assertThrows(APIError.outcomeUnknown) { try await client(changes).send(APIRequest(.post, "/x"), session: nil) }
            XCTAssertEqual(changes.requests.count, 1)
        }
        let down = FakeTransport({ _ in (503, Data(), [:]) })
        await assertThrows(APIError.server(status: 503)) { try await client(down).send(APIRequest(.post, "/x"), session: nil) }
        XCTAssertEqual(down.requests.count, 1)
        await assertThrows(APIError.offline) { try await client(FakeTransport({ _ in throw URLError(.notConnectedToInternet) })).send(APIRequest(.post, "/x"), session: nil) }
    }

    func testStatusesAndRedirects() async {
        for (status, error) in [(302, APIError.redirectBlocked), (403, .forbidden), (409, .rejected(status: 409)), (500, .server(status: 500))] {
            await assertThrows(error) { try await client(FakeTransport({ _ in (status, Data(), [:]) })).send(APIRequest(.get, "/x"), session: nil) }
        }
        let transport = SecureTransport(origin: site)
        XCTAssertTrue(transport.allowsRedirect(to: URL(string: "https://example.test/b"), method: "GET"))
        XCTAssertFalse(transport.allowsRedirect(to: URL(string: "https://example.test/b"), method: "POST"))
        XCTAssertFalse(transport.allowsRedirect(to: URL(string: "http://example.test/b"), method: "GET"))
        XCTAssertFalse(transport.allowsRedirect(to: URL(string: "https://evil.test/b"), method: "GET"))
    }

    func testRequestsStayOnTheSite() async {
        let transport = FakeTransport({ _ in (200, Data(), [:]) })
        for path in ["//evil.test/x", "https://evil.test", "/a/../b", "/a?b=c"] {
            await assertThrows(APIError.invalidRequest) { try await client(transport).send(APIRequest(.get, path), session: nil) }
        }
        XCTAssertTrue(transport.requests.isEmpty)
        let bad = AppSession(identity: zoe, credential: .cookie(name: "a", value: "b; other=1"), expiresAt: issued + 10)
        await assertThrows(APIError.notSignedIn) { try await client(transport).send(APIRequest(.get, "/x"), session: bad) }
    }

    func testQueryIsEncoded() throws {
        let request = try client(FakeTransport({ _ in (200, Data(), [:]) })).build(APIRequest(.get, "/x", query: [URLQueryItem(name: "q", value: "a&b=c")]), session: nil)
        XCTAssertEqual(request.url?.absoluteString, "https://example.test/x?q=a%26b%3Dc")
    }
}
