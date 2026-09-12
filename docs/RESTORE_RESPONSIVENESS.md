# Restore preparation responsiveness

## Reproduce

Run `yarn bench:restore` from the repository root. This opt-in benchmark builds the real Electron app, uses an isolated temporary school, and invokes the actual `restore:open` IPC path. It does not call restore commit or access a real school database. The `--backups` variant below replaces only its stopped temporary fixture.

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

Initial idle maximum was 12.0 ms. Gaps include start/end tails, so operations shorter than the 10 ms interval can report smaller gaps. Both large-file paths exceed the exploratory 100 ms budget. This confirms remaining stalls, not a fix; task #20 tracks offloading them safely.

## Shared validation call map

| Caller                                    | Execution and ordering today                                                                                                        | Measurement status                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `stageRestore`                            | Utility process; pre/post-upgrade finalization                                                                                      | Measured above; isolated                        |
| `BackupService.manual` → `createSnapshot` | Main: online copy yields, then synchronous finalize/verify/fsync, fresh authorization/audit and rename                              | Actual IPC measured above                       |
| `BackupService.daily`                     | Main: synchronously scans today's candidate files; otherwise uses the same creation/finalization path                               | Reviewed, not timed here                        |
| `RestoreService.safety`                   | Main: streaming digest, ticket check, synchronous verification, shell reveal                                                        | Actual IPC measured above with terminal fixture |
| `RestoreService.commit`                   | Drained Main: candidate verification, candidate audit/finalization, safety snapshot/finalization, close, then intent recording      | Reviewed, not timed here                        |
| `recordRestoreIntent`                     | Closed primary: candidate and safety verification before durable journal publication                                                | Reviewed, not timed here                        |
| `recoverOfflineRestore`                   | Before opening SQLite/window: verify target+safety, then installed primary on the healthy path; hashes/layout guards surround moves | Reviewed, not timed here                        |
| `backupBeforeMigration`                   | Before opening the normal connection/window: same snapshot finalization; also used by Node CLI                                      | Reviewed, not timed here                        |

A normal commit therefore includes five verification calls across its candidate, safety and intent phases; healthy startup recovery includes three more. These are call counts, **not** estimates derived by multiplying the measurements above. Corruption and interrupted layouts follow different paths.

Moving shared checks off Main must retain all validation and filesystem ordering. In particular, newly asynchronous daily verification must belong to backup busy/idle/drain tracking, and safety authorization must be checked again after any new await. Existing files being verified must never be deleted on helper failure. Node CLI and pre-window recovery have different responsiveness requirements from active UI requests.

## Remaining acceptance work

Task #19 remains open for actual daily/commit/recovery/startup measurements and broader datasets/storage. Task #20 addresses the two confirmed live-path stalls. Neither timing a shared primitive nor the synthetic safety fixture establishes real commit/recovery acceptance.

## Limits

This is an audit-heavy, warm-cache workload on one fast macOS machine. Timer gaps include scheduling delay; they do not identify the cost of each internal validation step. Wall time includes IPC and the stubbed picker. RSS is sampled after each run, not peak memory and not evidence of a leak. Cold/slow disks, broader school datasets, commit/recovery, crash durability and installed Windows remain separate acceptance work.
