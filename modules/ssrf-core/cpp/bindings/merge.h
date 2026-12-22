// AI-generated (Claude)
// Merging neighbouring dives, and reordering the computers of one.
#pragma once

#include "marshal.h"

namespace ssrf {

json list_merge_pairs();
json preview_merge(const json &args);
json merge_dives(const json &args);
json make_first_dive_computer(const json &args);

} // namespace ssrf
