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

The real commit IPC performs reauthentication, drain, candidate audit/finalization, safety creation, connection close and intent publication. Native confirmation is stubbed to accept. Quit is briefly held so the completed IPC's Main heartbeat can be captured, then restored for real shutdown. Relaunch is suppressed and a new process is launched by the supervisor. The benchmark does not replace the commit/recovery algorithms; the application generates the recovery journal. Timing wrappers run only in the benchmark's owned process.

Before shutdown, the script checks the actual `prepared` journal ID/school and all three recorded hashes, candidate data and latest safety marker. After normal startup it requires a `complete` journal, usable restored credentials, the installed candidate's name/row count/integrity/foreign keys, the original marker and exact original hash in `previous.db`, unchanged safety hash, and an unchanged selected source. Completed fixture cycles are removed by test-only teardown; that cleanup is not an operator recovery procedure.

With production code at `e2575c8`, the same M4 Max/Electron44.3 host produced this [raw baseline](benchmarks/commit-main-baseline.json):

| File size  | Median commit wall time | Worst commit Main gap | Median launch-to-login-screen |
| ---------- | ----------------------: | --------------------: | ----------------------------: |
| 0.64 MiB   |                335.5 ms |              147.0 ms |                      736.5 ms |
| 75.41 MiB  |              1,136.2 ms |              153.7 ms |                    1,148.6 ms |
| 299.77 MiB |              3,701.5 ms |              660.1 ms |                    2,483.0 ms |

Initial idle maximum was 11.2 ms. All nine commits and healthy recovery cycles passed the data checks. The commit path still exceeds the exploratory 100 ms Main budget, even for the small fixture. Task #21 tracks phase-level diagnosis and safe isolation; these measurements do not attribute the gaps to an individual verification, close or fsync call.

Startup timing is external wall time from replacement launch until the login heading is visible, **before submitting credentials**. It includes process launch, recovery, database open and renderer initialization. It is neither a recovery-only duration nor a Main heartbeat measurement. Startup Main gaps, abnormal/crash recovery, large outstanding WAL, pre-migration work, cold/slow storage and installed Windows remain unmeasured by this run.

## Commit filesystem isolation (#21, partial)

A second [pre-change phase run](benchmarks/commit-phase-baseline.json) wrapped Main's exported verify/finalize/open functions, SQLite close and fsync calls. At ~300MiB, individual verification/finalization calls took roughly330–341ms; database open was about3ms and close under3ms in the sampled cycle. This justified moving scans, not weakening them. Export wrappers do not intercept internal lexical calls (notably safety finalization), and nested durations are inclusive—do not sum them as a complete phase breakdown.

Commit now reuses utility verification/finalization for candidate and safety files. Main rechecks the exact ticket after new candidate awaits and before publication/close. Candidate audit/open/close stay on Main. After the primary closes and sessions clear, an `intent` helper runs the **unchanged** journal algorithm, including both verifications, hashes, sidecar/layout checks and fsync ordering. It never moves the primary. Main waits for acknowledged child exit; any post-close failure retains the maintenance lock and every recovery file, including a journal that may already have been published.

The [post-change run](benchmarks/commit-files-utility.json) uses the same fixture strategy and nine real commit/startup cycles:

| File size | Median commit wall time | Worst Main gap | Median launch-to-login-screen |
| --------- | ----------------------: | -------------: | ----------------------------: |
| 0.64MiB   |                 791.1ms |        142.3ms |                       731.9ms |
| 75.43MiB  |               1,610.9ms |        144.6ms |                     1,157.2ms |
| 299.73MiB |               4,130.8ms |        141.7ms |                     2,494.2ms |

The large-file gap improved from660.1ms in the original baseline (709.5ms in the phase run) to141.7ms. Extra helper startup increases wall time, especially for tiny files; this is responsiveness work, not a throughput win. All nine data-preservation and normal recovery checks still passed. Controller tests additionally cover logout during candidate verify/finalize and helper failure after actual durable journal publication, retaining files/lock and completing recovery. Transport tests cover nonzero exit after a success reply without deleting the journal. Existing Electron fault/relaunch flows and the ASAR stage/finalizer smoke pass; the ASAR smoke is not an installed-app or abnormal-intent-kill test.

**At this checkpoint the100ms budget was still unmet.** Additional bounded hooks record interval gaps and synchronous time inside `crypto.scrypt` dispatch, without recording arguments/results. All nine remaining large gaps start at the initial heartbeat; scrypt dispatch itself took136.7–141.5ms in this Electron44.3 runtime despite its callback API. #24 tracks investigating and safely isolating password derivation across its callers. No password algorithm, parameters, hash format, backoff, session rules or login implementation changed here; this does **not** explain or fix the earlier five-second login timeout. Gap records are capped at100, phase records at1,000; end-tail delay remains included in the maximum but not the interval list. Helper execution is not timed by Main wrappers.

## Password derivation isolation (#24; measured #21 stall addressed)

The common `hashPassword`/`verifyPassword` derivation now uses a short-lived Node worker thread with fixed trusted code. This covers setup, user creation/reset, dummy hashes, login and restore reauthentication—not just the benchmark's entry point. Scrypt remains N32768/r8/p3, maxmem64MiB, a16-byte random salt and64-byte key, with the same stored format and Main constant-time comparison. Old hashes need no migration.

One derivation runs at a time; at most16 requests are admitted. A30-second deadline includes queue time. Timeout requests termination, but work/queue slots settle only after thread exit; invalid/duplicate replies, crashes and nonzero exit after a result fail closed with bounded codes. Secrets go only through the private in-memory port, never source interpolation, argv, environment additions, files or technical logs. Worker output is discarded. Threads provide CPU isolation, not a security sandbox or guaranteed JavaScript-string erasure. Eager dummy-hash failure is observed and can be regenerated rather than becoming an unhandled rejection or permanent failure.

Shutdown now rejects new IPC, drains full service continuations (including post-KDF authorization/transactions), waits for background password work, then closes SQLite. Quit resumption is scheduled with `setImmediate` after the quit event. The initial implementation hung during E2E shutdown; evidence was retained in `.local/diagnostics/password-shutdown-first-failure`, and the re-quit scheduling was corrected without retries or timeout increases. This was a new shutdown regression, **not** the historical login timeout.

The same nine real commit/healthy recovery cycles now produce [these results](benchmarks/commit-password-worker.json):

| File size | Median commit wall time | Worst Main gap | Median launch-to-login-screen |
| --------- | ----------------------: | -------------: | ----------------------------: |
| 0.64MiB   |                 805.3ms |         12.6ms |                       589.2ms |
| 75.41MiB  |               1,582.6ms |         25.9ms |                       999.2ms |
| 299.74MiB |               4,035.1ms |         29.1ms |                     2,316.9ms |

All nine cycles preserve the required hashes/data and complete normal recovery. The measured warm-cache commit gap is now below100ms at every size: large-file660.1ms →141.7ms →29.1ms across the three implementation stages. Main's scrypt-dispatch hook records no calls; derivation runs in the thread instead. This does not demonstrate a throughput improvement, cold/slow storage performance or crash durability.

272 tests and9 Electron E2Es pass. New checks cover bounded queues/deadlines, exit-before-completion, malformed/duplicate results, crashes/constructor errors, dummy-hash recovery, old-hash and Unicode compatibility, and IPC shutdown ordering. An actual Electron test kills a KDF thread, observes failure, makes an explicit fresh request, then holds password work while quitting and verifies thread exit before primary close. A host-generated legacy scrypt hash also verifies in Electron. Bundled-ASAR password functions and restore helpers pass smoke checks in an isolated development host, not an installed packaged profile. All three benchmark modes and no-migration-drift checks pass.

#24 and the measured #21 stall are addressed. #8/#16 still require failing login evidence; #19 retains startup phase/Main-gap, daily, abnormal recovery, large-WAL, pre-migration, cold/slow/broader-data work. Installed Windows/macOS and signing remain release gates. An [operator-only offline recovery tool and small cold-start/corrupt-profile drill](DISASTER_RECOVERY.md) now cover preparation without a readable primary; broader dataset, installed activation and physical interruption acceptance still remain. [Process-kill, journal-error and bounded full-filesystem drills](RECOVERY_FAILURE_TESTS.md) now add failure evidence; they do not measure startup Main gaps or close large-WAL/physical power-loss gates.

## Shared validation call map

| Caller                                    | Execution and ordering today                                                                                                        | Measurement status                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `stageRestore`                            | Utility process; pre/post-upgrade finalization                                                                                      | Measured above; isolated                        |
| `BackupService.manual` → `createSnapshot` | Main online copy yields; helper finalize/verify/fsync completes before Main authorization/audit and rename                          | Actual IPC measured above                       |
| `BackupService.daily`                     | Main metadata scan; helper verifies today's files or finalizes creation; whole operation tracked as busy                            | Reviewed, not timed here                        |
| `RestoreService.safety`                   | Main streaming digest, helper verification, fresh ticket check and shell reveal; whole operation tracked as busy                    | Actual IPC measured above with terminal fixture |
| `RestoreService.commit`                   | Drained Main: candidate audit and online safety copy; utility verification/finalization; Main close, then utility intent            | Actual IPC aggregate measured above             |
| `recordRestoreIntent`                     | Utility after Main closes primary: candidate/safety verification and durable journal publication; CLI default stays local           | Scans profiled before isolation; same algorithm |
| `recoverOfflineRestore`                   | Before opening SQLite/window: verify target+safety, then installed primary on the healthy path; hashes/layout guards surround moves | Healthy startup aggregate wall time only        |
| `backupBeforeMigration`                   | Before opening the normal connection/window: same snapshot finalization; also used by Node CLI                                      | Reviewed, not timed here                        |

A normal commit therefore includes five verification calls across its candidate, safety and intent phases; healthy startup recovery includes three more. These are call counts, **not** estimates derived by multiplying the measurements above. Corruption and interrupted layouts follow different paths.

Moving shared checks off Main must retain all validation and filesystem ordering. In particular, newly asynchronous daily verification must belong to backup busy/idle/drain tracking, and safety authorization must be checked again after any new await. Existing files being verified must never be deleted on helper failure. Node CLI and pre-window recovery have different responsiveness requirements from active UI requests.

## Remaining acceptance work

Task #19 has now measured real commit and healthy supervised recovery cycles as described above. It remains open for actual daily checks, startup phase/Main-gap measurements, abnormal recovery, large outstanding WAL, pre-migration work and broader/cold datasets. Task #20 addressed the two earlier live-path stalls; #21/#24 now address the measured commit stalls. Commit filesystem execution is now isolated as above; offline startup recovery stays local. #21's measured stall is now addressed by #24 as above; broader acceptance is still outstanding. Neither timing a shared primitive nor the synthetic safety fixture establishes real commit/recovery acceptance.

## Limits

This is an audit-heavy, warm-cache workload on one fast macOS machine. Timer gaps include scheduling delay; bounded phase wrappers add limited attribution, not complete CPU or child-process profiling. Wall time includes IPC and the stubbed picker. RSS is sampled after each run, not peak memory and not evidence of a leak. Cold/slow disks, broader school datasets, abnormal commit/recovery, crash durability and installed Windows/macOS remain separate acceptance work.
