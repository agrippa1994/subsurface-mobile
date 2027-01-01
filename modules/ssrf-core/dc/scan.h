// AI-generated (Claude)
//
// The dive computers libdivecomputer can reach over Bluetooth, and those the radio sees.
#pragma once

#include "support.h"

namespace dc {

json list_computers(const json &args);
json scan_start(const json &args);
json scan_stop(const json &args);
json scan_status(const json &args);

} // namespace dc
