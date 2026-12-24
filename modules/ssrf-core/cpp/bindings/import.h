// AI-generated (Claude)
// Reading dives out of other files and merging them into the logbook.
#pragma once

#include "edit-step.h"
#include "marshal.h"

namespace ssrf {

// Neither keeps track of the dives it changes: what an import merges with is up to the core.
json import_file(const json &args, edit_step &step);
// Merges the dives picked from a download.
json accept_download(const json &args, edit_step &step);

} // namespace ssrf
