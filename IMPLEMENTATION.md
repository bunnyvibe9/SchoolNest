# Implementation checkpoints

This is a progress record, not a claim that the complete application ships.

## Accepted scope

One local school/database. Thai default, English planned. Windows unsigned NSIS target, no student/parent portal, reports are exports only. No cloud, shared network database, REST, payment gateway, tax documents or signing. No git push.

## Milestones

1. Foundation: Electron security, Svelte/Tailwind, reusable desktop controls, typed IPC, SQLite/Drizzle migrations, toolchain. Verified: typecheck, lint, build, 12 integration/security tests and sandboxed Electron setup/login/restart E2E pass on macOS arm64.
2. Authentication/admin: first-run/login, school editing with stale-write protection, paginated user management, password reset, role editing, scoped permission guards, last-super-admin protection and transactional audit implemented. Employee account profiles, validated teacher-role assignment and default grading schemes now exist. Student/guardian profile relations remain with milestone 4; milestone 2 is not complete.
3. Academic administration: implemented year/semester editing and atomic current selection, grade levels, classrooms, employee/teacher records, subjects, courses and main/assistant assignments. Thai forms provide paginated search, year/term filters, active-state changes and searchable references. Main checks school/year relationships, calendar overlaps, stale writes and active references. Assigned teacher reads are filtered in SQL, including direct IDs and references; HR fields are not exposed by pickers. All mutations and audits are transactional. Calendar and room guards now protect enrollment history, reserved capacity and classroom grade-level identity. Extend them to timetable and finalized records as those modules arrive.
4. Students: implemented school-scoped student records, search/pagination, shared guardian creation/linking/editing, archived guardian links, student archival and detail tabs for overview/guardians/enrollment. Annual enrollment is unique per student/year. Transfers append effective-dated half-open classroom history; closure preserves records and cannot be future-dated. Main checks school/year consistency, admission dates, concurrent seat reservations, optimistic versions and transactional audit. Teacher lists and direct IDs are limited to currently assigned students. Student/guardian account-profile linking remains with milestone 2; attendance/grades/billing tabs arrive with their real modules.
5. Teaching: overlap-safe timetable, session roster snapshots and atomic attendance grid remain.
6. Grades: dynamic assessments, keyboard score grid, weighted decimal calculation, non-overlapping grading ranges and finalized snapshots remain.
7. Finance: fee types, immutable issued invoices, decimal calculations, partial/multi-invoice payments, idempotency and cancellation transactions remain.
8. Data: real dashboard aggregates, export hub, safe CSV/XLSX and atomic validated student import remain.
9. Operations: backup/restore/retention, settings, audit viewer and recovery journal remain. Pre-migration backup and basic transactional setup audit already exist.
10. Production gate: regression, performance, Windows CI/NSIS installed-app smoke, security review and full demo dataset remain. Not release-ready until all pass.

## Locked business rules for later milestones

- Main authorization applies to reads, writes, direct IDs, dashboard and exports. Permission grants use school/assigned/own scopes. No student/parent/librarian grants by default.
- Teachers are employees with employee_role, independently of login. Profile relation permits at most one student/employee/guardian; keep one active super-admin.
- Enrollment unique student/year, with effective-dated classroom history and capacity checks; no classroom FK on student. Attendance snapshots historical roster; unmarked is not absent.
- Course points = weighted percentage × course.max_score / 100; require scores complete and weights 100 before finalize. Use decimal half-up rounding to two places. Grade intervals [min,max), top includes 100. Reopen before editing finalized results; preserve snapshots.
- Financial REAL columns retain requested schema, but IPC money is decimal strings and calculations use decimal.js, rounded to satang; money max 999,999,999.99, qty three places. No overpayment or credit wallet. Allocation sum equals payment total for one student. Never manually mark a nonzero invoice paid. Cancel payment before cancelling a paid invoice. Preserve cancelled records and document numbers.
- Import create-only, 10k rows/20MB, preview/validate all rows then transaction. Preserve text IDs, reject formulas, mitigate export formula injection. File dialogs belong to Main.
- Backups use online API, verified temp file then rename. Daily while app open; catch up next launch; retain 30 auto backups, never remove manual snapshots. Restore is reauthenticated, staged, compatible-schema checked, write-blocked, recoverable swap with pre-restore backup and session reset.
- Images will be DB BLOB assets so .db backups include them. No raw renderer filesystem paths.

## Checks

Current verification: TypeScript/svelte-check, lint, formatting and production bundle pass. Thirty-six passing SQLite/security tests cover setup/admin, academic relationships, teacher-profile scopes, atomic demo seed, default grading and migration from the first released schema. Electron E2E covers setup → login → edit school → create finance user → create scoped role → logout → restart, plus teacher → level → classroom → subject → course → teacher account → assigned read-only login. A third Electron E2E covers student → guardian → guardian edit → enrollment → transfer → closure → archival → restart, with persisted history assertions. It checks renderer isolation, negative IPC payloads, anonymous access denial, no renderer runtime errors and layouts at 1280/1440/1920 widths. Migration CLI and no-schema-drift generation pass. A real `yarn dev` launch reached application-ready and its owned process group was stopped afterward. Visual review used real Electron screenshots in-thread; the browser tool was unavailable because its installed version is unsupported. The UI detector returned no findings. Online pre-migration snapshot is integrity-checked and finalized in DELETE journal mode so the snapshot is self-contained. CI is configured for Windows/macOS checks and Windows NSIS build but has not run; installed-Windows smoke remains a release blocker. Test each milestone before its local commit.

## Development demo and next checkpoint

The seed now creates setup, five teachers, four levels, three classrooms, five subjects, fifteen assigned courses, thirty students, fifteen shared guardians and annual enrollments. Operational demo data remain pending. The academic seed uses the same validated services as IPC and is transactionally rolled back on failure. Existing initialized demo databases are never overwritten.

Complete student/guardian account-profile foreign keys, the one-profile constraint and validated account assignment (milestone 2). Then add timetable, attendance, grades and finance. Student migrations and service workflows are implemented, but this is not yet a complete school-management product. Dates use Asia/Bangkok business days; classroom history starts inclusively and ends exclusively. Future transfers reserve seats; termination cannot precede the latest classroom start or be scheduled in the future. Historical transfers are append-only; correction/reopening workflows are not implemented.

## Visual direction replacement

The MONO direction is superseded by the original GitHub / Primer-inspired system in DESIGN.md. Existing renderer components are renamed under `components/ui` and rethemed together; compact layout, semantic light/dark tokens, account/row action menus and appearance selection replace the former visual treatment. This is UI-only: no changes to database design, migrations, services, IPC, permissions or remaining module requirements. Verified with typecheck, lint, formatting, build, all 30 integration/security tests and both Electron E2E flows. E2E now exercises light/dark at 1280/1440/1920 widths, persisted appearance, system appearance and keyboard row menus. Electron screenshots were inspected in-thread; the mechanical UI detector returned no findings. Windows installed-app verification remains pending.
