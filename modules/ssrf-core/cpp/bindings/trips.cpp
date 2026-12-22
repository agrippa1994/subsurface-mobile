// AI-generated (Claude)
// The undo commands the desktop and the legacy mobile app go through
// (commands/command_divelist.cpp, command_edit_trip.cpp) are Qt and not part of
// this build, so these methods repeat what those commands do to the core, built
// from the same core functions: the behaviour stays the core's, only the undo
// bookkeeping and the Qt signals are left out.
#include "trips.h"

#include "args.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/trip.h"

#include <memory>
#include <string>
#include <vector>

namespace ssrf {

namespace {

dive_trip &require_trip(int id)
{
	dive_trip *trip = divelog.trips.get_by_uniq_id(id);
	if (!trip)
		fail("no trip with id " + std::to_string(id));
	return *trip;
}

// moveDiveToTrip() of command_divelist.cpp: out of the old trip, which goes away
// with its last dive (location and notes included), and into the new one. The
// table is sorted by each trip's first dive and pull() searches it binarily, so
// it is sorted first - as in divelog::delete_single_dive().
void move_dive_to_trip(struct dive &d, dive_trip *to)
{
	if (d.divetrip == to)
		return;
	dive_trip *from = unregister_dive_from_trip(&d);
	if (to)
		to->add_dive(&d);
	d.invalidate_cache();
	if (from && from->dives.empty()) {
		divelog.trips.sort();
		divelog.trips.pull(from);
	}
}

} // namespace

// A trip without dives is left out: nothing in the app can reach one, the file
// does not keep it (save-xml.cpp writes trips from the dive table) and the core
// removes a trip the moment it loses its last dive. One can only come from a
// file with an empty <trip> element.
json list_trips()
{
	json out = json::array();
	for (const auto &trip : divelog.trips) {
		if (!trip->dives.empty())
			out.push_back(trip_to_json(*trip));
	}
	return out;
}

// CreateTrip of command_divelist.cpp: named by create_trip_from_dive() after the
// site of the first dive, unless the caller already knows better. Not `autogen`:
// the user made this one.
json create_trip(const json &args)
{
	std::vector<struct dive *> dives = require_dives(args);
	std::unique_ptr<dive_trip> created = create_trip_from_dive(dives.front());
	if (args.contains("location"))
		created->location = get_string(args, "location");
	dive_trip *trip = divelog.trips.put(std::move(created)).ptr;
	for (struct dive *d : dives)
		move_dive_to_trip(*d, trip);
	// A trip's place in the table follows its first dive, which has only now
	// been decided.
	divelog.trips.sort();
	return trip_to_json(*trip);
}

// AddDivesToTrip of command_divelist.cpp. A dive that is in another trip moves.
json add_dives_to_trip(const json &args)
{
	dive_trip &trip = require_trip(static_cast<int>(require_int(args, "tripId")));
	for (struct dive *d : require_dives(args))
		move_dive_to_trip(*d, &trip);
	divelog.trips.sort();
	return trip_to_json(trip);
}

// RemoveDivesFromTrip of command_divelist.cpp, `notrip` included: the user took
// this dive out, so desktop Subsurface must not group it again if autogrouping
// is on there. That is the difference to ungroup_dives(), which cleans up after
// the app itself and has no such intent to record.
json remove_dives_from_trip(const json &args)
{
	for (struct dive *d : require_dives(args)) {
		if (!d->divetrip)
			continue;
		d->notrip = true;
		move_dive_to_trip(*d, nullptr);
	}
	divelog.trips.sort();
	return json{ { "trips", static_cast<int>(divelog.trips.size()) } };
}

// EditTripLocation and EditTripNotes of command_edit_trip.cpp. Absent fields are
// left alone, the same partial-update rule the dive patch follows.
json update_trip(const json &args)
{
	dive_trip &trip = require_trip(static_cast<int>(require_int(args, "id")));
	if (args.contains("location"))
		trip.location = get_string(args, "location");
	if (args.contains("notes"))
		trip.notes = get_string(args, "notes");
	return trip_to_json(trip);
}

// ungroupDives: takes every dive out of its trip and empties the trip table.
//
// This exists for logbooks written by a build that still autogrouped (see
// disable_autogroup): those trips are in the file now, and nothing tells them
// apart from a trip the user made in desktop Subsurface - `dive_trip::autogen`
// is in-memory only, neither saved by save-xml.cpp nor read back by the parser.
// So the app cannot clean up on its own; the user asks for it, and gets all of
// it. `notrip` is deliberately left alone: with autogrouping off, nothing would
// regroup these dives anyway, and setting it would write tripflag='NOTRIP' into
// a file that desktop Subsurface then honours forever.
json ungroup_dives()
{
	for (auto &d : divelog.dives)
		unregister_dive_from_trip(d.get());
	divelog.trips.clear();

	return json{
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "trips", 0 },
	};
}

} // namespace ssrf
