# Offline disaster recovery — operator procedure

Use this when the original database cannot open, or when reinstalling/moving to another machine. The normal authenticated restore screen still requires an initialized same-school database. This procedure **prepares a separate profile**, not an in-place repair, automatic installation, credential reset or school-data merge.

The operator tool and small synthetic cold-start/corrupt-profile drill have been verified on macOS arm64. Installed Windows/macOS, actual power loss, full/slow disks and broader school-data acceptance remain open. Do not make this deployment the sole record of real school data yet.

## Prepare before an incident

- Keep verified, finalized application backups on another disk. Same-disk backups do not protect against disk loss. Preserve multiple dates; do not overwrite the last known good copy.
- Record the **school UUID** (not its human-readable school code), backup SHA-256, backup time, app/source revision and actual installed `userData` path in the deployment inventory. SHA-256 detects changes only when compared with a trusted earlier value; it is not a signature or proof of authenticity. If the UUID/inventory is missing, stop and ask the maintainer for validated identification—do not guess or edit the database.
- Keep access to a backup-era account with school-wide `backup.restore`. A password changed after that backup will not work. No password reset/bypass is provided by this tool.
- Prepare a trusted current checkout, Node22, Yarn4.9.4, dependencies and native build tools/cache on the operator machine. Do not depend on incident-time internet access. Normal desktop users do not need these tools; this is a technical-support workflow, not a packaged recovery wizard.
- Use a build containing the recovery-marker startup guard. Older installers may lack it; rebuild distribution artifacts from the current verified revision before rollout.

## 1. Stop and preserve

1. Close **every SchoolNest process (including older School Manager instances)**, including development instances/helpers, and verify they stopped. Do not run the recovery/native rebuild command beside a running app. If a process cannot stop normally, escalate before touching its files.
2. Locate the actual deployed userData directory from inventory/support. Typical locations are `~/Library/Application Support/School Manager/` on Mac and `%APPDATA%\School Manager\` on Windows, but verify the installed location rather than guessing.
3. Preserve the **entire stopped profile**: `school.db`, any `-wal`, `-shm`, `-journal`, `.restore`, restore journal, backups, logs and other files. Never delete sidecars or copy just a live primary. Preserve unreadable/corrupt files as evidence; they may contain newer recoverable data.
4. Work from a separate known-good finalized backup. The command refuses source sidecars and WAL-mode headers, even if a cleanly closed WAL database has no sidecar. Do not force journal-mode conversion on the original evidence. Missing sidecars from a copied live primary cannot be reconstructed by this command.

## 2. Prepare a NEW directory

Run from the trusted project checkout, using absolute paths:

```sh
yarn recovery:prepare --source "/offline-backups/known-good.db" --destination "/local-work/recovered-school-NEW" --school-id "<school-UUID>" --sha256 "<trusted-SHA256>"
```

Create the parent directory first, **not the destination**. Even an existing empty destination is refused. Choose a separate local directory outside the damaged profile. Destination storage must support hard links (for example APFS/NTFS); unsupported filesystems fail rather than falling back to an overwrite. Allow generous room for multiple copies, migration WAL and temporary files.

The command prompts for the backup account and password without echo. Neither belongs in command arguments, environment variables, shell history or files. `--credentials-stdin` accepts at most4096 bytes of JSON for supervised automation; feed it through an in-memory pipe, never an `echo` command containing a password or a credential file. Build subprocesses cannot consume this input.

The Yarn wrapper rebuilds the host Node native module, runs the CLI, and restores Electron dependencies after normal success/failure. A killed wrapper/power interruption may skip that cleanup; run `yarn native:electron` before reopening development afterward.

Preparation:

- Checks the expected digest and self-contained header; copies into a private new directory and checks the copy.
- Reuses exact schema/known migration-prefix validation before integrity/CHECK evaluation, privately migrates, and checks school identity and a usable administrator.
- Authenticates against the backup and checks school-wide restore permission. This is not protection against an OS account that can already read the unencrypted SQLite files/hashes; there is no cross-process offline guess lockout.
- Records `recovery.prepared` in the new database, closes/finalizes/verifies/fsyncs it, and rechecks the source.
- Publishes `school.db` exclusively and writes `disaster-recovery.json` with state `ready` and the prepared digest. Private working copies are removed after database publication; failures may leave them behind. Original source/profile bytes are not edited.

On any error or interruption, **do not activate the destination**, even if it contains `school.db`. Retain it for inspection and use a different fresh directory for another authorized attempt. The application refuses malformed/incomplete recovery markers before opening/creating SQLite. Never remove/edit that marker to force startup. A ready report is historical provenance, not a tamper-proof live checksum after normal app writes.

## 3. Verify, then activate manually

Only proceed after command exit0 **and** a `ready` report:

1. Before first launch, independently compare the destination `school.db` SHA-256 with `installedSha256` in its report. Verify the school UUID, backup date/source and app revision with inventory. Keep the report with the incident record. A failed filesystem sync requires inspection, not an assumption that a visible ready file proves durability.
2. With all apps still stopped, rename the entire existing userData directory to a unique preserved archive outside the active path. For a fresh installation, verify the active path is absent. Never merge folders or overwrite an existing target.
3. Move the prepared directory to the verified active userData path. Keep it on a tested local filesystem and ensure the intended OS account owns/can read and write it with restrictive permissions; do not use world-writable permissions. Verify the prepared digest again after any cross-device copy. The tool intentionally does not automate these destructive activation decisions.
4. Start the matching/current desktop build normally. It should show **login**, not school setup. Log in with the backup-era credentials and verify school identity, important students/enrollments, grades, invoices, payments and backup settings. Close/reopen once and verify again.
5. Keep the archive and original backup until recovery is signed off and independently backed up. If anything fails, stop the app and preserve both profiles. Do not merge databases or delete journals to retry. An unreadable original is evidence, not a usable rollback target.

## 4. Reconcile before reopening operations

Data newer than the chosen backup is not recovered automatically. Reconcile external receipts/payments and document numbering **before issuing new documents**; restoring an old sequence can reuse numbers already printed after that backup. Review users, grants, active accounts, passwords, academic context and backup policy—old backups can restore accounts/settings changed since then. Record data loss/reconstruction decisions and take a fresh verified off-device backup before normal operation.

## Evidence and boundaries

- Unit checks: successful preparation/source preservation, existing-target refusal, digest/UUID/credentials/permission/schema rejection, WAL/sidecar refusal, genuine older-schema migration and incomplete markers after simulated final report-write failure.
- Actual CLI/Electron drill: a finalized backup is prepared into a fresh profile, login succeeds without setup, a corrupt original plus sidecars/journal is archived byte-for-byte, then the prepared profile is activated and reopened. [Additional failure drills](RECOVERY_FAILURE_TESTS.md) cover actual process termination during journal recovery, injected write/fsync errors and a genuinely full, isolated64MiB APFS image. These are not physical power-loss or full-SSD acceptance. Another actual startup test refuses an incomplete marker without creating `school.db`. A later authorized restore's missing-primary journal replay still works with the offline provenance marker present; after replay a missing primary is refused rather than silently creating an empty school.
- Node22 wrapper and hidden-TTY prompts were separately exercised; synthetic passwords were absent from output.
- This is not a real installed-OS or physical power-loss test. Directory fsync remains unavailable through Node on Windows. Large/slow/full-disk and broader datasets remain separate gates; the script does not claim to repair corrupt backups or recover data that was never backed up.
