<!-- AI-generated (Claude) -->
# Editing a logbook with MCP

In Settings, turn on **Run MCP server** and copy the displayed URL to your
MCP client. The server has no password. Anyone who can reach it can read
the logbook, including notes, equipment photos and receipts. Use a trusted
network. **Allow edits this session** gives all connected clients write
access. Stopping or restarting the listener clears that permission. The
server starts off when you launch the app.

Run `list_dives` and `list_equipment` first. Dive IDs can change when a book
is reloaded. Equipment and configuration IDs are stable UUIDs. The following
examples show tool arguments. Substitute IDs from your own logbook.

| Tool | Example arguments |
| --- | --- |
| `list_equipment` | `{}` |
| `create_equipment` | `{"name":"Travel wing","category":"BCD","status":"owned","price":"320.00","currency":"EUR"}` |
| `update_equipment` | `{"id":"<equipment UUID>","due":"2027-05-01","interval":"100"}` |
| `add_equipment_service` | `{"equipmentId":"<equipment UUID>","date":"2026-12-21","cost":"85.00","notes":"Replaced seals","nextService":"2027-12-21"}` |
| `update_equipment_service` | `{"equipmentId":"<equipment UUID>","serviceIndex":0,"expectedDate":"2026-12-21","serviceRevision":"<latest revision>","cost":"90.00"}` |
| `delete_equipment_service` | `{"equipmentId":"<equipment UUID>","serviceIndex":0,"expectedDate":"2026-12-21","serviceRevision":"<latest revision>"}` |
| `assign_equipment` | `{"diveIds":[42,43],"equipmentIds":["<equipment UUID>"],"mode":"add"}` |
| `assign_equipment` | `{"diveIds":[42],"configurationId":"<configuration UUID>"}` |
| `edit_dive` | `{"id":42,"notes":"Shore entry","rating":4,"tags":["reef","night"]}` |

Equipment updates preserve omitted fields, attachments and service history.
### Equipment attachments

Anyone with read access can download photos and receipts. Uploads and
deletions require **Allow edits this session**. Use the equipment UUID and
the exact path in its `files` array from `list_equipment`.

| Tool | Example arguments |
| --- | --- |
| `add_equipment_attachment` | `{"equipmentId":"<UUID>","kind":"photo","data":"<Base64>"}` |
| `get_equipment_attachment` | `{"equipmentId":"<UUID>","path":"attachments/equipment/<file>.jpg"}` |
| `delete_equipment_attachment` | `{"equipmentId":"<UUID>","path":"attachments/receipts/<file>.pdf"}` |

Use `photo` for JPEG or PNG and `receipt` for JPEG, PNG or PDF. The server
checks signatures and file endings, decodes images and preserves their bytes
when they fit within 2560 × 2560 pixels. Larger images are scaled to fit.
PDF checks cover the header, end marker and cross-reference offset only.
They do not verify page contents or guarantee that a PDF will render.
The server generates the filename and returns the saved path and size.
Deletion detaches the file from this item and removes the underlying file
when no item references it.

For uploads up to 32 MiB, split the raw bytes into chunks of at most
512 KiB. Encode each separately as standard padded Base64 without a data
URL prefix. Set `more: true` on all but the last call. Repeat the same
`equipmentId` and `kind`, passing the returned `uploadId` and using
`nextOffset` as `offset` in each subsequent call. Only the final chunk
commits the file. The server stages one upload at a time. Starting another
upload, stopping the server or revoking edits discards the pending upload.

Downloads return `data`, `size`, `offset` and `nextOffset`. Use `length`
to request fewer than 524288 bytes. Decode each chunk separately and
continue with `offset` set to `nextOffset` until it is null.

### Service history

Adding a record requires an equipment UUID and a date. The result includes
the updated item and the new record's zero-based `serviceIndex`. Costs are
nonnegative decimal strings in the item's currency. Dates use `YYYY-MM-DD`.
On add or update, `nextService` sets the item's reminder in the same save.
Omit it to keep the current reminder. An empty string clears the reminder,
cost or notes. Deleting a record leaves the reminder unchanged.

Before editing or deleting, read the item's `services` array with
`list_equipment`. Use the array position as `serviceIndex` and the current
record date as `expectedDate`. To correct the date, also supply `date`.
Include the item's latest `serviceRevision` with every update and deletion.
Each service mutation returns a fresh revision for the ordered history.
If the revision, position or date is stale, refresh the list and check the
intended record before retrying. Same-day records can change positions.

### Assignments

Assignments copy item
IDs. The default mode adds gear. Remove subtracts the listed IDs. Replace
sets the known gear list, including clearing it with an explicit empty array.
Ordinary tags and unresolved references survive. Review the dive IDs before
submitting. Bulk changes use one undo entry per dive. If one dive fails, the
earlier ones are undone and the error says no dives changed. If only the file
write fails, the error lists the changed dive IDs; retrying the same call saves
them. A request is bound to the logbook open when it arrived: one still queued
when another book is opened is refused, and opening another book turns Allow
edits off.

Use either an ID or a unique dive number to edit a dive. Use `newNumber` to
renumber. The tool schema gives units and bounds. Only supplied fields change.
The tags array replaces ordinary tags only. Profile dimensions and duration
are editable only on manual dives. Gas, weights, media and computer records
are outside this tool. Equipment inventory changes are outside dive undo.

## Packing lists

Use list_packing for the ordered templates, trips, line indices (zero based),
packed counts and revision. Use list_equipment for inventory and configuration
IDs. Every edit_packing call requires editing permission and the revision from
a fresh list_packing read. Refresh after every write. If the revision changed,
review the current rows before retrying.

- Use action template or trip with name and optional templates, configurations
  and gear arrays of IDs, multiline text and section. Only selected sources
  are copied. For example, pass {"action":"trip","name":"Adria","templates":["BASE_ID","NEOPRENE_ID"],"text":"Passport\nTickets","revision":"REV"} with actual IDs and revision.
- Use edit with id to rename or append the same sources. Use remove with id
  and index to remove a row. To replace a row, remove it and append its replacement.
- Use check with id, index and packed true or false. Use reset with id and
  confirm true to clear a trip. Use duplicate with id and name for a fresh copy.
