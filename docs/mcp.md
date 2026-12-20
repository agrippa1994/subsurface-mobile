<!-- AI-generated (Claude) -->
# Editing a logbook with MCP

In Settings, turn on **Run MCP server** and copy the displayed URL to your
MCP client. The server has no password. Anyone who can reach it can read
the logbook, including equipment, notes and purchase details. Use a trusted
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
| `assign_equipment` | `{"diveIds":[42,43],"equipmentIds":["<equipment UUID>"],"mode":"add"}` |
| `assign_equipment` | `{"diveIds":[42],"configurationId":"<configuration UUID>"}` |
| `edit_dive` | `{"id":42,"notes":"Shore entry","rating":4,"tags":["reef","night"]}` |

Equipment updates preserve omitted fields, attachments and service history.
Use the app to manage attachments and service records. Assignments copy item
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
