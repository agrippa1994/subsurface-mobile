// AI-generated (Claude)
// The plotted profile of a dive.
#pragma once

#include "marshal.h"

namespace ssrf {

// The surface interval before a dive, as init_decompression() (divelist.cpp) reports it, or
// null for a dive that starts clean: the core forgets the dive before it after 48 h. A
// negative interval means the two overlap.
json residual_interval(int surface_interval_sec);

json get_profile(const json &args);
json list_sample_hashes();

} // namespace ssrf
