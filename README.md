<p align="center">
  <img src="src/renderer/assets/schoolnest.svg" width="112" height="112" alt="SchoolNest schoolhouse icon" />
</p>

<h1 align="center">SchoolNest</h1>
<p align="center"><strong>Your school's daily work, in one local-first desktop app.</strong><br />ระบบบริหารจัดการโรงเรียนบนเดสก์ท็อป — ข้อมูลอยู่บนเครื่องของคุณ</p>
<p align="center">
  <a href="https://github.com/nattapon021099/schoolnest/releases/tag/v0.1.0-beta.1">Download pilot release</a> ·
  <a href="#features">Features</a> ·
  <a href="#development">Development</a> ·
  <a href="#documentation">Documentation</a>
</p>

SchoolNest brings student records, academic planning, attendance, grades and school billing into a Thai-first desktop workspace. It runs on a local SQLite database without a cloud account or application server.

> **Pilot release — not a production certification.** Core workflows are implemented and tested, but installed-platform acceptance, signing and broader recovery/performance checks remain open. Evaluate with synthetic data first; any supervised real use should run alongside established records with independent backups. Do not use this pilot as the school's only system of record.

![SchoolNest role-management workspace in dark mode](docs/assets/workspace-dark.png)
_Actual desktop UI with synthetic test data. Light, dark and system appearance are supported._

## Download

**[SchoolNest v0.1.0-beta.1 →](https://github.com/nattapon021099/schoolnest/releases/tag/v0.1.0-beta.1)**

| Platform                  | Installer                                                                                                      | App archive                                                                                                    | Verification                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| macOS 13+ · Apple Silicon | [DMG](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-arm64.dmg) | [ZIP](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-arm64.zip) | [SHA-256](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-arm64.sha256) |
| macOS 13+ · Intel         | [DMG](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-x64.dmg)   | [ZIP](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-x64.zip)   | [SHA-256](https://github.com/nattapon021099/schoolnest/releases/download/v0.1.0-beta.1/SchoolNest-0.1.0-x64.sha256)   |
| Windows x64               | Build target configured; **no Windows installer in this release**                                              | —                                                                                                              | Installed validation pending                                                                                          |

Both Mac architectures are packaged separately. Intel execution and the declared minimum OS still need validation. App/package version is `0.1.0`; the GitHub tag identifies this distribution as a beta.

### Install on macOS

1. Select Apple Silicon or Intel from **About This Mac**, then download the matching DMG and checksum file.
2. Verify the downloaded file against its listed SHA-256. To check both DMG and ZIP together, download both alongside the manifest and run:
   ```sh
   shasum -a 256 -c SchoolNest-0.1.0-arm64.sha256
   # Intel: SchoolNest-0.1.0-x64.sha256
   ```
3. Copy **SchoolNest.app** into Applications, eject the DMG, then open the app.
4. Create the school and your own administrator account. **There is no default administrator password.**

**These builds are unsigned and not notarized.** Gatekeeper may block them. Only for an artifact you trust and have verified, use the per-app **Privacy & Security → Open Anyway** option if permitted. Never disable Gatekeeper globally or recursively remove quarantine. Checksums verify integrity, not publisher identity. See the [Mac installation guide](docs/MACOS.md).

Already using **School Manager**? Read the [rename/upgrade notes](docs/BRANDING.md) first. The data folder and application ID are intentionally unchanged; do not rename the data directory.

## Features

| Area                 | Workflows                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Students & guardians | Student records, shared guardians, account links, annual enrollment, transfers and retained classroom history                       |
| Academic planning    | Years/terms, staff and teachers, classrooms, subjects, courses, teaching assignments and conflict-checked timetables                |
| Attendance & grades  | Dated roster snapshots, scheduled/ad-hoc attendance, assessments, decimal scores, grading schemes and immutable finalized revisions |
| School finance       | Fee types, saved invoice drafts, numbered invoices/receipts, partial payments, allocations, reversals, balances and debt aging      |
| Administration       | Users, scoped roles, school settings, account appearance, permission-filtered dashboards and audit metadata                         |
| Data operations      | Scoped CSV/XLSX exports, validated create-only student imports, manual/daily/pre-migration backups and same-school restore          |

**Designed for one school and one local application instance.** The current interface is Thai-first, with Asia/Bangkok business dates and THB amounts. There is no cloud synchronization, shared network database, multi-school tenancy or student/parent self-service portal.

## Data protection and recovery

- Main-process validation and scoped authorization protect every exposed operation. Passwords use salted scrypt; sessions stay in memory.
- Electron uses context isolation, sandboxed renderers, disabled Node integration and a fixed preload API.
- Business changes use transactions, version checks and audits. Backups use SQLite's online backup API rather than copying a live database file alone.
- **Database files and backups are not encrypted by the app.** Use OS account protection, FileVault/BitLocker and protected off-device backups. Local login is not protection against filesystem administrators.
- In-app restore requires a usable initialized database and an authorized account. An operator-only [offline recovery procedure](docs/DISASTER_RECOVERY.md) covers an unreadable primary or a new installation using a trusted backup and backup-era credentials; it is not a password-reset wizard.

Packaged data remains under `~/Library/Application Support/School Manager/` on macOS or `%APPDATA%\School Manager\` on Windows. Do not move a live `school.db` alone, delete WAL/SHM files, or keep your only backup on the same disk.

## Development

Requires **Node.js 22.12–22.x**, bundled **Yarn 4.9.4**, and native build tools if a prebuilt SQLite binary is unavailable: Python 3 plus Xcode Command Line Tools on Mac or Visual Studio Build Tools on Windows.

```sh
git clone https://github.com/nattapon021099/schoolnest.git
cd schoolnest
corepack enable
yarn install --immutable
yarn dev
```

Development uses `.local/development`, separate from the installed profile. First launch opens the setup wizard. `yarn db:seed` creates a separate synthetic demo at `.local/demo` and prints a random one-time demo password; it refuses an existing demo database. See [database/demo instructions](docs/TECHNICAL_REFERENCE.md#database-and-migrations).

### Checks and packaging

```sh
yarn typecheck
yarn lint
yarn format:check
yarn test
yarn test:e2e
yarn build

# Build on the matching OS
yarn dist:mac all     # separate Apple Silicon / Intel DMG + ZIP
yarn dist:win        # Windows x64 NSIS installer
yarn icons           # regenerate committed icons on macOS
```

Close development apps before rebuilding native dependencies. `yarn test` switches SQLite to the Node ABI and restores Electron afterward; `yarn test:e2e` rebuilds for Electron and uses temporary profiles. Do not run these native-build commands concurrently.

**Verified locally:** 297 tests across 39 files with three explicit bounded-storage cases enabled, 11 Electron E2Es, and separate arm64 packaged-ASAR helper/KDF checks. Ordinary tests skip the three opt-in image tests. These figures are local evidence, not a claim that GitHub CI or installed Windows/Intel acceptance has passed.

```sh
# macOS only: fills its own bounded images, never the host volume
SCHOOL_STORAGE_FAULTS=1 yarn test tests/storage-full.test.ts
```

Remaining checks include large-WAL/startup responsiveness, cold/slow storage, daily/pre-migration failure coverage, installed upgrades and physical power interruption. An earlier intermittent login timeout still lacks a confirmed root cause. See the [failure-drill evidence](docs/RECOVERY_FAILURE_TESTS.md) and [implementation status](IMPLEMENTATION.md).

## Architecture

```text
Svelte renderer → contextBridge → fixed IPC → service → repository → Drizzle → SQLite
```

**Electron · Svelte 5 · TypeScript · Tailwind CSS 4 · Drizzle · better-sqlite3 · Zod**

| Directory      | Responsibility                                                          |
| -------------- | ----------------------------------------------------------------------- |
| `src/main`     | Lifecycle, security, IPC, services, repositories, database and recovery |
| `src/preload`  | Typed, fixed-channel desktop bridge                                     |
| `src/renderer` | Thai-first pages and reusable UI components                             |
| `src/shared`   | Validation schemas, permissions and serializable contracts              |
| `tests`        | SQLite integration, failure drills and real Electron workflows          |
| `scripts`      | Native builds, migrations, synthetic demo, recovery and packaging       |

No internal REST server, Express or SvelteKit. The compact interface is inspired by GitHub/Primer; SchoolNest is independent and is not affiliated with GitHub.

## Documentation

- [Product scope](PRODUCT.md) · [Design system](DESIGN.md) · [Implementation and release gates](IMPLEMENTATION.md)
- [Technical reference](docs/TECHNICAL_REFERENCE.md) — domain rules, imports/exports, settings, backups and architecture details
- [macOS installation and packaging](docs/MACOS.md) · [Branding and legacy profile compatibility](docs/BRANDING.md)
- [Offline disaster recovery](docs/DISASTER_RECOVERY.md) · [Failure drills](docs/RECOVERY_FAILURE_TESTS.md) · [Restore performance evidence](docs/RESTORE_RESPONSIVENESS.md)

## Feedback and licensing

Report reproducible bugs or feature requests through [GitHub Issues](https://github.com/nattapon021099/schoolnest/issues), including your OS, architecture and release version. **Never post real student data, databases, backups, passwords or sensitive logs in public issues.** Coordinate privately with the maintainer before sharing security-sensitive details.

No project license has been selected yet. Public repository visibility is not a general license to reuse or redistribute the project; contact the maintainer before doing so. Third-party components retain their own licenses.
