// AI-generated (Claude)
// Which dives a caller means: `StatsFilter` in src/types/statistics.ts. The list of dives,
// the statistics and the charts all ask here, so that they mean the same ones.
#pragma once

#include "marshal.h"

#include "core/units.h"

#include <cstdint>
#include <string>

struct dive;

namespace ssrf {

class dive_filter {
public:
	// From the argument `filter`. Without one, every dive that is not flagged invalid.
	explicit dive_filter(const json &args);

	bool matches(const struct dive &d) const;
	// The start of the recent period asked for, 0 without one.
	timestamp_t period_start() const { return recent_start; }

private:
	int64_t from, to;
	timestamp_t recent_start;
	uint32_t site;
	int trip;
	int64_t min_depth, max_depth;
	std::string tag, buddy;
	bool include_invalid, exclude_planned;
};

} // namespace ssrf
