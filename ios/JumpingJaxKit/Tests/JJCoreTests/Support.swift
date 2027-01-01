import Foundation
import XCTest
@testable import JJCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

// Produced by src/lib/admin/delivery-auth.ts with a throwaway secret, issued at `issued`.
let staffCookie = "eyJpZCI6ImVtcGxveWVlLTEiLCJuYW1lIjoiWm_DqyBUZXN0Iiwicm9sZSI6ImVtcGxveWVlIiwidXNlcm5hbWUiOiJ6b2UiLCJpc3N1ZWRBdCI6MTgwMDAwMDAwMDAwMH0.cbDk_OKfqJ2fo6sCnOT7vG21vYeqZdcA_D3xcSZYz9I"
let agentCookie = "eyJpZCI6ImFnZW50IiwibmFtZSI6IkFnZW50Iiwicm9sZSI6Im93bmVyIiwidXNlcm5hbWUiOiJhZ2VudCIsInJlYWRPbmx5Ijp0cnVlLCJhZ2VudEV4cGlyZXNBdCI6MTgwMDAwMDYwMDAwMCwiaXNzdWVkQXQiOjE4MDAwMDAwMDAwMDB9.5eYSghPAW0L6W42Angs6jdUvt4JpRrkWgVQR2yf7Aks"
let issued = Date(timeIntervalSince1970: 1_800_000_000)
let site = Origin(URL(string: "https://example.test")!)!
let zoe = StaffIdentity(id: "employee-1", name: "Zoë Test", role: .employee)
let owner = StaffIdentity(id: "owner", name: "Owner", role: .owner)
let dan = StaffIdentity(id: "driver:dan", name: "Dan", role: .driver)

final class Clock: @unchecked Sendable {
    private let lock = NSLock()
    private var value = issued
    var now: Date { lock.withLock { value } }
    func advance(_ seconds: TimeInterval) { lock.withLock { value += seconds } }
}

final class FakeTransport: Transport, @unchecked Sendable {
    typealias Reply = (URLRequest) throws -> (Int, Data, [String: String])
    private let lock = NSLock()
    private var replies: [Reply]
    private(set) var requests: [URLRequest] = []
    init(_ replies: Reply...) { self.replies = replies }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let reply: Reply = lock.withLock {
            requests.append(request)
            return replies.count > 1 ? replies.removeFirst() : replies[0]
        }
        let (status, data, headers) = try reply(request)
        return (data, HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: headers)!)
    }
}

func client(_ transport: Transport, clock: Clock = Clock()) -> APIClient {
    APIClient(origin: site, transport: transport, now: { clock.now }, pause: { _ in })
}

func temporaryFolder() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("jj-\(UUID().uuidString)") }

func assertThrows<E: Error & Equatable, T>(_ expected: E, line: UInt = #line, _ work: () async throws -> T) async {
    do { _ = try await work(); XCTFail("expected \(expected)", line: line) }
    catch { XCTAssertEqual(error as? E, expected, line: line) }
}

func profile(_ extra: String = "", pages: String = #"{"title":"Home","icon":"house","path":"/admin"},{"title":"Rentals","icon":"truck.box","path":"/admin/rentals","permission":"view.rentals"},{"title":"Pay","icon":"creditcard","path":"/admin/payments","permission":"view.payments"}"#, origin: String = "https://example.test") throws -> AppProfile {
    try AppProfile.decode(Data(#"{"name":"Test","origin":"\#(origin)","pages":[\#(pages)]\#(extra.isEmpty ? "" : ",")\#(extra)}"#.utf8))
}
