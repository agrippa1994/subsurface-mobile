// AI-generated (Claude)
// The logbook as a file: loading, saving, and taking the place of the one before.
#pragma once

#include "marshal.h"

#include <string>

struct divelog;

namespace ssrf {

// Parses one XML document into `log`, in any format the core's XSLT table covers. False if
// it is none of them. The one way in for XML: see the note on autogrouping there.
bool parse_xml(const std::string &name, const std::string &xml, struct divelog &log);

json load_from_xml(const json &args);
json replace_logbook(const json &args);
json save_to_xml(const json &args);
json clear_logbook(const json &args);

} // namespace ssrf
