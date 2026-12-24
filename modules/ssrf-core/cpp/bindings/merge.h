// AI-generated (Claude)
// Merging neighbouring dives, and reordering the computers of one.
#pragma once

#include "edit-step.h"
#include "marshal.h"

namespace ssrf {

json list_merge_pairs();
json preview_merge(const json &args);
json merge_dives(const json &args, edit_step &step);
json make_first_dive_computer(const json &args, edit_step &step);

} // namespace ssrf
