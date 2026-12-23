// AI-generated (Claude)
// Searching in names whatever their case.
#pragma once

#include <string>

namespace ssrf {

// Whether `needle` is in `haystack`, both UTF-8. An empty one is in everything.
bool contains_ignoring_case(const std::string &haystack, const std::string &needle);

} // namespace ssrf
