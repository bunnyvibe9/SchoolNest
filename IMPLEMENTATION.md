# Implementation checkpoints

This is a progress record, not a claim that the complete application ships.

## Accepted scope

One local school/database. Thai default, English planned. Windows unsigned NSIS target, no student/parent portal, reports are exports only. No cloud, shared network database, REST, payment gateway, tax documents or signing. No git push.

## Milestones

1. Foundation: Electron security, Svelte/Tailwind, 24 MONO controls, typed IPC, SQLite/Drizzle migrations, toolchain. Verified: typecheck, lint, build, 12 integration/security tests and sandboxed Electron setup/login/restart E2E pass on macOS arm64.
2. Authentication/admin: first-run/login, school editing with stale-write protection, paginated user management, password reset, role editing, scoped permission guards, last-super-admin protection and transactional audit implemented. Profile relations/assignment and default grading scheme remain; milestone not complete.
3. Academic administration: year/semester editing, grade levels, classrooms, employees/teacher roles, subjects, courses and assignments remain.
4. Students: students/guardians, search/pagination, enrollment and effective-dated classroom history remain.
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

Current verification: TypeScript/svelte-check, lint, formatting, production bundle and 19 temporary-SQLite/security tests pass. Electron E2E passes setup → login → edit school → create finance user → create scoped role → logout → restart. It checks renderer isolation, negative IPC payloads, anonymous access denial, no renderer runtime errors and layouts at 1280/1440/1920 widths. Migration CLI and no-schema-drift generation pass. A real `yarn dev` launch reached application-ready and its owned process group was stopped afterward. Visual review used real Electron screenshots in-thread; the browser tool was unavailable because its installed version is unsupported. The UI detector returned no findings. Online pre-migration snapshot is integrity-checked and finalized in DELETE journal mode so the snapshot is self-contained. CI is configured for Windows/macOS checks and Windows NSIS build but has not run; installed-Windows smoke remains a release blocker. Test each milestone before its local commit.
