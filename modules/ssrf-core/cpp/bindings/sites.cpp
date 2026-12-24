// AI-generated (Claude)
#include "sites.h"

#include "args.h"

#include "core/dive.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/units.h"

#include <string>

namespace ssrf {

json list_dive_sites()
{
	json out = json::array();
	for (const auto &ds : divelog.sites)
		out.push_back(dive_site_to_json(*ds));
	return out;
}

json upsert_dive_site(const json &args, edit_step &step)
{
	step.changes_no_dive();
	location_t loc = {
		degrees_t{ .udeg = get_int(args, "latUdeg", 0) },
		degrees_t{ .udeg = get_int(args, "lonUdeg", 0) },
	};

	struct dive_site *ds = get_site(args, "uuid");
	step.facts["isNew"] = !ds;
	if (!ds)
		ds = divelog.sites.create(get_string(args, "name"), loc);

	// Only overwrite the fields the caller actually sent, so a partial upsert
	// does not blank out description/notes.
	overwrite(args, "name", ds->name);
	overwrite(args, "description", ds->description);
	overwrite(args, "notes", ds->notes);
	step.facts["siteName"] = ds->name;
	if (args.contains("latUdeg") || args.contains("lonUdeg"))
		ds->location = loc;

	return json{ { "uuid", ds->uuid } };
}

json delete_dive_site(const json &args, edit_step &step)
{
	step.changes_no_dive();
	struct dive_site &ds = require_site(args, "uuid");
	step.facts["siteName"] = ds.name;
	step.facts["siteDives"] = ds.dives.size();

	// Detach the dives first: the table owns the site and destroying it while
	// dives still point at it would leave dangling dive->dive_site pointers.
	while (!ds.dives.empty()) {
		step.changes(*ds.dives.back());
		unregister_dive_from_dive_site(ds.dives.back());
	}
	divelog.sites.pull(&ds);

	return json{ { "sites", static_cast<int>(divelog.sites.size()) } };
}

} // namespace ssrf
