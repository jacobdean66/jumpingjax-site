# Jumping Jax Operations

Open Reception.xcodeproj in Xcode on a Mac. Choose the Reception scheme and an iPhone or iPad simulator running iOS 16 or newer. Press Run. CheckBuild.command runs an unsigned simulator build from Terminal. A paid Apple membership is unnecessary for that build. For device distribution choose your Apple team and verify availability of com.jumpingjaxllc.operations.

This app uses the live Jumping Jax dashboard. Sign in directly through the dashboard. Changes affect real operations. Use a test environment for any edits. For an immediate web shortcut, open https://jumpingjaxllc.com/admin in iPhone Safari and choose Share → Add to Home Screen.

## Read-only smoke test

1. Confirm the login page appears on a clean installation. Check the website identity before signing in. Use the existing authorized account.
2. Open Reception, Schedule, Parties and Rentals. Confirm they show the same data as the corresponding website pages. Check back navigation, rotation and the keyboard on both device sizes.
3. In the menu, turn on the Face ID or passcode lock. Leave for over five minutes and return: it should ask once. Turn it off again.
4. Open Problem report and confirm it holds no customer details.
5. Switch apps to check the privacy cover. Disconnect networking and change sections. Restore networking, reopen the section and check its state before repeating an action.
6. Sign out from the website. Use the app menu to clear local website data and check that private pages require sign-in again.

## Boundaries

Profiles.json controls the title, HTTPS origin and navigation paths for a single compatible site. Change the app icon, display name and bundle ID for a separately branded target. This is a reusable client, not automated provisioning. An independent business must have its own authorized site or backend access.

Behavior comes from the shared package in ios/JumpingJaxKit; see its README. No offline writes, embedded login details or active push service. New section navigation can discard unsaved web forms. External links require approval and use a separate app. The Safari action opens the section start and may require another sign-in. Test downloads, popups, media and voice permissions on a device before relying on them. Version 1.0 (6.1) is on TestFlight.
