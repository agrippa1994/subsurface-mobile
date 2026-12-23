# Editing several dives

In Dives, choose Select or long-press a dive. Search narrows the visible list.
Select all results replaces the selection with the current matches. Changing
the search alone keeps selected dives, including those outside the filter.
Edit shows the total scope. Trip actions remain available separately.

Blank fields keep each original value. Clear removes a value and Keep original cancels
that instruction. Buddy, divemaster and suit suggestions use the whole logbook. Site choices refer to existing sites. Add and remove accept
comma-separated ordinary tags. Matching ignores case. Removal suggestions
come from the selection. Equipment cycles through add, remove and keep.
A configuration applies that choice to its items. Unknown gear references stay
on the dive. Assignments never replace cylinders, weights or computer profiles.

The time correction adds signed whole minutes to each logged start and the
primary computer start, following the single editor's date convention
(1970 through 2029). Relative picture offsets are preserved. Renumbering starts
at a positive integer in chronological order, breaking ties by dive ID.
Numbers used outside the selection block the operation.

Preview lists changed dives only, including each old and new value. Back returns
to the form. Cancel discards the draft. Apply checks the log session, revision,
and native summaries before committing one native history entry. Equipment
choices capture the inventory revision on the first tap. If the inventory
changes, choose the items again. Other edits are independent of inventory.
The review keeps the original labels and distinguishes duplicate names by ID.
A stale selection must be made again. A failed disk write leaves the change
in memory for a save retry or Undo. Do not apply a time correction twice.

The change goes through the core's updateDives, with `before` and `exclusive`
(see modules/ssrf-core/cpp/API.md). For a device smoke test, filter a log with mixed sites and gear, select all, change the
filter and check the hidden count. Preview and cancel, then apply, undo, redo
and reopen the log. Check list ordering, site membership, trip membership,
gear usage and photo links. Repeat in German, dark mode and with a screen reader.
