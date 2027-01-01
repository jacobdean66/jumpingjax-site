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
    private let lock = NSLock()
    private var received: [URLRequest] = []
    var requests: [URLRequest] { lock.withLock { received } }
    var cookie = makeCookie("Zoe")
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        lock.withLock { received.append(request) }
        let headers = request.httpMethod == "POST" ? ["Set-Cookie": "\(StaffCookie.name)=\(cookie); Path=/; HttpOnly"] : [:]
        let body = request.url?.path == "/api/mobile/me" ? #"{"permissions":["view.rentals"]}"# : "{}"
        return (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: headers)!)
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

    func testServerPermissionsReplaceTheRoleTable() async throws {
        let app = try make(#""signIn":"staff","accessPath":"/api/mobile/me""#)
        await app.start()
        try await app.signIn(SignInForm(username: "z", password: "p"))
        XCTAssertTrue(app.can("view.rentals"))
        XCTAssertFalse(app.can("edit.bookings"), "an employee has this in the app's table, but the server did not grant it")
        await app.syncWithWeb()
        XCTAssertFalse(app.can("edit.bookings"), "kept when the web cookie is read again")
    }

    func testObserverIsReleasedAndStartIsIdempotent() async throws {
        var app: AppFoundation? = try make()
        weak var reference = app
        await app?.start()
        await app?.start()
        app = nil
        await wait("foundation released") { reference == nil }
        await Task.yield()
        let next = try make()
        await next.start()
        try await next.signIn(SignInForm(username: "z", password: "p"))
        await next.clear()
        XCTAssertNil(next.session)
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

    func testPictures() async throws {
        guard let folder = ProcessInfo.processInfo.environment["PICTURES"] else { throw XCTSkip("PICTURES is not set") }
        owner.answer = .unavailable
        let locked = try make(##""security":{"lock":"required"},"brand":{"primary":"#3B1054","accent":"#FFD23F","tagline":"Another business"}"##)
        await locked.unlock()
        let app = try make(#""signIn":"web""#)
        for (name, view) in [("lock", AnyView(LockScreen(app: locked).environment(\.brand, locked.profile.brand))),
                             ("sign-in", AnyView(SignInScreen(app: app))),
                             ("dark", AnyView(SignInScreen(app: app).environment(\.colorScheme, .dark))),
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
            window.layoutIfNeeded()
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { context in
                window.layer.render(in: context.cgContext)
            }
            window.isHidden = true
            window.rootViewController = nil
            try XCTUnwrap(image.pngData()).write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }
    }
}
#endif
