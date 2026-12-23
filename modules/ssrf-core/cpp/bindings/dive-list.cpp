// AI-generated (Claude)
#include "dive-list.h"

#include "args.h"
#include "dive-filter.h"

#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/trip.h"

#include <algorithm>
#include <string>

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
	return dive_to_json(require_dive(static_cast<int>(require_int(args, "id"))));
}

json delete_dive(const json &args)
{
	int id = static_cast<int>(require_int(args, "id"));
	// The index, not the reference require_dive() hands back - and for the same
	// reason it exists: get_by_uniq_id() exit(1)s in a DEBUG build on an id the
	// log no longer has, which a screen holding a stale id will produce.
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	if (it == divelog.dives.end())
		fail("no dive with id " + std::to_string(id));

	// Detaching the dive from its trip and its site, and dropping a trip this
	// was the last dive of, is all done for us - see core/divelog.cpp.
	divelog.delete_single_dive(static_cast<int>(it - divelog.dives.begin()));

	return json{
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "trips", static_cast<int>(divelog.trips.size()) },
	};
}

} // namespace ssrf
