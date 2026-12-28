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
Unknown item IDs survive ordinary tag edits and SSRF round trips.
## Equipment

Tools → Equipment manages inventory, configurations and reviewed assignment.
The optional equipment fields extend version 1. Minimal id/name records remain
valid. Older builds with strict id/name-only readers cannot import the extended
records. Upgrade peers before exchanging an edited book.

- Status defaults to owned. Rented, borrowed, retired, sold and archived items
  retain their IDs and history. Archive is reversible. Configurations keep
  their original references until explicitly edited.
- Purchase price and service costs use one currency per item. Cost per dive
  includes both, with missing amounts treated as zero. Plans and invalid dives
  are excluded. Dates use YYYY-MM-DD in UTC. The dive interval counts dives
  strictly after the most recent service day. The independent next-service
  date must be updated manually. Either threshold shows a due indicator in
  inventory. There are no scheduled notifications or scheduled backups.
- Choose Photos or Files for equipment images. The editor decodes each new
  photo with a 2560-pixel target on each axis and saves a JPEG copy at 88%
  quality. Receipts from Files keep their original PDF or image format.
  Rebuild native clients to install the image picker and encoder. Picks over
  32 MiB are refused before anything is read. Removing a photo or receipt
  from an item deletes its payload on save.
- Inventory edits never rewrite logbook.ssrf or existing payloads. New
  payloads are copied in first, then the manifest (old and new paths), then
  equipment.json, configurations.json and the final manifest, each replaced
  through a `<name>.next` file; payloads nothing refers to are deleted last.
  Every step leaves a valid book, and startup finishes or discards a cut
  `.next`. Saves refuse a draft made against older metadata. Inventory edits
  are outside dive undo.
- Add equipment in the dive editor, copy the previous dive’s gear, or apply a
  configuration. Defaults fill only empty fields on item or template selection,
  and only when the added items agree; competing values (two suits, say) are
  reported and left for the diver to enter.
- `gear:<uuid>` references compare case-insensitively. New references are
  written in lower case; existing spellings are kept, and a duplicate of one
  item collapses to its first occurrence when the dive's gear is edited.
  Weight and cylinder descriptions require manual completion. Existing gas,
  pressure and computer records stay untouched.
- For historical assignments search descriptions, select dives individually
  and check computer IDs on review. Descriptions never establish identity.
  Bulk additions use one undo entry per dive. If a dive in the batch fails,
  the dives already changed are undone, so the batch applies fully or not at
  all, and success is reported only after the file is written. A review made
  before another logbook was opened, or before a reviewed dive's time or gear
  changed, is refused.


## Migration and recovery

First launch copies the legacy Documents/logbook.ssrf into a staged directory
with a new UUID and empty sidecars. The original remains in place. Opening a
standalone logbook starts a fresh identity. The previous directory is deleted
once the new one is in place, as the app says before it opens one: nothing in
the app could open it again. Versions up to 1.23.1 kept each under
Documents/replaced-<uuid>, and the next start removes those. A Git fast-forward
retains only the latest replaced set under logbook-retired.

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

## Packing lists

In Tools → Packing lists, create a template and paste one item per line. Common
bullets, checkbox marks and numbered prefixes are removed. A section applies
to the next batch. Use Paste from clipboard for a whole list, or type lines and tap Add to list.
Choose Start a trip on a template, or open New trip. Select templates,
configurations or gear in the picker. Review the merged count and tap Add to list. For example, add Base and Neoprene and leave Dry Suit unselected.
Remove any unwanted rows in the preview. Save includes pending pasted text.

Trips store snapshots. Checking, editing or resetting one never changes its
sources. Duplicate starts an unchecked copy. Reset and deletion ask first.
Hide packed only changes the current view. The More actions menu contains
Edit, Duplicate, Reset and Delete.

Version 1 configurations.json accepts an optional packing array, omitted when
empty. Each entry has a UUID id, name, template boolean and ordered lines.
Lines have label, section, packed and optionally a gear UUID. The saved label
survives inventory changes and missing IDs. Templates always store packed as
false. Identical gear IDs merge, distinct IDs survive shared names, and a
single matching gear ID links an existing text row in place, keeping its
check state and section. Resolve ambiguous links or colliding names before saving.
Clipboard and typed additions share the same pending batch. Picking a template
leaves that batch editable. Back navigation asks before discarding changes. ZIP and Git carry
the same metadata. Older clients with strict schemas cannot read books with
this extension. Standalone SSRF files do not carry packing data.
