// AI-generated (Claude)
#include "gradient-factors.h"

#include "args.h"
#include "core/deco.h"

#include <algorithm>

namespace ssrf {

// Bounds on a gradient factor, in percent. Desktop Subsurface's preference
// dialog allows the same range; anything outside it is a typo rather than a
// plan.
static constexpr int GF_MIN = 10;
static constexpr int GF_MAX = 150;

// Gradient factors. set_gf() writes the process-global buehlmann_config, so
// they are set on every call that plots rather than once at startup - the
// caller's preference is the only thing that decides what a plot shows. The
// defaults are default_prefs' (core/pref.cpp), which this build never copies
// into `prefs`.
void apply_gradient_factors(const json &args)
{
	int gfLow = static_cast<int>(get_int(args, "gfLow", 30));
	int gfHigh = static_cast<int>(get_int(args, "gfHigh", 75));
	gfLow = std::clamp(gfLow, GF_MIN, GF_MAX);
	gfHigh = std::clamp(gfHigh, GF_MIN, GF_MAX);
	// A gf_low above gf_high has no meaning for the Buehlmann model; the
	// stricter of the two wins rather than the call failing.
	if (gfLow > gfHigh)
		gfHigh = gfLow;
	set_gf(static_cast<short>(gfLow), static_cast<short>(gfHigh));
}

} // namespace ssrf
