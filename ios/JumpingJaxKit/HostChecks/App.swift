import SwiftUI
import WebKit
@testable import JumpingJaxKit

// Checks that need a real app: the Keychain and web loading are unavailable to
// plain package tests. CI builds this in place of a generated app's App.swift
// and reads the result from its private container. It is never part of a shipped app.
@main
struct HostChecks: App {
    var body: some Scene {
        WindowGroup { CheckView() }
    }
}

private struct CheckView: View {
    var body: some View {
        Text("Running checks").task {
            progress("Starting")
            do { try await run(); progress("HOST CHECKS PASSED") }
            catch { progress("HOST CHECKS FAILED: \(error)") }
        }
    }
}

private func progress(_ message: String) {
    let file = URL.documentsDirectory.appendingPathComponent("host-checks.txt")
    let prior = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
    try! (prior + message + "\n").write(to: file, atomically: true, encoding: .utf8)
}

private struct Failed: Error { let what: String }
private func expect(_ condition: Bool, _ what: String) throws {
    guard condition else { throw Failed(what: what) }
    progress("ok: \(what)")
}

@MainActor
private func run() async throws {
    let keychain = KeychainStore(service: "host-check")
    try keychain.delete("k")
    try expect(try keychain.read("k") == nil, "missing Keychain item reads as nil")
    try keychain.write(Data("a".utf8), for: "k")
    try keychain.write(Data("b".utf8), for: "k")
    try expect(try KeychainStore(service: "host-check").read("k") == Data("b".utf8), "Keychain keeps the latest value")
    try expect(try KeychainStore(service: "other").read("k") == nil, "Keychain services are separate")
    try keychain.delete("k")
    try expect(try keychain.read("k") == nil, "Keychain item is removed")

    let json = #"{"name":"Check","origin":"https://localhost:4443","pages":[{"title":"Home","icon":"house","path":"/admin"}]}"#
    let app = AppFoundation(profile: try AppProfile.decode(Data(json.utf8)), store: MemoryStore(), web: .nonPersistent())
    await app.start()
    let browser = Browser(app)
    let root = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
    browser.web.frame = CGRect(x: 0, y: 0, width: 300, height: 300)
    guard let root else { throw Failed(what: "Missing host window") }
    root.addSubview(browser.web)
    try expect(browser.web.configuration.websiteDataStore === app.web, "browser uses the injected cookie store")
    browser.open("/admin")
    for _ in 0..<300 where browser.error == nil { try await Task.sleep(nanoseconds: 100_000_000) }
    try expect(browser.error != nil && !browser.loading, "an unreachable site shows an error")
    try expect(browser.failedOpening, "the section can be reopened when the connection returns")
    try expect(app.log.recent.last?.area == "web", "the failure is in the problem report")
    browser.open("/not-a-page")
    try expect(browser.error != nil, "unknown addresses are ignored")
}
