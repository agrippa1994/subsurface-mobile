// AI-generated (Claude)
#include "dive-list.h"

#include "args.h"
#include "dive-filter.h"

#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/trip.h"

namespace ssrf {

// All of them, or those a `filter` matches.
json list_dives(const json &args)
{
	const bool all = !args.contains("filter");
	const dive_filter filter(args);
	json out = json::array();
	for (const auto &d : divelog.dives) {
		if (all || filter.matches(*d))
			out.push_back(dive_summary_to_json(*d));
	}
	return out;
}

json get_dive(const json &args)
{
	return dive_to_json(require_dive(args));
}

json delete_dive(const json &args, edit_step &step)
{
	step.changes_no_dive();
	const struct dive &d = require_dive(args);
	step.is_about(d);

	// Detaching the dive from its trip and its site, and dropping a trip this
	// was the last dive of, is all done for us - see core/divelog.cpp.
	divelog.delete_single_dive(static_cast<int>(divelog.dives.get_idx(&d)));

	return json{
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "trips", static_cast<int>(divelog.trips.size()) },
	};
}

} // namespace ssrf
