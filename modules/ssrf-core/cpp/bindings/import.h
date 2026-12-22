// AI-generated (Claude)
// Reading dives out of other files and merging them into the logbook.
#pragma once

#include "marshal.h"

struct divelog;

namespace ssrf {

// Merges `log`, consuming it, and reports what that did. `flags` are the core's
// import_flags; a file import passes merge_all_trips, as the legacy mobile app does.
json merge_import_log(struct divelog &log, int imported, int failed, int flags);
json import_suunto(const json &args);
json import_file(const json &args);

} // namespace ssrf
