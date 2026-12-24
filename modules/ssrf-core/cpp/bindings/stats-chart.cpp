// AI-generated (Claude)
//
// Configurable statistics: what stats/statsview.cpp and the stats/*series.cpp files
// do on the desktop, minus the drawing.
//
// stats/statsstate.cpp decides what can be combined with what, and
// stats/statsvariables.cpp holds the variables, binners and operations. Both are
// compiled unchanged. Those files come with no plotting: the upstream code that turns
// a state into bins, axes and items lives in StatsView::plot*Chart(), tangled with Qt
// Quick, so its data half is ported here, function for function, with the upstream
// name above each (stats-plot.cpp). What is left to TypeScript is geometry.
//
// Nothing is kept between calls. The configuration is the JSON the app persists, and
// a call rebuilds the StatsState from it, the way the desktop's would have got there.

#include "stats-chart.h"

#include "args.h"
#include "core/dive.h"
#include "core/pref.h"
#include "restored.h"
#include "stats-config.h"
#include "stats-plot.h"

namespace ssrf {

json stats_chart(const json &args, const std::vector<struct dive *> &dives)
{
	// The binners and every symbol read prefs.units, and the app keeps its units in its own
	// settings.
	restored units(prefs.units);
	auto given = args.find("units");
	prefs.units = given != args.end() ? units_from_json(*given, SI_units) : SI_units;

	StatsState state = stats_state_from(args.contains("config") ? args.at("config") : json());
	auto change = args.find("change");
	if (change != args.end() && change->is_object())
		apply_stats_change(state, *change);

	StatsState::UIState ui = state.getUIState();
	json out = {
		{ "config", stats_config_json(state, ui) },
		{ "options", stats_options_json(ui) },
		{ "dives", static_cast<int>(dives.size()) },
	};
	if (get_bool(args, "plot", true))
		out["chart"] = plot_stats_chart(state, dives);
	return out;
}

} // namespace ssrf
