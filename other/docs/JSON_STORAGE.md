# Private JSON storage and recovery

The compatibility server keeps user settings, team tasks, imported card monitoring,
service monitoring configuration/state, force-cancel API configuration/submission metadata and ATDL reference snapshots in private JSON
files. This change strengthens those stores without changing their schemas, API
permissions or business rules. No existing SQL tables, account storage, native
preferences, readiness or schedule persistence are migrated or removed. The native
app's optional Portal SQL connection continues to work as configured; its existing
in-memory fallback is not made durable by these changes. Do not remove a configured
Portal connection expecting JSON to replace those stores.

## Location and permissions

Set `PORTAL_DATA_DIR` to an **absolute**, persistent directory, such as
`C:\ProgramData\DmaPortal\data`. With no new setting, the existing `data` directory
under the Node service's working directory remains in use. Existing
`USER_SETTINGS_FILE`, `TEAM_TASKS_FILE`, `MONITORING_STATE_FILE`,
`SERVICE_MONITOR_STATE_FILE`, `FORCE_CANCEL_STATE_FILE` and `ATDL_REFERENCE_CACHE_FILE` overrides take precedence.
When moving an existing installation, stop the service and copy the existing files
and their backup directories to the new location before changing configuration.
Do not change the directory and start with empty files.

Storage and existing real ancestors are checked against `public`, `wwwroot` and
`dist`, including symlink aliases. New directories use mode 0700 and files 0600 on
Unix. **Windows requires NTFS ACLs**: grant the service identity and designated
administrators access, remove ordinary-user access, and apply the same ACLs to
backups and off-host copies. Numeric Unix modes do not set Windows ACLs. Do not
mount or serve this directory in IIS/static middleware, Git or a download route.
Keep bearer tokens, passwords and connection strings in protected environment or
deployment configuration; service JSON contains only token environment-variable names.

## Save and backup behavior

- Writes are queued per absolute filename within one Node process. Existing store
  transactions still update memory only after a successful save. Store parsers
  also validate mutation snapshots before writing.
- Valid JSON is size-limited to 64 MB, written to an exclusive temporary file,
  flushed and atomically renamed. Failed operations clean up their temporary file.
- Before replacing an existing file, its exact previous valid bytes are flushed
  into `<file>.backups`. Failure to create a required backup prevents replacement.
  Malformed existing files cannot be overwritten by routine saves.
- Keep up to **10 distinct recent snapshots** and **14 daily snapshots** per file.
  Daily means the first previous snapshot observed on a UTC date when a save or
  backup occurs; there is no timer writing unchanged files. These are 14 observed
  dates, not an expiry after 14 calendar days. Identical recent content is deduplicated.
  Retention cleanup happens after a successful write; failed cleanup retains extra
  files and logs a content-free warning.
- Names include SHA-256 checksums. Restore verifies the exact bytes; this detects
  accidental corruption, not malicious changes by an administrator with file access.
- Missing/empty primary files with backups fail closed instead of resetting.
  Malformed/schema-invalid files also fail closed. The existing legacy empty-file
  repair remains only when no rotating backups exist and preserves original bytes.
  No automatic rollback to an old configuration occurs.

The rolling backups contain **previous committed versions**. For a current snapshot,
run the backup command below, for example from Windows Task Scheduler once a day.
Copy the whole private directory to an access-controlled off-host backup destination
afterward. On-disk backups alone cannot survive disk loss, ransomware or host deletion.
No system scheduler or production deployment has been changed by this commit.

## Operator commands

Build once from the repository root:

```sh
npm run build --prefix backend/server
node other/scripts/json-storage.cjs backup "C:\ProgramData\DmaPortal\data\service-monitor.json"
node other/scripts/json-storage.cjs list "C:\ProgramData\DmaPortal\data\service-monitor.json"
```

Repeat backup for each state file; list prints filenames only, never contents.
Use your real absolute path on Linux. The script returns a nonzero exit code on failure.

To restore: stop the compatibility service and any other process using the file;
select a filename from `list`; then run:

```sh
node other/scripts/json-storage.cjs restore "C:\ProgramData\DmaPortal\data\service-monitor.json" "BACKUP_NAME_FROM_LIST" --service-stopped
```

The flag is an operator assertion, not automatic process detection. Restore accepts
only a named backup from that file's backup directory, verifies its checksum and JSON,
preserves the primary as `.before-restore-<id>.bak`, then replaces it atomically.
Restart so the feature's schema parser can validate it. Review categories, endpoints,
schedules, acknowledgements and tasks after restoring: an older snapshot can restore
older values. Protect and retain pre-restore/corrupt forensic copies separately;
automatic retention deliberately never deletes them. Do a restore drill on a test
copy before relying on backups.

## Operational boundary

Use a single compatibility-server process and local persistent filesystem. Queues
do not coordinate multiple app instances, arbitrary external edits or independent
stores mutating the same file. Atomic rename/fsync protects against partial writes;
it is not a guarantee against every filesystem/hardware power failure. Avoid shared
network filesystems. A future multi-instance deployment needs a transactional shared
store. Existing authentication, screen permissions, revision checks and actor stamps
remain authoritative; backup versions are not a universal user-action audit trail.
