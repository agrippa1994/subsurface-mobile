// AI-generated (Claude)
// The dives of the logbook: listing them, reading one, deleting one.
#pragma once

#include "marshal.h"

namespace ssrf {

json list_dives(const json &args);
json get_dive(const json &args);
json delete_dive(const json &args);

} // namespace ssrf
