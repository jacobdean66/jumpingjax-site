import XCTest
@testable import JJCore

final class ProfileTests: XCTestCase {
    func testProfileFromVersion1StillLoadsWithShippedDefaults() throws {
        let value = try profile()
        XCTAssertEqual(value.brand, Brand())
        XCTAssertEqual(value.signIn, .web)
        XCTAssertEqual(value.security.lock, .optional)
        XCTAssertFalse(value.push.enabled)
    }

    func testOperationsProfileIsValid() throws {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../Reception/Profiles.json").standardizedFileURL
        guard FileManager.default.fileExists(atPath: file.path) else { throw XCTSkip("Operations app not checked out") }
        let value = try AppProfile.decode(Data(contentsOf: file))
        XCTAssertEqual(value.origin.host, "jumpingjaxllc.com")
        XCTAssertEqual(value.visiblePages(for: nil).map(\.path),
                       ["/admin", "/admin/receptionist", "/admin/schedule", "/admin/facility", "/admin/rentals"])
    }

    func testRejectsUnsafeProfiles() {
        for origin in ["http://example.test", "https://user:pw@example.test", "https://example.test/admin", "https://example.test?x=1", "file:///etc"] {
            XCTAssertThrowsError(try profile(origin: origin), origin)
        }
        for path in ["admin", "//evil.test", "/a/../b", "/a?token=1", "/a%2e%2e", "/a b"] {
            XCTAssertThrowsError(try profile(pages: #"{"title":"A","icon":"a","path":"\#(path)"}"#), path)
        }
        XCTAssertThrowsError(try profile(pages: ""))
        XCTAssertThrowsError(try profile(pages: #"{"title":"A","icon":"a","path":"/a"},{"title":"B","icon":"a","path":"/a"}"#))
        XCTAssertThrowsError(try profile(pages: #"{"title":"A","icon":"a","path":"/a","permission":"view.x"}"#))
        XCTAssertThrowsError(try profile(#""accessPath":"https://evil.test""#))
        XCTAssertThrowsError(try profile(#""push":{"enabled":true}"#))
        XCTAssertThrowsError(try profile(#""roles":{"manager":[]}"#))
        XCTAssertThrowsError(try profile(##""brand":{"primary":"#FFFFFF"}"##))
        XCTAssertThrowsError(try profile(##""brand":{"accent":"teal"}"##))
        XCTAssertThrowsError(try profile(#""security":{"lock":"sometimes"}"#))
    }

    func testBrandOverride() throws {
        let value = try profile(##""brand":{"primary":"#102030","tagline":"Hi"}"##)
        XCTAssertEqual(value.brand.primary, BrandColor(hex: "#102030"))
        XCTAssertEqual(value.brand.accent, Brand().accent)
        XCTAssertEqual(BrandColor.white.contrast(with: BrandColor(hex: "000000")!), 21, accuracy: 0.01)
    }

    func testOriginOnlyOwnsItself() {
        for good in ["https://example.test/x", "https://EXAMPLE.test:443/x"] { XCTAssertTrue(site.owns(URL(string: good)!), good) }
        for bad in ["http://example.test", "https://example.test.evil.test", "https://sub.example.test", "https://example.test:8443", "https://a@example.test"] {
            XCTAssertFalse(site.owns(URL(string: bad)!), bad)
        }
    }

    func testRoles() throws {
        let value = try profile()
        XCTAssertEqual(value.visiblePages(for: nil).map(\.path), ["/admin"])
        XCTAssertEqual(value.visiblePages(for: zoe).map(\.path), ["/admin", "/admin/rentals"])
        XCTAssertEqual(value.visiblePages(for: owner).count, 3)
        let readOnly = StaffIdentity(id: "a", name: "A", role: .owner, readOnly: true)
        XCTAssertTrue(value.access.allows("view.payments", for: readOnly))
        XCTAssertFalse(value.access.allows("edit.bookings", for: readOnly))
        XCTAssertEqual(StaffIdentity(id: "driver:dan", name: "Dan", serverRole: "employee")?.role, .driver)
        let limited = StaffIdentity(id: "owner", name: "O", role: .owner, permissions: ["view.rentals"])
        XCTAssertTrue(value.access.allows("view.rentals", for: limited))
        XCTAssertFalse(value.access.allows("view.payments", for: limited), "the server's answer replaces the role table")
        XCTAssertEqual(try JSONDecoder().decode(ServerAccess.self, from: Data(#"{"identity":{},"permissions":["a","b"]}"#.utf8)).permissions, ["a", "b"])
        XCTAssertNil(StaffIdentity(id: "x", name: "X", serverRole: "superuser"))
    }

    func testPushOnlyOpensPagesThisPersonCanSee() throws {
        let value = try profile()
        func open(_ path: Any, _ who: StaffIdentity?) -> String? { PushMessage.destination(in: ["path": path], profile: value, identity: who) }
        XCTAssertEqual(open("/admin/rentals/42", zoe), "/admin/rentals/42")
        XCTAssertNil(open("/admin/payments", zoe))
        XCTAssertEqual(open("/admin/payments", owner), "/admin/payments")
        for bad: Any in ["https://evil.test", "//evil.test", "/other", "/administrator", "/admin/../api", 7] { XCTAssertNil(open(bad, owner)) }
    }

    func testServerPolicyDeniesMissingAndRevokedGrants() throws {
        let config = try profile(#""accessPath":"/api/mobile/me","roles":{"owner":["*"]}"#)
        var user = owner
        XCTAssertFalse(config.access.allows("edit.bookings", for: user))
        XCTAssertNil(PushMessage.destination(in: ["path": "/admin"], profile: config, identity: nil))
        user.permissions = ["view.rentals"]
        XCTAssertEqual(config.destination(for: "/admin/rentals", identity: user), "/admin/rentals")
        user.permissions = []
        XCTAssertNil(config.destination(for: "/admin/rentals", identity: user))
    }

    func testLockPolicy() {
        var lock = LockPolicy(mode: .optional, grace: 300, userEnabled: true)
        XCTAssertTrue(lock.isLocked)
        lock.unlock()
        lock.left(at: issued); lock.returned(at: issued + 299)
        XCTAssertFalse(lock.isLocked)
        lock.left(at: issued); lock.left(at: issued + 200); lock.returned(at: issued + 300)
        XCTAssertTrue(lock.isLocked)
        lock.unlock()
        lock.left(at: issued); lock.returned(at: issued - 60)
        XCTAssertTrue(lock.isLocked, "clock moved back")
        lock.setEnabled(false)
        XCTAssertFalse(lock.isLocked)
        XCTAssertTrue(LockPolicy(mode: .required, grace: 0, userEnabled: false).isLocked)
        XCTAssertFalse(LockPolicy(mode: .off, grace: 0, userEnabled: true).isLocked)
    }
}
