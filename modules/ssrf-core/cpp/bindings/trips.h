// AI-generated (Claude)
// Grouping dives into trips. Autogrouping is off in this app (see disable_autogroup
// in logbook-io.cpp): a trip is one a file or the user made.
#pragma once

#include "edit-step.h"
#include "marshal.h"

namespace ssrf {

json list_trips();
json create_trip(const json &args, edit_step &step);
json add_dives_to_trip(const json &args, edit_step &step);
json remove_dives_from_trip(const json &args, edit_step &step);
json update_trip(const json &args, edit_step &step);
json ungroup_dives(const json &args, edit_step &step);

} // namespace ssrf
