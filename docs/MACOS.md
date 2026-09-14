# macOS packages

macOS is now a distribution target alongside Windows. These are **unsigned development/pilot packages**, not a production release or Mac App Store build.

## Build

Build on macOS with Node 22, Yarn and Xcode Command Line Tools:

```sh
yarn dist:mac          # current host architecture
yarn dist:mac arm64    # Apple Silicon (M-series)
yarn dist:mac x64      # Intel
yarn dist:mac all      # separate packages for both, not a universal binary
```

The command builds the app, produces DMG, ZIP and per-architecture SHA-256 files under `release/`, never publishes, and restores the host Electron native dependency afterward, including on packaging failure. Close running development apps before rebuilding dependencies.

For version 0.1.0:

- `release/SchoolNest-0.1.0-arm64.dmg` / `.zip`
- `release/SchoolNest-0.1.0-x64.dmg` / `.zip`

With both archives and their `.sha256` file in the same directory, verify with `shasum -a 256 -c SchoolNest-0.1.0-arm64.sha256` (or the x64 filename). Checksums establish file integrity, not publisher identity.

The declared minimum is macOS 13, matching the installed Electron44 runtime metadata. Declaring a minimum is not evidence of testing on every supported OS version. Use the arm64 package on Apple Silicon; Intel execution requires separate validation.

## Install and data

End users do not need Node or Yarn; the desktop runtime is bundled.

1. Select the package matching your Mac's **About This Mac** processor/chip.
2. Open the DMG and copy `SchoolNest.app` to Applications, or extract the ZIP and copy the app there. For an older School Manager installation, quit it and follow the [branding/upgrade notes](BRANDING.md); do not rename or delete the legacy data folder. Eject the DMG before normal use.
3. Open the app and create your school/admin account. Use synthetic data until release acceptance is complete.

Gatekeeper may block these unsigned, unnotarized packages. Only if the package is from a source you trust and its checksum matches, use macOS's per-app **Privacy & Security → Open Anyway** flow if offered. Managed Macs may forbid this. Do not disable Gatekeeper globally or remove quarantine recursively. Developer ID signing and notarization are required work before wider distribution; they need an Apple Developer account and explicit signing configuration. No credentials are stored in the repository.

Packaged data normally resides at `~/Library/Application Support/School Manager/`, including `school.db`, backups and logs. It is outside the app bundle; replacing the app does not migrate or import the development database automatically. Development continues to use `.local/development`; `SCHOOL_TEST_USER_DATA` remains ignored in packaged builds. Do not copy a live `school.db` by itself—use the app's backup workflow.

Closing the only window intentionally quits this single-school application after tracked work finishes. Cmd+Q also quits. Retain verified backups outside the same disk; FileVault/OS accounts protect local storage, not an encrypted database format.

## SchoolNest candidates

Download the public [v0.1.0-beta.1 pilot](https://github.com/nattapon021099/schoolnest/releases/tag/v0.1.0-beta.1). The [release manifest](releases/SchoolNest-v0.1.0-beta.1-manifest.json) records the SchoolNest build-source revision and exact file hashes; older School Manager inventories below are historical only.

Newly branded arm64/x64 DMG/ZIPs have been built under the SchoolNest filenames above. All archive/checksum checks passed, bundle names/ID and embedded ICNS were inspected, and the arm64 ASAR KDF/restore helper smoke passed in an isolated development host. The artwork and profile compatibility rules are documented in [BRANDING.md](BRANDING.md). These remain unsigned pilot builds; installed upgrade behavior has not been accepted.

## Historical candidates before SchoolNest branding

DMG/ZIPs for both architectures were refreshed from clean commit `93bfcb2af9e98cd9ea39842cff9fe901835c3036` on2026-09-14 UTC. This replaces the old local archives from `1837bfa` and includes the restore/KDF/shutdown and offline-recovery startup changes. The operator recovery CLI still requires the trusted checkout; it is not a packaged wizard.

[Exact source revision, file sizes and SHA-256 inventory](releases/macos-0.1.0-93bfcb2.json).

This inventory describes the older School-Manager filenames, not newly branded SchoolNest builds. Do not mix files/checksums across these builds. A later rebuild may produce different archive hashes even from the same source. Nothing was published, signed or notarized.

## Evidence and remaining acceptance

Locally on Apple Silicon/macOS26.5.2:

- Both arm64 and x64 DMG/ZIP packages built successfully; all four SHA-256 manifest checks passed.
- All70 compiled files in each ASAR and35 migration files per bundle matched the current local build/source byte-for-byte.
- DMG checksums verified with `hdiutil verify`; ZIP contents passed `unzip -tq`.
- Main executables inspected as arm64 and x86_64 respectively.
- Core Electron E2Es and the arm64 packaged-ASAR helper/native SQLite smoke are checked separately; the latter uses an isolated development host and never launches a real packaged user profile.

CI now builds both Mac package architectures and uploads DMG/ZIP artifacts when the existing macOS job runs. The workflow has not been run remotely; nothing is pushed automatically.

Still required: a clean-account installed-app test, downloaded/quarantined DMG behavior, native dialogs, upgrade/restart/data retention, Intel hardware execution and minimum-OS checks. Signing/notarization, the intermittent login issue and remaining cold/large-storage/physical interruption acceptance are not solved by packaging. Measured warm restore stalls were reduced and synthetic failure drills passed; those are separate, bounded results, not installed acceptance. See [restore evidence](RESTORE_RESPONSIVENESS.md).
