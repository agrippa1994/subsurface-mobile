// AI-generated (Claude)
// The configuration of a statistics chart: what the app persists as JSON, and the core's
// StatsState, which decides what can be combined with what.
#pragma once

#include "marshal.h"

#include "stats/statsstate.h"

namespace ssrf {

// The state a persisted configuration describes, got to the way the desktop would.
StatsState stats_state_from(const json &config);
// One choice of the user's on top of it.
void apply_stats_change(StatsState &state, const json &change);
// What the state settled on, to persist.
json stats_config_json(const StatsState &state, const StatsState::UIState &ui);
// What can be chosen next.
json stats_options_json(const StatsState::UIState &ui);

} // namespace ssrf
