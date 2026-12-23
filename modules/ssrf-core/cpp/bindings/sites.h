// AI-generated (Claude)
// The dive sites of the logbook.
#pragma once

#include "marshal.h"

namespace ssrf {

json list_dive_sites();
json upsert_dive_site(const json &args);
json delete_dive_site(const json &args);

} // namespace ssrf
