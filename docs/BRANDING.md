# SchoolNest branding

SchoolNest replaces the **School Manager** display name. The school building mark uses deep petrol, mint, warm white and a small gold flag. It appears on setup/login, the workspace header, window/Dock icons and packaged app icons.

## Identity and data compatibility

- Package name: `schoolnest`; product/window name: `SchoolNest`.
- Application/bundle ID remains `th.schoolmanager.desktop` for installation continuity.
- Packaged userData remains `School Manager` under Electron's OS `appData` path, explicitly selected **before** single-instance locking. Database/backups/logs are not moved or copied.
- Development stays at `.local/development`. Packaged builds continue ignoring `SCHOOL_TEST_USER_DATA`.
- Database name, IPC/origin identifiers and school/account IDs are unchanged. No migration is required.
- The local checkout directory is not renamed while tools are using it. The public repository is [nattapon021099/schoolnest](https://github.com/nattapon021099/schoolnest); the local folder name does not determine the application identity.

Typical packaged paths remain `~/Library/Application Support/School Manager/` and `%APPDATA%\School Manager\`. Do not rename these folders to SchoolNest.

On macOS the new bundle is **SchoolNest.app**. Quit the old app first; move the old app bundle out of Applications before installing the new name to avoid confusing duplicate launchers. Retain verified backups and do not remove the data directory. Windows upgrade/shortcut behavior and installed macOS data retention still require platform acceptance; a stable ID/path alone is not proof of an installed upgrade.

## Icon sources

- Vector: `src/renderer/assets/schoolnest.svg`.
- Committed assets: `build/icon.png` (1024px), `build/icon.icns` (macOS), `build/icon.ico` (16–256px Windows frames).
- Regenerate on macOS: `yarn icons` uses native `sips`/`iconutil`, no new dependencies. Other platforms use the committed assets.

The SVG has transparent outer padding; there are no fonts or external assets. Tests validate native containers/frame dimensions and stable profile selection. Prior School-Manager archive manifests remain historical evidence, not checksums for newly branded SchoolNest packages.
