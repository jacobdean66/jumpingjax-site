# Shared iOS foundation

One Swift package, one release pipeline and one app generator for all Jumping Jax iOS apps. Operations is the first app on it.

| Folder | Purpose |
| --- | --- |
| `ios/JumpingJaxKit` | Swift package. `JJCore` holds rules that run anywhere; `JumpingJaxKit` adds iOS. Apps import `JumpingJaxKit`. |
| `ios/Template` | `new-app.rb` creates and registers an app. |
| `ios/deploy` | Release pipeline and `apps.json`, the list of apps. |
| `ios/Reception` | Jumping Jax **Operations** (the folder name is historical). It is not the Receptionist app. |
| `ios/fastlane`, `ios/release` | The pipeline that shipped 1.0 (6.1). Kept working. |

## Start an app

```sh
ruby ios/Template/new-app.rb --key receptionist --target Receptionist --name "Jumping Jax Reception" \
  --bundle com.jumpingjaxllc.receptionist --origin https://jumpingjaxllc.com \
  --home /admin/receptionist --icon icon-1024.png
```

Then edit the new `Profiles.json`. For native screens, pass them to the root; sign-in, lock and branding still apply:

```swift
WindowGroup { FoundationRoot { app in ReceptionistHome(app: app) } }
```

An existing project can add `ios/JumpingJaxKit` as a local package, add `Profiles.json` and `NSFaceIDUsageDescription`, and use the same two lines as `ios/Template/App.swift`.

## Profiles.json

Required: `name`, `origin` (https, no path) and `pages` (`title`, `icon`, `path`, optional `permission`). The first page cannot need a permission.

| Optional | Default | Values |
| --- | --- | --- |
| `signIn` | `web` | `web` uses the website's login; `staff` uses the native screen |
| `brand` | 1.0 colors | `primary` (dark) and `accent` (light) as `#RRGGBB`, `tagline`, `logo` (asset name). Unreadable pairs are rejected. |
| `security` | `optional`, 300 | `lock`: `off`, `optional`, `required`; `graceSeconds` |
| `roles` | built in | `{"employee": ["view.rentals"]}`. Replaces the whole built-in table. |
| `push` | off | `enabled`, `registrationPath` |

## The eleven capabilities

1. **Sign-in and Face ID.** `StaffAuthenticator` uses `/api/admin/session`; `DriverAuthenticator` uses `/api/driver/mobile/session`. Sessions live in the Keychain on this device only. The lock accepts Face ID, Touch ID or the passcode. It covers the screen; it does not encrypt the session separately. In Operations each person turns it on in the menu.
2. **Push.** Permission, token registration, sign-out removal and safe opening of tapped alerts. Off until the server part exists (below).
3. **Roles.** `app.can("edit.bookings")` and per-tab `permission`. Roles come from the website's own session. This only controls what is shown: the server must enforce every rule.
4. **Connections.** `app.load(APIRequest(.get, "/api/..."))`. One https origin, TLS 1.2+, no cookie jar or cache, no redirects elsewhere. Reads retry; changes never do. There is no certificate pinning, because a renewed certificate would lock every phone out.
5. **Branding.** From `Profiles.json`, through `@Environment(\.brand)`.
6. **Diagnostics.** Errors, crash and hang summaries, kept on the phone with contact details and credentials removed. People share the report from the menu. Never log form contents: names cannot be detected.
7. **Offline.** An offline notice and reopening of sections that failed to load; `app.cache` for reads; `app.queue` for changes. Operations queues nothing. An app must list each operation it may queue, and `replaySafe: true` is allowed only if that server route ignores a repeated `Idempotency-Key`. Anything else with an unknown result waits for a person, so bookings and payments are never repeated silently.
8. **Components.** `SignInScreen`, `LockScreen`, `DashboardScreen`, `DiagnosticsScreen`, `BrandCover`, `BrandTabBar`, `BrandButtonStyle`, `StatusBanner`, `ErrorPanel`.
9. **Fastlane**, 10. **build numbers** and 11. **TestFlight.** See `ios/deploy/README.md`.

## Turning on push

Needs the owner's approval, because it changes production and the Apple account:

1. Add the Push Notifications capability to the App ID and create an APNs key.
2. Add a server route for `POST` and `DELETE` with `{token, platform, environment, bundleId, appVersion}`. It must take the person from the session, store one row per token and replace the owner when a token moves. The site only has browser push today.
3. Send alerts with `{"aps": {...}, "path": "/admin/rentals"}`. Keep customer details out of alert text.
4. Set `push` in `Profiles.json`, add `App.entitlements` and name it in `apps.json`. The pipeline refuses a mismatch.

## Server limits to know

- Staff sessions last 12 hours and cannot be revoked. Signing out removes the phone's copy only.
- The app reads the role from the session cookie's contents. If that format changes, people stay signed in on the web but tabs with a `permission` disappear. `SessionTests` holds a cookie made by the site's code.

## Tests

- Core, on any computer: `swift test` in this folder.
- Everything: `.github/workflows/ios-foundation.yml`. It has no secrets and cannot upload.
- Only on a real phone: Face ID, camera, microphone, push delivery.
