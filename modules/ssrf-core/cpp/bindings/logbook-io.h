// AI-generated (Claude)
// The logbook as a file: loading, saving, and taking the place of the one before.
#pragma once

#include "marshal.h"

namespace ssrf {

void disable_autogroup();
json load_from_xml(const json &args);
json replace_logbook(const json &args);
json save_to_xml(const json &args);
json clear_logbook(const json &args);

} // namespace ssrf
