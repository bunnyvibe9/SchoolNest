# Restore preparation responsiveness

## Reproduce

Run `yarn bench:restore` from the repository root. This opt-in benchmark builds the real Electron app, uses an isolated temporary school, and invokes the actual `restore:open` IPC path. The default mode does not commit a restore. No mode accesses a real school database: `--backups` replaces only its stopped temporary fixture, while the explicit `--commit` mode below commits and recovers only that owned temporary school.

- Requires at least 4 GiB free in the temporary filesystem.
- Builds a base snapshot, then adds 0/64/256 MiB of synthetic audit payloads to private copies.
- SQLite/index overhead makes actual files larger than the payload target.
- Runs each size three times, with a 10 ms heartbeat in Electron Main.
- Checks that every preview succeeds, needs no migration, can be discarded, and leaves the source SHA-256 unchanged.
- Removes temporary databases on normal completion/error. Interrupted processes can leave temporary files.
- Writes raw measurements under `.local/benchmarks/`; it is not part of normal test/CI runs.

The host script uses Node's built-in SQLite, while the app uses its normal Electron-native better-sqlite3. The file picker is stubbed. No real school data is used.

## Baseline: synchronous preparation

Measured on Apple M4 Max, macOS arm64, Electron 44.3.0 (embedded Node 24.20.0), with application code at `c5831e9`. [Raw measurements](benchmarks/restore-main-baseline.json).

| Actual file size | Median preparation wall time | Worst Main heartbeat gap |
| ---------------- | ---------------------------: | -----------------------: |
| 0.64 MiB         |                      48.5 ms |                  48.7 ms |
| 75.38 MiB        |                     374.6 ms |                 217.4 ms |
| 299.71 MiB       |                   1,405.8 ms |                 712.8 ms |

Idle heartbeat maximum: 12.2 ms. The larger samples exceed the exploratory 100 ms responsiveness budget. This confirms a Main responsiveness problem during preparation; it is not merely hypothetical. The script reports observations rather than returning a performance pass/fail exit code.

## After utility-process isolation

The same validation engine now runs in a dedicated Electron utility process. Main allocates its private directory, checks a strict result bound to that directory ID and school, acknowledges receipt, and waits for process exit before publishing. Crashes and malformed/duplicate responses fail without replacing the primary database. A 10-minute preparation deadline requests termination; cleanup and completion still wait for exit. Failure cleanup occurs after exit; service busy/idle and shutdown waiting include that exit. Invalidated sessions still cannot publish previews. Logout invalidates rather than immediately terminating ongoing preparation; the finished copy is removed.

No schema, migration-prefix, integrity, foreign-key, school or administrator checks were removed. Helper failures are not mislabeled as invalid backup files. Native helper output/reports are not forwarded; only bounded machine error codes cross the private channel.

The identical three-run benchmark on the same host produced these [raw measurements](benchmarks/restore-utility-process.json). UUID/index layout makes file sizes vary slightly.

| Actual file size | Median preparation wall time | Worst Main heartbeat gap |
| ---------------- | ---------------------------: | -----------------------: |
| 0.64 MiB         |                     163.0 ms |                  13.4 ms |
| 75.39 MiB        |                     470.2 ms |                  15.7 ms |
| 299.73 MiB       |                   1,472.3 ms |                  17.7 ms |

Main responsiveness improved; total preparation is not faster. Spawning a helper adds overhead, especially for small files. Main RSS after the largest run was 221.9 MiB, but this excludes the child and does not establish total peak memory.

Unit checks cover exit ordering, timeout, malformed/duplicate/wrong-owner responses, crash-after-result and fork failure. Real Electron checks kill a helper, reject non-SQLite input, invalidate a session during held preparation, verify cleanup/no surviving helper, and successfully prepare/discard again. Existing restore/controller/relaunch tests still cover the unchanged validation and installation paths.

An unsigned macOS arm64 package was also built, and the same focused test passed with its worker loaded from `app.asar` and its packaged native dependencies. The packaged application's real user profile was never launched. Reproduce after `yarn build`:

```sh
CSC_IDENTITY_AUTO_DISCOVERY=false yarn electron-builder --mac --arm64 --dir --publish never
SCHOOL_TEST_RESTORE_WORKER="$PWD/release/mac-arm64/School Manager.app/Contents/Resources/app.asar/out/main/restore-worker.cjs" yarn playwright test tests/e2e/restore-process.spec.ts
```

This checks ASAR/helper packaging on macOS, not installed-Windows acceptance or a full installed-app smoke test.

## Remaining live-path baseline

Run `yarn bench:restore --backups` for manual creation and retained-safety reveal. This reuses the same sizes, three repetitions and Main heartbeat. Each size is installed only into the benchmark's **stopped temporary school**, then relaunched. Automatic backups are disabled in that synthetic fixture to avoid contaminating measurements. No live primary is copied or replaced.

The safety-reveal case uses deliberately synthetic terminal journal metadata plus a checksummed copy, not an actual restore commit. Its shell action is stubbed. Every manual output is independently checked for DELETE journal mode, integrity, foreign keys and the expected synthetic row count; source and safety hashes must stay unchanged. Reports are written as `.local/benchmarks/backups-*.json`.

With production code at `7c9e793`, the same M4 Max/Electron44.3 host produced this [raw baseline](benchmarks/backups-main-baseline.json):

| File size  | Operation     | Median wall time | Worst Main gap |
| ---------- | ------------- | ---------------: | -------------: |
| 0.64 MiB   | Manual backup |          12.0 ms |        15.1 ms |
| 0.64 MiB   | Safety reveal |           5.3 ms |         6.2 ms |
| 75.41 MiB  | Manual backup |         197.7 ms |       108.4 ms |
| 75.41 MiB  | Safety reveal |         142.9 ms |        77.4 ms |
| 299.74 MiB | Manual backup |         773.6 ms |       362.8 ms |
| 299.74 MiB | Safety reveal |         593.2 ms |       325.5 ms |

Initial idle maximum was 12.0 ms. Gaps include start/end tails, so operations shorter than the 10 ms interval can report smaller gaps. Both large-file paths exceed the exploratory 100 ms budget. This was the baseline for task #20; the changes below address these live-path stalls.

## After live snapshot isolation

Task #20 reuses the helper for typed `verify` and `finalize` operations. Manual and automatic publication keep the online copy on its owning connection, await unchanged verification/fsync in the helper, then reauthorize/audit and rename in Main. Existing verify targets are never deleted by the helper transport. A failed helper is not treated as a corrupt daily snapshot and cannot trigger replacement or pruning.

The entire daily check/create/prune operation now belongs to `busy`/`whenIdle`; duplicate ticks, manual backups and policy changes cannot overlap verification. Stopping the timer does not abandon a running job. Safety reveal also belongs to restore busy/idle tracking, rechecks the exact session after verification, and is awaited on shutdown.

The unchanged benchmark on the same host produced these [measurements](benchmarks/backups-utility-process.json):

| File size  | Operation     | Median wall time | Worst Main gap |
| ---------- | ------------- | ---------------: | -------------: |
| 0.64 MiB   | Manual backup |         125.8 ms |        15.1 ms |
| 0.64 MiB   | Safety reveal |         116.6 ms |        12.1 ms |
| 75.41 MiB  | Manual backup |         315.8 ms |        28.1 ms |
| 75.41 MiB  | Safety reveal |         257.2 ms |        12.7 ms |
| 299.73 MiB | Manual backup |         877.0 ms |        31.8 ms |
| 299.73 MiB | Safety reveal |         714.6 ms |        13.4 ms |

Initial idle maximum was 12.2 ms. Responsiveness improved, not throughput: process startup adds latency. Safety hashing remains streaming in Main; RSS is not a total-memory or leak measurement. Actual daily timing is still separate work even though its verification implementation now uses the helper.

Tests hold finalization/verification to check busy/idle, stop/drain, post-await logout denial and no publication after revocation. They also cover helper failure without replacement/pruning or deletion of existing targets. Real Electron kills a finalizer, verifies no publication or pending-file leak, then creates successfully. The updated helper passes the unsigned macOS ASAR smoke described above; restore preparation and existing installation/recovery tests also pass.

## Real commit and normal recovery baseline

Run `yarn bench:restore --commit`. This mode **does commit restores**, but only against the script's newly created temporary school. It cannot be combined with `--backups`; unknown flags are rejected. It uses the same synthetic size matrix and three cycles per size. Both the current database and candidate contain the large dataset; the current school receives a distinct marker through its normal update API after preview.

The real commit IPC performs reauthentication, drain, candidate audit/finalization, safety creation, connection close and intent publication. Native confirmation is stubbed to accept. Quit is briefly held so the completed IPC's Main heartbeat can be captured, then restored for real shutdown. Relaunch is suppressed and a new process is launched by the supervisor. The commit service and startup recovery code run unchanged; the application generates the recovery journal.

Before shutdown, the script checks the actual `prepared` journal ID/school and all three recorded hashes, candidate data and latest safety marker. After normal startup it requires a `complete` journal, usable restored credentials, the installed candidate's name/row count/integrity/foreign keys, the original marker and exact original hash in `previous.db`, unchanged safety hash, and an unchanged selected source. Completed fixture cycles are removed by test-only teardown; that cleanup is not an operator recovery procedure.

With production code at `e2575c8`, the same M4 Max/Electron44.3 host produced this [raw baseline](benchmarks/commit-main-baseline.json):

| File size  | Median commit wall time | Worst commit Main gap | Median launch-to-login-screen |
| ---------- | ----------------------: | --------------------: | ----------------------------: |
| 0.64 MiB   |                335.5 ms |              147.0 ms |                      736.5 ms |
| 75.41 MiB  |              1,136.2 ms |              153.7 ms |                    1,148.6 ms |
| 299.77 MiB |              3,701.5 ms |              660.1 ms |                    2,483.0 ms |

Initial idle maximum was 11.2 ms. All nine commits and healthy recovery cycles passed the data checks. The commit path still exceeds the exploratory 100 ms Main budget, even for the small fixture. Task #21 tracks phase-level diagnosis and safe isolation; these measurements do not attribute the gaps to an individual verification, close or fsync call.

Startup timing is external wall time from replacement launch until the login heading is visible, **before submitting credentials**. It includes process launch, recovery, database open and renderer initialization. It is neither a recovery-only duration nor a Main heartbeat measurement. Startup Main gaps, abnormal/crash recovery, large outstanding WAL, pre-migration work, cold/slow storage and installed Windows remain unmeasured by this run.

## Shared validation call map

| Caller                                    | Execution and ordering today                                                                                                        | Measurement status                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `stageRestore`                            | Utility process; pre/post-upgrade finalization                                                                                      | Measured above; isolated                        |
| `BackupService.manual` → `createSnapshot` | Main online copy yields; helper finalize/verify/fsync completes before Main authorization/audit and rename                          | Actual IPC measured above                       |
| `BackupService.daily`                     | Main metadata scan; helper verifies today's files or finalizes creation; whole operation tracked as busy                            | Reviewed, not timed here                        |
| `RestoreService.safety`                   | Main streaming digest, helper verification, fresh ticket check and shell reveal; whole operation tracked as busy                    | Actual IPC measured above with terminal fixture |
| `RestoreService.commit`                   | Drained Main: candidate verification, candidate audit/finalization, safety snapshot/finalization, close, then intent recording      | Actual IPC aggregate measured above             |
| `recordRestoreIntent`                     | Closed primary: candidate and safety verification before durable journal publication                                                | Included in commit, not separately timed        |
| `recoverOfflineRestore`                   | Before opening SQLite/window: verify target+safety, then installed primary on the healthy path; hashes/layout guards surround moves | Healthy startup aggregate wall time only        |
| `backupBeforeMigration`                   | Before opening the normal connection/window: same snapshot finalization; also used by Node CLI                                      | Reviewed, not timed here                        |

A normal commit therefore includes five verification calls across its candidate, safety and intent phases; healthy startup recovery includes three more. These are call counts, **not** estimates derived by multiplying the measurements above. Corruption and interrupted layouts follow different paths.

Moving shared checks off Main must retain all validation and filesystem ordering. In particular, newly asynchronous daily verification must belong to backup busy/idle/drain tracking, and safety authorization must be checked again after any new await. Existing files being verified must never be deleted on helper failure. Node CLI and pre-window recovery have different responsiveness requirements from active UI requests.

## Remaining acceptance work

Task #19 has now measured real commit and healthy supervised recovery cycles as described above. It remains open for actual daily checks, startup phase/Main-gap measurements, abnormal recovery, large outstanding WAL, pre-migration work and broader/cold datasets. Task #20 addressed the two earlier live-path stalls; #21 now tracks confirmed commit stalls. Commit and offline recovery execution are unchanged by this benchmark. Neither timing a shared primitive nor the synthetic safety fixture establishes real commit/recovery acceptance.

## Limits

This is an audit-heavy, warm-cache workload on one fast macOS machine. Timer gaps include scheduling delay; they do not identify the cost of each internal validation step. Wall time includes IPC and the stubbed picker. RSS is sampled after each run, not peak memory and not evidence of a leak. Cold/slow disks, broader school datasets, commit/recovery, crash durability and installed Windows remain separate acceptance work.
