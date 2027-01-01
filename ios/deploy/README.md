# Releasing an app

`apps.json` lists every app. From this folder:

| Command | What it does |
| --- | --- |
| `fastlane verify` | Checks every registered app. No Apple calls. |
| `fastlane archive app:operations` | Builds and checks an unsigned archive. No Apple calls. |
| `fastlane beta app:operations` | Signs, uploads and waits for TestFlight. Adds `internalGroups`. Never submits for review or invites the public. |

`beta` runs from the **iOS TestFlight** workflow. GitHub shows its Run button once the file is on the default branch. It uses the `apple-production` environment: `APPLE_TEAM_ID`, `ASC_ISSUER_ID`, `JJX_SIGNING_P8`, and `ENABLE_APPLE_UPLOAD` set to `yes`. An app can use another GitHub environment or Apple account: add `environment` or `account` (`signingKeyId`, `teamSha256`, `issuerSha256`) to its entry in `apps.json`. Secret names stay the same inside each environment.

New apps need their record created in App Store Connect first.

`beta` has not uploaded a build yet. Its parts are tested, but signing and upload are not until someone approves a first run.

## Build numbers

The next build is one more than the highest Apple has for that version, and always above `minimumBuild`. Operations 1.0 is at 6.1, so the next is 7.

The 1.0 pipeline numbers builds from its own workflow counter instead. **Use one pipeline per version.** After the shared pipeline uploads 1.0 builds, the old one can fall behind and Apple will refuse it. Raise `version` when switching.

## Merging into `ios/jumping-jax-operations`

That branch starts signed uploads when the newest commit message is exactly `Request Jumping Jax Fastlane TestFlight` or `Request Jumping Jax upload`. Use any other message for the merge. The merge runs tests only.
