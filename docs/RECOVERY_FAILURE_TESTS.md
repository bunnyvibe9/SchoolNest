# Recovery failure checks

These are synthetic failure drills, **not installed-platform or physical power-loss acceptance**. No real school profile is used. Production recovery algorithms are unchanged; fault hooks live only in the test subprocess.

## Reproduce

```sh
# Node ABI is rebuilt for tests and Electron ABI restored afterward.
yarn test tests/recovery-faults.test.ts

# Explicit macOS-only check: mounts its own bounded 64 MiB APFS disk image.
# Never fills the host disk. Requires hdiutil and at least 256 MiB free in the temp filesystem.
SCHOOL_STORAGE_FAULTS=1 yarn test tests/storage-full.test.ts
```

The image check is skipped by ordinary `yarn test`; it must be requested explicitly on macOS. Its mount point and image live in a newly created temporary directory. The test checks the mounted filesystem's capacity, bounds filler writes, detaches only its own mount and removes successful fixtures. Failed image fixtures are retained at the printed path; inspect/detach before deleting them. It never runs `sudo`, detaches arbitrary devices or changes a real profile.

## Process termination and injected errors

`tests/recovery-faults.test.ts` creates real schema/data, stages a candidate, captures a fresh safety snapshot, closes SQLite and records intent with the existing engine. A separate Node process runs the same offline engine.

| Boundary                                                     | Check                                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Original renamed to `previous.db`                            | Kill child; missing-primary layout; replay installs candidate and preserves original/safety hashes                             |
| Candidate renamed to `school.db`                             | Kill child; installed-but-prepared layout; replay completes without overwriting original                                       |
| Terminal journal published                                   | Kill child; terminal replay remains complete                                                                                   |
| Installed candidate renamed to `rejected.db` during rollback | Kill child; replay restores original and retains rejected candidate/damaged safety                                             |
| Previous database renamed back to primary                    | Kill child; replay completes aborted outcome                                                                                   |
| Intent journal temporary write/fsync                         | Inject `ENOSPC`; partial temporary is removed, primary/candidate/safety unchanged, no published intent; fresh attempt succeeds |
| Terminal journal temporary write/fsync                       | Inject `ENOSPC`; prepared journal and installed/original data remain; replay completes                                         |
| Unknown primary appears after interrupted original move      | Refuse replay and retain every known file plus the unknown bytes                                                               |

For kill checkpoints, the test wrapper sends a checkpoint after the actual rename, unwinds before another filesystem mutation and parks in the send callback. The supervisor requests termination of that PID, waits for exit, verifies the precise layout, then invokes replay. On macOS/Linux the exit signal must be `SIGKILL`. The only journal `finally` cleanup at the published-journal checkpoint targets a temporary name already moved by rename. This is not a hook inside the production engine and is not a power cut between disk-controller writes.

## Actually full bounded filesystem

`tests/storage-full.test.ts` creates and mounts a new 64 MiB read/write APFS image, prepares real primary/candidate/safety files, then writes only inside that image until the OS reports `ENOSPC`.

- Intent publication fails with real `ENOSPC`, without publishing a journal or changing any database hash.
- Snapshot creation refuses publication on the full filesystem; the source remains intact.
- After deleting only the filler, snapshot creation and offline restore succeed. Original and safety hashes remain exact and the installed snapshot passes integrity/FK/school checks.

For publication, the backup source is a separate host-side database; its primary and WAL hashes are checked across the failed destination attempt.

Two additional cases exercise the live primary on its own full image:

- **Transaction commit failure:** authenticate normally and call the real `SchoolService.update`. Both the school UPDATE and audit INSERT execute before commit returns `SQLITE_FULL`. The transaction ends, the entire previous school DTO/version and audit rows remain unchanged, and integrity/FK checks pass. Freeing only the filler allows the same versioned request to save exactly one audit event, checkpoint and survive reopen.
- **Checkpoint failure:** retain over4MiB of committed WAL using a test-only automatic-checkpoint override and synthetic audit payload. A real checkpoint returns `SQLITE_FULL` while the committed school/audit data remain readable. Closing while still full retains the WAL. After freeing the filler, reopen/checkpoint/reopen preserves the committed school name, audit count and exact payload, with integrity/FK checks passing.

These are Node SQLite/service tests, not desktop IPC/error-dialog acceptance. The checkpoint case is a small synthetic WAL, not the outstanding large-WAL responsiveness benchmark. This covers a small APFS filesystem at capacity, not SQLite write failure at every page, a full physical SSD, storage hardware failure, slow/removable/network storage, or Windows directory durability. Fsync fault cases above are injected errors, not physical I/O failures.

## Evidence and remaining gates

Local macOS arm64 verification: ten process/error cases plus three bounded-volume cases. With the volume opt-in,295 tests across38 files passed, plus11 Electron E2Es; no production algorithm changes were needed. The first image-test attempt used an invalid `hdiutil create -format` combination and stopped before creating/mounting an image; the retained diagnostic is `.local/diagnostics/storage-full-first-failure.log`. The command was corrected to the documented blank-image `-type UDIF`; no application fix or timeout increase was needed.

Still open: installed Windows/macOS acceptance, physical power interruption, startup Main-gap timing, large outstanding WAL, daily/pre-migration failures, broader school datasets and cold/slow disks. See [restore responsiveness](RESTORE_RESPONSIVENESS.md) and the [operator disaster-recovery runbook](DISASTER_RECOVERY.md). Green drills do not make the app the sole real-school system of record.
