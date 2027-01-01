# Integrating an app

For the builders of Receptionist, Command Center and Marketing Studio.

## Facts

| | |
| --- | --- |
| Repository, branch | `jacobdean66/jumpingjax-site`, `ios/shared-foundation` |
| Package | `ios/JumpingJaxKit` (local Swift package) |
| Product, import | `JumpingJaxKit`. Do not import `JJCore` directly. |
| Third-party dependencies | None |
| Needs | iOS 16 or later. Xcode 15 or later to develop, iOS 26 SDK to upload. |
| Your app's folder | `ios/<Target>`, one level below `ios/`, so the package is `../JumpingJaxKit` |

`ios/Reception` is the **Operations** app, despite its name. Do not build Receptionist there.

Each app has its own folder, project, bundle ID, icon, `Profiles.json`, entitlements and entry in `ios/deploy/apps.json`. Nothing is shared at runtime: two apps on one phone cannot read each other's Keychain or files, and each needs its own sign-in.

## Ownership

Change only your app's folder and your entry in `apps.json`. If you need something in the package, ask for it or make a small separate commit there; every app gets it. Never edit `ios/fastlane` or `ios/release`, which belong to Operations 1.0. Never push a commit to `ios/jumping-jax-operations` whose message is `Request Jumping Jax Fastlane TestFlight` or `Request Jumping Jax upload`: those start an upload to Apple.

## New app

Branch from `ios/shared-foundation` and run one of these from the repository root. Bundle IDs are suggestions; the owner confirms them, since they cannot change after the first upload.

```sh
ruby ios/Template/new-app.rb --key receptionist --target Receptionist --name "Jumping Jax Reception" \
  --bundle com.jumpingjaxllc.receptionist --origin https://jumpingjaxllc.com --home /admin/receptionist --icon icon.png

ruby ios/Template/new-app.rb --key command-center --target CommandCenter --name "Command Center" \
  --bundle com.jumpingjaxllc.commandcenter --origin https://jumpingjaxllc.com --home /admin/agents --icon icon.png

ruby ios/Template/new-app.rb --key marketing-studio --target MarketingStudio --name "Marketing Studio" \
  --bundle com.jumpingjaxllc.marketing --origin https://jumpingjaxllc.com --home /admin/social-posts --icon icon.png
```

The icon is a 1024 x 1024 PNG. Command Center is only for the owner, so add `--lock required`. The result opens the website section behind native sign-in and the lock. Add tabs in `Profiles.json`:

```json
"pages": [
  {"title": "Posts", "icon": "photo.stack.fill", "path": "/admin/social-posts"},
  {"title": "Studio", "icon": "wand.and.stars", "path": "/admin/social-posts/studio"},
  {"title": "Campaigns", "icon": "megaphone.fill", "path": "/admin/campaigns", "permission": "view.marketing"}
]
```

An app for a different business uses its own `--origin`. That site must offer the same sign-in route, or the app supplies its own `Authenticator`.

## Existing Xcode project

1. File > Add Package Dependencies > Add Local, choose `ios/JumpingJaxKit`, add product `JumpingJaxKit` to the app target. In the project file this is:

   ```
   XCLocalSwiftPackageReference { relativePath = ../JumpingJaxKit; }
   XCSwiftPackageProductDependency { productName = JumpingJaxKit; }
   ```
2. Add `Profiles.json` to the target's resources.
3. Add `NSFaceIDUsageDescription` to the target. iOS closes the app on Face ID without it.
4. Use the app delegate and root view from `ios/Template/App.swift`.
5. Add the app to `ios/deploy/apps.json` and run `fastlane verify` in `ios/deploy`.
6. If a workflow uses a sparse checkout, include `ios/JumpingJaxKit`.

## Native screens

`ios/JumpingJaxKit/Tests/JumpingJaxKitTests/Example.swift` is a complete example that CI compiles: loading, a saved copy for offline, permissions, a queued change and shared components. Its routes are placeholders. The parts you will use most:

| Need | Code |
| --- | --- |
| Root with your own screens | `FoundationRoot { app in MyHome(app: app) }` |
| Web sections as they are | `FoundationRoot()` |
| Who is signed in | `app.identity?.name`, `app.identity?.role` |
| Show or hide an action | `if app.can("edit.bookings") { ... }` |
| Read | `try await app.load(APIRequest(.get, "/api/...")).decode(MyType.self)` |
| Change | `try await app.load(APIRequest(.post, "/api/...", body: data, idempotencyKey: id))` |
| Save for offline | `app.cache.save(data, key:for:)`, `app.cache.read(_:for:maxAge:)`. Show `savedAt`. |
| Change made offline | `app.queue.add(...)`, then `await app.sendQueued()` |
| Changes needing a person | `app.queue.changes(for:)` with state `needsReview`, then `resolve(_:resend:)` |
| Report a problem | `app.log.record("calls", error)`. Never pass customer text. |
| Online state | `@ObservedObject` on `app.connection`, then `isOnline` |
| Colors | `@Environment(\.brand)`, `Color(brand.accent)`, `BrandButtonStyle()` |

`APIError.outcomeUnknown` means a change may have been saved. Ask the person to check. Do not retry in code.

## Server routes

Once `ios/foundation-server` is live, start every route the app calls with:

```ts
import { requireMobile } from "@/lib/mobile/session";

const auth = await requireMobile(request, "edit.bookings");
if (!auth.ok) return NextResponse.json({ error: "Unauthorized" }, { status: auth.status });
```

It re-checks the account on each request, so a disabled person stops immediately. Add new permissions to `GRANTS` in `src/lib/mobile/access.ts`. Then set `"accessPath": "/api/mobile/me"` in your `Profiles.json`. Until then, existing routes keep their own checks.

## Check your work

```sh
ruby ios/deploy/test/release_test.rb
cd ios/deploy && fastlane archive app:<key>     # Mac with Xcode 26; does not contact Apple
```
