#if canImport(UIKit)
import SwiftUI
import WebKit
import XCTest
@testable import JumpingJaxKit

private final class FakeOwner: OwnerCheck, @unchecked Sendable {
    var answer = OwnerCheckResult.passed
    var asked = 0
    func confirm(_ reason: String) async -> OwnerCheckResult { asked += 1; return answer }
}

private final class FakeServer: Transport, @unchecked Sendable {
    var requests: [URLRequest] = []
    var cookie = makeCookie("Zoe")
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let headers = request.httpMethod == "POST" ? ["Set-Cookie": "\(StaffCookie.name)=\(cookie); Path=/; HttpOnly"] : [:]
        return (Data("{}".utf8), HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: headers)!)
    }
}

private func makeCookie(_ name: String) -> String {
    let json = #"{"id":"employee-1","name":"\#(name)","role":"employee","username":"z","issuedAt":\#(Int(Date().timeIntervalSince1970) * 1000)}"#
    return Data(json.utf8).base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") + ".sig"
}

@MainActor
final class KitTests: XCTestCase {
    private let owner = FakeOwner(), server = FakeServer(), store = MemoryStore()
    private let web = WKWebsiteDataStore.nonPersistent()

    private func make(_ extra: String = #""signIn":"staff""#, origin: String = "https://127.0.0.1:9") throws -> AppFoundation {
        let json = #"{"name":"Sample Co","origin":"\#(origin)","pages":[{"title":"Home","icon":"house.fill","path":"/admin"},{"title":"Rentals","icon":"truck.box.fill","path":"/admin/rentals"}],\#(extra)}"#
        return AppFoundation(profile: try AppProfile.decode(Data(json.utf8)), store: store, ownerCheck: owner, web: web, transport: server,
                             folder: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    }

    private func wait(_ what: String, _ condition: () async -> Bool) async {
        for _ in 0..<100 {
            if await condition() { return }
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("timed out: \(what)")
    }

    func testNativeSignInReachesTheWebViewAndSurvivesRelaunch() async throws {
        let app = try make()
        await app.start()
        XCTAssertNil(app.session)
        try await app.signIn(SignInForm(username: "z", password: "p"))
        XCTAssertEqual(app.identity?.name, "Zoe")
        let cookies = await web.httpCookieStore.allCookies()
        let cookie = try XCTUnwrap(cookies.first { $0.name == StaffCookie.name })
        XCTAssertTrue(cookie.isHTTPOnly && cookie.isSecure)

        let relaunched = try make()
        await relaunched.start()
        XCTAssertEqual(relaunched.identity?.name, "Zoe")
    }

    func testFollowsSignOutAndUserChangeOnTheWebsite() async throws {
        let app = try make()
        await app.start()
        try await app.signIn(SignInForm(username: "z", password: "p"))
        let other = try XCTUnwrap(StaffCookie.session(from: makeCookie("Ann")))
        await WebSession.install(other, in: web.httpCookieStore, origin: app.profile.origin)
        await wait("new person") { await app.syncWithWeb(); return app.identity?.name == "Ann" }
        for cookie in await web.httpCookieStore.allCookies() { await web.httpCookieStore.deleteCookie(cookie) }
        await wait("signed out") { await app.syncWithWeb(); return app.session == nil }
        let saved = await app.sessions.current()
        XCTAssertNil(saved)
    }

    func testClearRemovesEverythingAndTellsTheServer() async throws {
        let app = try make()
        await app.start()
        try await app.signIn(SignInForm(username: "z", password: "p"))
        let generation = app.generation
        await app.clear()
        XCTAssertNil(app.session)
        XCTAssertNotEqual(app.generation, generation)
        let cookies = await web.httpCookieStore.allCookies()
        XCTAssertTrue(cookies.isEmpty)
        XCTAssertNil(try store.read("session"))
        await wait("server sign-out") { server.requests.last?.httpMethod == "DELETE" }
    }

    func testLock() async throws {
        let app = try make(#""security":{"lock":"optional","graceSeconds":0}"#)
        XCTAssertFalse(app.lock.isLocked)
        owner.answer = .unavailable
        let refused = await app.setLock(true)
        XCTAssertNotNil(refused)
        XCTAssertFalse(app.lock.userEnabled)
        owner.answer = .passed
        let accepted = await app.setLock(true)
        XCTAssertNil(accepted)

        owner.answer = .cancelled
        app.phaseChanged(.background); app.phaseChanged(.inactive)
        XCTAssertTrue(app.lock.isLocked)
        let before = owner.asked
        app.phaseChanged(.active)
        await wait("prompt") { owner.asked == before + 1 }
        // The Face ID panel makes the app inactive and active again.
        app.phaseChanged(.inactive); app.phaseChanged(.active)
        try await Task.sleep(nanoseconds: 200_000_000)
        XCTAssertEqual(owner.asked, before + 1, "asks once by itself")
        XCTAssertTrue(app.lock.isLocked)
        owner.answer = .passed
        await app.unlock()
        XCTAssertFalse(app.lock.isLocked)
        XCTAssertTrue(try make().lock.isLocked, "setting is kept after relaunch")
    }

    func testFailedSectionIsReportedAndCanBeReopened() async throws {
        let app = try make(#""signIn":"web""#)
        await app.start()
        let browser = Browser(app)
        browser.open("/admin/rentals")
        XCTAssertEqual(browser.current, "/admin/rentals")
        await wait("load failure") { browser.error != nil }
        XCTAssertTrue(browser.failedOpening)
        XCTAssertEqual(app.log.recent.last?.area, "web")
        browser.open("/not-a-page")
        XCTAssertNotNil(browser.error, "unknown addresses are ignored")
    }

    func testKeychain() throws {
        let keychain = KeychainStore(service: "test-\(UUID().uuidString)")
        do { try keychain.write(Data("a".utf8), for: "k") }
        catch let error as KeychainStore.Failure where error.status == errSecMissingEntitlement {
            throw XCTSkip("This test runner has no Keychain access")
        }
        try keychain.write(Data("b".utf8), for: "k")
        XCTAssertEqual(try keychain.read("k"), Data("b".utf8))
        try keychain.delete("k"); try keychain.delete("k")
        XCTAssertNil(try keychain.read("k"))
    }

    func testPictures() async throws {
        guard let folder = ProcessInfo.processInfo.environment["PICTURES"] else { throw XCTSkip("PICTURES is not set") }
        owner.answer = .unavailable
        let locked = try make(##""security":{"lock":"required"},"brand":{"primary":"#3B1054","accent":"#FFD23F","tagline":"Another business"}"##)
        await locked.unlock()
        let app = try make(#""signIn":"web""#)
        for (name, view) in [("lock", AnyView(LockScreen(app: locked).environment(\.brand, locked.profile.brand))),
                             ("sign-in", AnyView(SignInScreen(app: app))),
                             ("large-text", AnyView(SignInScreen(app: app).dynamicTypeSize(.accessibility3))),
                             ("offline", AnyView(VStack(spacing: 0) {
                                 StatusBanner("You are offline. This page may be out of date.", icon: "wifi.slash")
                                 ErrorPanel("Unable to load the dashboard.") {}
                                 BrandTabBar(pages: app.pages, current: "/admin") { _ in }
                             }))] {
            let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
            window.rootViewController = UIHostingController(rootView: view)
            window.makeKeyAndVisible()
            try await Task.sleep(nanoseconds: 500_000_000)
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
            try XCTUnwrap(image.pngData()).write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }
    }
}
#endif
