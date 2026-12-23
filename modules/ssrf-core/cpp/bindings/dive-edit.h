// AI-generated (Claude)
// Adding a dive by hand, and changing or previewing a change to one.
#pragma once

#include "marshal.h"

namespace ssrf {

json update_dive(const json &args);
json update_dives(const json &args);
json add_dive(const json &args);
json preview_new_dive(const json &args);
json preview_dive(const json &args);

// For a dive that is not in the log yet (share.cpp). `siteUuid` is left to the caller.
void apply_dive_patch(struct dive &d, const json &patch);
const json &require_patch(const json &args);

} // namespace ssrf
