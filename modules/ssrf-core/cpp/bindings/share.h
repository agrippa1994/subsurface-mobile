// AI-generated (Claude)
// One dive handed from diver to diver: written to a file of its own, and read out of it
// into another logbook.
#pragma once

#include "edit-step.h"
#include "marshal.h"

namespace ssrf {

json export_shared_dive(const json &args);
// Null for a file that is not a shared dive.
json read_shared_dive(const json &args);
json preview_shared_dive(const json &args);
json add_shared_dive(const json &args, edit_step &step);

} // namespace ssrf
