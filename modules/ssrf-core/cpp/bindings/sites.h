// AI-generated (Claude)
// The dive sites of the logbook.
#pragma once

#include "edit-step.h"
#include "marshal.h"

namespace ssrf {

json list_dive_sites();
json upsert_dive_site(const json &args, edit_step &step);
json delete_dive_site(const json &args, edit_step &step);

} // namespace ssrf
