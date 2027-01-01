#if canImport(UIKit)
import SwiftUI
import JumpingJaxKit

// The example in docs/ios-foundation/integration.md. Kept here so CI compiles
// it using only the package's public parts.

// Replace with the JSON your route returns.
struct CallSummary: Decodable, Identifiable {
    let id: String
    let name: String
}

struct ExampleApp: App {
    @UIApplicationDelegateAdaptor(FoundationAppDelegate.self) private var delegate
    var body: some Scene {
        WindowGroup {
            FoundationRoot(make: { profile in
                // List every change that may wait for a connection. Use
                // replaySafe: true only when the route ignores a repeated
                // Idempotency-Key.
                AppFoundation(profile: profile, queueKinds: [.init("call-note", replaySafe: false)])
            }) { app in CallList(app: app) }
        }
    }
}

struct CallList: View {
    @ObservedObject var app: AppFoundation
    @Environment(\.brand) private var brand
    @State private var calls: [CallSummary] = []
    @State private var savedAt: Date?
    @State private var problem: String?
    private let path = "/api/example/calls"

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if let savedAt { StatusBanner("Saved copy from \(savedAt.formatted())", icon: "wifi.slash") }
                if let problem, calls.isEmpty {
                    ErrorPanel(problem) { Task { await load() } }
                } else {
                    List(calls) { call in
                        HStack {
                            Text(call.name)
                            Spacer()
                            if app.can("edit.bookings") { Button("Add note") { Task { await addNote(call) } } }
                        }
                    }
                }
            }
            .navigationTitle(app.profile.name)
            .tint(Color(brand.primary))
        }
        .task { await load() }
    }

    private func load() async {
        do {
            let response = try await app.load(APIRequest(.get, path))
            calls = try response.decode([CallSummary].self)
            savedAt = nil
            if let person = app.identity { try? await app.cache.save(response.data, key: path, for: person) }
        } catch {
            problem = (error as? APIError)?.errorDescription
            guard let person = app.identity, let saved = await app.cache.read(path, for: person, maxAge: 12 * 60 * 60),
                  let list = try? JSONDecoder().decode([CallSummary].self, from: saved.data) else { return }
            calls = list
            savedAt = saved.savedAt
        }
    }

    private func addNote(_ call: CallSummary) async {
        guard let person = app.identity else { return }
        do {
            let body = try JSONEncoder().encode(["callId": call.id, "note": "Called back"])
            try await app.queue.add("call-note", path: "/api/example/notes", body: body, for: person)
            await app.sendQueued()
        } catch { app.log.record("call-note", error) }
    }
}
#endif
