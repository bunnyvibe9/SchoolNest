# School Manager

Local-first school administration desktop app. Thai-first GitHub / Primer-inspired interface; Electron + Svelte 5 + TypeScript + Tailwind 4; Drizzle + better-sqlite3 + Zod. No REST server, Express or SvelteKit.

> Work in progress, not a production release. Implemented: secured desktop foundation, reusable generic UI components, migrated database, atomic first-run school setup, login/logout, school editing, paginated user management, password reset, role editing, academic calendars, staff/teacher profiles, classrooms, subjects, assigned courses, overlap-safe weekly timetables, roster-snapshot attendance workflows, weighted assessments, grading-scheme management, decimal score entry and immutable finalized grade revisions, fee types, saved invoice drafts, numbered invoices, payment allocations and live balances, student/guardian records and account links, enrollment and classroom history, and scoped Main-process permission checks. Remaining milestones are tracked in [IMPLEMENTATION.md](IMPLEMENTATION.md). Do not enter real student data yet.

## Requirements

- Node.js 22.12–22.x (tested on 22.23.1)
- Yarn; this repository includes Yarn 4.9.4 and redirects Yarn Classic automatically
- Native build fallback: Python 3 and C++ build tools (Visual Studio Build Tools on Windows; Xcode Command Line Tools on macOS)
- Windows x64 is the release target; current development checks run on macOS arm64

## Install and development

```bash
yarn
yarn dev
```

The first launch creates a migrated, empty database and opens the setup wizard. Create your own administrator password (12–128 characters), then log in. No default production password exists.

## Checks and build

```bash
yarn typecheck
yarn lint
yarn format:check
yarn test
yarn test:e2e
yarn build
yarn dist:win
```

`test` rebuilds the native dependency for Node and restores Electron compatibility even after test failures; `test:e2e` rebuilds for Electron and launches the real built app with isolated temporary userData. `yarn dev` also ensures the Electron native build is ready. If switching runtimes manually, run `yarn native:electron` before launching Electron. Close the running app before dependency rebuilds or migration commands.

`dist:win` must be built and smoke-tested on Windows. It produces an unsigned NSIS installer under `release/`; SmartScreen warnings are expected. macOS distribution, code signing and notarization are not yet release targets. Build success on macOS does not verify the Windows installer.

## Database and migrations

Production: `school.db` in Electron's `userData` folder. Development: `.local/development/school.db` (also the development `userData`). Tests use temporary directories. UUIDs are application-generated v4 TEXT; timestamps are UTC ISO 8601; school business dates are Gregorian `YYYY-MM-DD`.

Every connection enables foreign keys, WAL, a 5000ms busy timeout and NORMAL synchronous mode. There is one writer/application instance; do not place this database on a network share.

```bash
yarn db:generate
yarn db:migrate
```

Edit Drizzle schema, generate and review SQL, then commit both SQL and metadata. Migrations live only in `src/main/database/migrations`. No runtime `CREATE TABLE` or schema push. Startup applies committed migrations; a pending migration on an existing database first creates a verified online backup. Startup refuses a database with a newer migration timestamp.

`db:migrate` targets development only. `yarn db:seed` creates a synthetic school in `.local/demo` with five teachers, four levels, three classrooms, five subjects, fifteen assigned courses with weekly timetables, thirty students, fifteen shared guardians and annual enrollments. It refuses existing databases and prints a random one-time development password. Up to fifteen scheduled attendance sessions and one ad-hoc session are seeded once their dates arrive. Forty-five assessment definitions are included. Once semester start dates arrive, up to forty-five score sheets and one finalized course result are seeded. Two fee types and thirty invoices (including three cancellations) are also seeded. Three invoice drafts (including one cancellation) demonstrate future billing plans. Eighteen payments (including three cancellations) demonstrate full and partial allocations. This command never seeds production. To open the demo, set `SCHOOL_TEST_USER_DATA` to the absolute `.local/demo` directory before `yarn dev`; this override is ignored in packaged builds.

## Architecture and structure

```text
src/main/       Electron lifecycle, protocol, database, repositories, services, IPC
src/preload/    Fixed-channel contextBridge API, no generic invoke
src/renderer/  Svelte pages and reusable UI controls; no Node imports
src/shared/    Zod input schemas, permission catalog and serializable DTOs
scripts/       Development migrations, seed and native build tools
tests/         Temporary-SQLite integration tests and Electron E2E
```

IPC returns `AppResult<T>` and validates both main-frame sender/origin and payload. Main checks session permissions and resource scope. Administrative operations require school scope; assigned/own grants cannot silently become school-wide access. Account DTOs expose no password hashes. The last active super-admin and the immutable root role are protected, and administrators cannot grant or reset accounts above their own permissions. Teacher accounts require a matching active employee profile. Assigned academic reads are filtered by teaching relationships, including direct IDs and reference pickers; picker responses omit HR contact data. Accounts can link at most one employee, student or guardian profile, enforced by Main validation and a database constraint. Student/parent roles require the corresponding school-owned profile; neither has default permissions or a self-service portal. Active student accounts must be disabled before archiving their student record. Profile changes invalidate sessions, and account versions advance even within the same millisecond. Erroneous enrollment closures can be reopened with a reason, restoring the original room interval within its academic year rather than creating a new admission after a gap. Main rechecks active student/year/room, future seat reservations and affected attendance/score sheets. Reopening and its audit commit together; the prior closure reason and cancelled snapshots remain preserved. Enrollments support audited correction of any transfer's date or destination, including earlier transfers and closed enrollments, without reopening membership or changing later transfers. Capacity checks exclude the student's own intervals and account for extensions in the prior room. Only attendance/score rosters within changed membership intervals must be cancelled; unaffected boundary snapshots remain valid. Corrections stay strictly between neighboring history boundaries and preserve closure status, date and reason. Fully elapsed intervals can reference archived students, rooms and years; intervals extending into the present/future still require active room/year context. Transfer cancellation retains the original row, membership dates and reason with cancellation metadata, restores its interval to the previous room, and rechecks capacity and affected attendance/score rosters. It works on active and closed enrollments without changing later transfers or closure metadata. Cancelled rows are shown separately and excluded from membership, seat counts and teacher assignment scope; they cannot be edited or restored in place. Student and enrollment mutations require school-wide permissions; teacher student reads use current dated classroom/course assignments. Weekly timetables repeat throughout their semester and reject classroom or teacher overlaps, including assistant teachers and teacher reassignment. Assigned teachers can read their schedules; school-wide academic managers can edit them. Course context and semester dates are locked once timetable records exist. Attendance sessions snapshot rosters from dated classroom history and preserve student names. Drafts may contain unmarked students; completion requires an explicit status for everyone. Reopening and cancellation require reasons, with transactional audit. Assigned course and homeroom teachers can access their sessions. Backdated enrollment changes that affect live sessions are blocked until those sessions are cancelled; replacement sessions preserve the old history. Assessment setup enforces course-scoped grade permissions, two-place decimal inputs and an active-weight total no greater than 100%. Score sheets snapshot dated rosters, keep blanks distinct from zero and validate complete-roster saves. Finalization requires complete scores and exactly 100% weights, calculates with decimal.js and freezes the inputs, grading ranges and results. Weighted percentage is rounded half-up to two places before scaling and rounding course points. Preview fingerprints prevent stale finalization. Audited reopening retains prior immutable revisions; score cancellation preserves old sheets. Finalized results lock score/assessment changes, and live sheets protect backdated enrollment history. School-wide academic managers can create, copy, edit and archive grading schemes with validated, contiguous ranges. Schemes used by current finalized results are locked; create a copy for a new grading policy or reopen all referencing results first. Active courses also prevent scheme archival. Billing uses school-wide read/manage permissions, decimal-string money and three-place quantities. Invoice lines are rounded half-up to satang before summing; discounts cannot exceed the subtotal. Main validates previews and atomically issues numbered invoices with immutable school/student/line snapshots and request-ID deduplication. Cancellation preserves the number, contents and reason. Payment recording supports cash, transfer and card references, partial payments and up to 100 same-student invoice allocations. Amounts must exactly match allocations and cannot exceed current balances. Numbering, allocations, invoice versions and audit commit together; request IDs deduplicate retries. Cancelling a payment restores its allocated balances while preserving its number and contents. Active payments block invoice cancellation. Start payment entry from an invoice; review and cancel records in the payment workspace. Invoice lists show live balances and can filter outstanding documents. Saved invoice drafts can be reopened, edited, cancelled and issued once. They require a valid student, dates and lines; future issue dates can be saved but not issued early. Drafts receive no invoice number and do not affect balances. Issuance revalidates current references and requires the latest saved version; draft transitions, invoice numbering and audits commit together. The finance report shows current all-time billed, allocated-paid and outstanding totals, plus six aging buckets from not-yet-overdue through over 120 days. It requires school-wide billing-read permission, excludes drafts/cancelled invoices and reversed payments, and calculates aging using today's Asia/Bangkok date. Integer-satang SQL sums return decimal strings without JavaScript safe-integer rounding. It is not a historical as-of statement; invoice summaries and payment allocations can be exported through the export hub. Student details include permission-gated attendance, finalized-grade and billing history. Attendance history shows only that student's snapshots within accessible courses, including unmarked and cancelled records. Grade history projects only the target student's result from immutable revisions within authorized courses, distinguishes reopened revisions from current results, and excludes unfinalized scores. Billing history reuses school-scoped invoice/payment APIs, shows balances and allocations, and links to the finance workspaces; student-profile access alone grants none of these histories. Attendance also supports ad-hoc course sessions with explicit times and an immutable creation reason. These record attendance without changing the weekly timetable; the same dated-roster, classroom-overlap, permission and correction rules apply. Ad-hoc history locks course context and semester dates even when no timetable exists. Dated timetable exceptions support cancellation, same-day time overrides and audited restoration. They retain the weekly course, room and teachers; cross-date moves are not supported. Weekly writes and teacher reassignment recheck dated conflicts. Exception changes also check live classroom/teacher attendance, and require cancelling that slot's live attendance first. Cancelled attendance snapshots remain unchanged. Attendance selection is date-aware and omits cancelled occurrences. Exception reads follow academic course scope; writes require school-wide academic management and current parent/exception versions. Sessions are not stored in the renderer or persisted. Passwords use salted scrypt. Account credentials, request payloads and personal data are excluded from technical logs.

Electron uses context isolation, disabled Node integration, sandboxing, fixed preload APIs, denied external navigation/windows/permissions and a restricted local `app://school` protocol. Production CSP disallows remote scripts and eval. UI source is original; [Primer](https://primer.style/) is visual inspiration only, not copied GitHub code. Shared controls live in `src/renderer/components/ui` without a brand prefix.

## Dashboard

The dashboard uses current SQLite aggregates, not sample data. It requires school-wide `dashboard.read`; student, attendance, grade and finance sections independently require their domain's school-wide read grant. Unauthorized sections are omitted by Main. It shows active student records and today's current-year membership, today's per-session attendance (unmarked is not absent), current-term active-course finalization, and the existing finance totals. Cancelled transfers/sessions and reopened grade revisions do not inflate counts. Refresh reloads one consistent database snapshot; finance remains all-time current status, not historical accounting.

## CSV/XLSX exports

The export hub saves current student fields (without guardians), attendance snapshots, finalized grade results, invoice summaries or payment allocations. Both domain read and export grants are required; when either is assigned-only, Main applies the narrower assignment scope. Billing exports require school scope. Filters include literal text search, applicable date ranges and optional archived/cancelled/reopened history. Blank attendance marks remain blank, and zero scores remain zero.

Files are limited to 10,000 rows and 20 MiB; larger results fail rather than truncate. XLSX stores values as text to preserve identifiers, dates and exact money. CSV is quoted UTF-8 with BOM; import its columns as text in Excel to avoid automatic conversion. Formula-like values receive a leading apostrophe; unsupported control characters and overlong cells are rejected.

Only Main opens the save dialog and selects the destination. It rechecks identity, scope and the data snapshot after encoding, writes an `export.request` intent audit, then publishes a private temporary file by rename. A failed write can therefore leave an intent audit, not a success record. Existing destination files remain untouched on validation, scope, encoding or pre-publication failure. CSV/XLSX automation writes and reads real files while stubbing the OS dialog response; installed-Windows dialog/file verification remains part of the release gate.

## Student import

The import workspace adds new students only. It requires school-wide `student.import` and `student.create`; `active=false` additionally requires `student.delete`. Download the empty XLSX template, fill text cells, then select a CSV UTF-8 or XLSX file through Main's native dialog. Maximum: 10,000 records and 20 MiB. XLSX must have one visible worksheet with plain text cells; numeric/date cells, formulas, rich text, hidden rows/columns, merged cells, named ranges, Excel Tables, images and external links are rejected. The ZIP/XML preflight bounds decompression, coordinates and document complexity before workbook loading.

Required headers are `studentCode`, `firstName`, `lastName`; optional headers match the student export. Unknown/duplicate headers are rejected. Blank optional fields use empty text/null dates, `gender=unspecified`, `status=studying`, `active=true`. Dates use Gregorian `YYYY-MM-DD`; gender accepts `male/female/unspecified`, status accepts `studying/graduated/transferred/withdrawn/suspended`, and active accepts lowercase text `true/false`. Formula-like text beginning with `=`, `+`, `-` or `@` is rejected, including `+66` phone numbers; use `0066` when importing. Apostrophes are not silently removed.

Preview shows every row's errors with pagination, an errors-only filter and full-field inspection. Duplicate codes within the file or the school (including archived students), invalid fields/dates and insufficient archival permission block the entire batch. The preview belongs to its creator, is held only in Main memory, expires after 15 minutes and is discarded on logout, document reload/window loss or navigation away. Confirmation rechecks current permissions, dates and duplicate codes inside an immediate transaction, then reuses the student service for every creation. Students, individual audits and the batch audit (including created IDs) commit together or roll back together. No guardians, accounts or enrollments are created; existing students are never updated. A used token cannot be submitted again.

## Backup and recovery

Pre-migration snapshots use SQLite's online backup API, not a live filesystem copy. Automatic/manual backup settings UI, retention and restore workflow are still pending. Never copy only a live WAL database file. Preserve the database and its WAL/SHM files when investigating a failure; contact the administrator rather than deleting them.

The database and snapshots are **not encrypted**. Protect the OS account and backup directory, and use BitLocker/FileVault. A local login cannot defend against someone with filesystem or administrator access. Technical logs rotate in `userData/logs`.

## Design

See [PRODUCT.md](PRODUCT.md) for product decisions and [DESIGN.md](DESIGN.md) for visual tokens. Desktop minimum is 1280×720; keyboard focus, native controls, Thai-readable sans type, small radii, subtle borders, compact spacing and semantic status colors are intentional. The appearance selector supports light, dark and system themes; only this visual preference is stored in renderer localStorage.
