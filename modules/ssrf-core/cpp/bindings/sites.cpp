// AI-generated (Claude)
#include "sites.h"

#include "args.h"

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

json upsert_dive_site(const json &args)
{
	uint32_t uuid = static_cast<uint32_t>(get_int(args, "uuid", 0));
	location_t loc = {
		degrees_t{ .udeg = static_cast<int>(get_int(args, "latUdeg", 0)) },
		degrees_t{ .udeg = static_cast<int>(get_int(args, "lonUdeg", 0)) },
	};

	struct dive_site *ds = uuid ? divelog.sites.get_by_uuid(uuid) : nullptr;
	if (uuid && !ds)
		fail("no dive site with uuid " + std::to_string(uuid));
	if (!ds)
		ds = divelog.sites.create(get_string(args, "name"), loc);

	// Only overwrite the fields the caller actually sent, so a partial upsert
	// does not blank out description/notes.
	if (args.contains("name"))
		ds->name = get_string(args, "name");
	if (args.contains("description"))
		ds->description = get_string(args, "description");
	if (args.contains("notes"))
		ds->notes = get_string(args, "notes");
	if (args.contains("latUdeg") || args.contains("lonUdeg"))
		ds->location = loc;

	return json{ { "uuid", ds->uuid } };
}

json delete_dive_site(const json &args)
{
	struct dive_site &ds = require_site(static_cast<uint32_t>(require_int(args, "uuid")));

	// Detach the dives first: the table owns the site and destroying it while
	// dives still point at it would leave dangling dive->dive_site pointers.
	while (!ds.dives.empty())
		unregister_dive_from_dive_site(ds.dives.back());
	divelog.sites.pull(&ds);

	return json{ { "sites", static_cast<int>(divelog.sites.size()) } };
}

} // namespace ssrf
