// AI-generated (Claude)
// Grouping dives into trips. Autogrouping is off in this app (see disable_autogroup
// in logbook-io.cpp): a trip is one a file or the user made.
#pragma once

#include "marshal.h"

namespace ssrf {

json list_trips();
json create_trip(const json &args);
json add_dives_to_trip(const json &args);
json remove_dives_from_trip(const json &args);
json update_trip(const json &args);
json ungroup_dives();

} // namespace ssrf
