# Restore preparation responsiveness

## Reproduce

Run `yarn bench:restore` from the repository root. This opt-in benchmark builds the real Electron app, uses an isolated temporary school, and invokes the actual `restore:open` IPC path. It does not call restore commit or replace an existing school database.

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

## Required follow-up

Move preparation off Main while retaining all schema, migration-prefix, integrity, foreign-key, school and administrator checks. Preserve preview ownership, source immutability, cleanup, cancellation, process-exit handling and shutdown/drain behavior. Repeat this benchmark after the change; do not improve responsiveness by removing validation.

`finalizeSnapshot`/`verifySnapshot` also have backup, restore-commit and safety-reveal callers. Measure/review those separately; fixing preparation alone is not proof that every large-file operation is responsive.

## Limits

This is an audit-heavy, warm-cache workload on one fast macOS machine. Timer gaps include scheduling delay; they do not identify the cost of each internal validation step. Wall time includes IPC and the stubbed picker. RSS is sampled after each run, not peak memory and not evidence of a leak. Cold/slow disks, broader school datasets, commit/recovery, crash durability and installed Windows remain separate acceptance work.
