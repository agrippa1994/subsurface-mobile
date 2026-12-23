// AI-generated (Claude)
// The data half of the desktop's statistics charts: bins, axes and items for the app to
// draw. See stats-chart.cpp.
#pragma once

#include "marshal.h"

#include "stats/statsstate.h"

#include <vector>

struct dive;

namespace ssrf {

json plot_stats_chart(const StatsState &state, const std::vector<struct dive *> &dives);

} // namespace ssrf
