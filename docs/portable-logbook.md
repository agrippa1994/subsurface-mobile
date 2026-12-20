# Portable logbooks, version 1

Use **Export complete backup (ZIP)** in Settings to share the working logbook.
Choose **Open logbook or restore ZIP** and confirm to replace it. Import also
recognizes backups written by the app. A backup replaces the entire set.
Export a copy before opening another book. The standalone share action writes
desktop SSRF. Existing dive imports merge into the active book and leave its
identity, equipment and configurations in place.

## Directory contents

Documents/logbook, the root of a backup and the configured directory in Git
share this layout. A minimal manifest.json looks like this.

```json
{
  "format": "subsurface-mobile",
  "version": 1,
  "id": "12345678-1234-4123-a123-123456789abc",
  "files": {
    "dives": "logbook.ssrf",
    "equipment": "equipment.json",
    "configurations": "configurations.json"
  },
  "attachments": []
}
```

- **logbook.ssrf** is the authoritative desktop-compatible dive log. The native
  core parses it before installation. Snapshot and restore preserve its bytes.
- **equipment.json** contains version 1 and an items array. Each item has a
  stable lowercase UUID in id and a string name.
- **configurations.json** contains version 1 and a configurations array.
  Each entry has id, name and itemIds, an array of distinct equipment UUIDs.
  Writers sort records by ID, itemIds and attachment paths lexically, and
  write UTF-8 JSON with two-space indentation and a final newline.
- **attachments/** is optional. List each file in the manifest under receipts,
  equipment or certificates, e.g. attachments/receipts/2026-01.pdf. Use ASCII
  letters, digits, hyphens and underscores with optional dot-separated suffixes.
  Only declared files are included. App settings, authentication stores,
  signing keys, photo libraries and recovery directories are outside the set.
  SSRF may contain photo references. Backups are unencrypted.

A dive records each item as a gear:<uuid> tag. Applying a configuration copies
its item IDs into the tag list. Later template edits leave earlier dives alone.
Unknown item IDs survive ordinary tag edits and SSRF round trips. No equipment
editor, attachment collector or scheduled backups are included.

## Migration and recovery

First launch copies the legacy Documents/logbook.ssrf into a staged directory
with a new UUID and empty sidecars. The original remains in place. Opening a
standalone logbook starts a fresh identity. The previous directory is retained
under Documents/replaced-<uuid> for manual recovery. A Git fast-forward retains
only the latest replaced set under logbook-retired.

Export, restore and Git share a queue. Editors flush pending changes before
replacement. The native replacement lock covers installation and cache refresh.
A pending logbook-previous directory marks an incomplete swap. On restart it
wins over the candidate. A Git branch update failure restores the old files
and reloads the native log. Filesystem renames and Git refs cannot form one
atomic transaction. A crash after ref advancement may require inspecting the
local branch and recovery directory before syncing again.

## Git and limits

Git creates one tree update with separate blobs and preserves unrelated files
in the first parent. A configured legacy filename stays in use and appears in
the Git manifest's dives mapping. Local and ZIP names remain logbook.ssrf.
Legacy repositories without sidecars use the existing dive merge rules.
Their first outgoing commit adds metadata. An already-linked client can
adopt a descendant upgrade when its SSRF still matches the legacy commit
byte for byte and it has no local equipment, configurations or attachments. A legacy log has no identity to
compare, so verify the selected repository before connecting it. Independent
migrations generate distinct IDs. To share an identity restore the same ZIP
on each device. A conflicting identity, occupied metadata path or divergent
sidecars during a merge stops sync for manual reconciliation. Fast-forwards
can take complete matching sets. Rebuild both native clients for this change.

Version 1 writes single-disk STORE ZIPs with manifest.json first, no extra
fields, comments, encryption or data descriptors. Recompressed ZIPs are
unsupported. The reader checks local and central records, CRCs, file counts,
paths and schema versions. Limits are 256 files, 200 bytes per path, 64 KiB
for the manifest and 256 MiB of payload plus 150,000 bytes for ZIP overhead.
ZIP transfers process attachments and SSRF in 512 KiB chunks. Each JSON
sidecar is limited to 8 MiB during transfer. Allow disk space for the staged
copy and ZIP. Native SSRF parsing still needs memory for the dive log.
Git downloads also have a 256 MiB payload limit. Git and the in-memory
snapshot helpers still materialize the complete set. CRC detects accidental damage
and does not authenticate a backup.


### Git migration integration test

On macOS with Homebrew libgit2, run
`LIBGIT2_PREFIX=$(brew --prefix libgit2) bun run test tests/git-migration.test.ts`.
The test builds the Objective-C bridge against host libgit2 and uses disposable
bare repositories, the native SSRF host and filesystem-backed device directories.
It skips on other platforms or when libgit2 headers are unavailable. Local
transport bypasses SSH authentication. No user repositories or keys are used.
