// AI-generated (Claude)
#include "edit-notes.h"

#include "args.h"

#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/trip.h"

#include <algorithm>

namespace ssrf {

namespace {

// Unlike require_dive(), for ids that may be of no dive: what to do about that is for the
// method to say, which has not run yet. The same goes for arguments of another type.
const struct dive *find_dive(int id)
{
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	return it == divelog.dives.end() ? nullptr : it->get();
}

int number_at(const json &args, const char *key)
{
	auto it = args.find(key);
	return it != args.end() && it->is_number() ? it->get<int>() : 0;
}

std::string text_at(const json &args, const char *key)
{
	auto it = args.find(key);
	return it != args.end() && it->is_string() ? it->get<std::string>() : std::string();
}

size_t count_at(const json &args, const char *key)
{
	auto it = args.find(key);
	return it != args.end() && it->is_array() ? it->size() : 0;
}

void name_dive(json &description, const struct dive *d)
{
	if (!d)
		return;
	description["diveNumber"] = d->number;
	if (d->dive_site)
		description["diveSite"] = d->dive_site->name;
}

const struct dive_site *site_of(const json &args)
{
	return divelog.sites.get_by_uuid(static_cast<uint32_t>(number_at(args, "uuid")));
}

std::string location_of(int trip_id)
{
	const dive_trip *trip = divelog.trips.get_by_uniq_id(trip_id);
	return trip ? trip->location : std::string();
}

} // namespace

dive_set no_dive(const json &)
{
	return {};
}

dive_set the_dive(const json &args)
{
	return { static_cast<int>(require_int(args, "id")) };
}

dive_set the_rows(const json &args)
{
	dive_set ids;
	for (const json &row : args.at("rows"))
		ids.insert(static_cast<int>(require_int(row, "id")));
	return ids;
}

dive_set the_listed_dives(const json &args)
{
	dive_set ids;
	for (const json &id : args.at("diveIds"))
		ids.insert(id.get<int>());
	return ids;
}

// They lose their reference to it.
dive_set the_dives_of_the_site(const json &args)
{
	dive_set ids;
	if (const struct dive_site *site = site_of(args)) {
		for (const struct dive *d : site->dives)
			ids.insert(d->id);
	}
	return ids;
}

void tell_dive(json &description, const json &args)
{
	name_dive(description, find_dive(number_at(args, "id")));
}

// Told as what it is to the diver: an edit of that dive, or of several.
void tell_rows(json &description, const json &args)
{
	const size_t count = count_at(args, "rows");
	description["diveCount"] = count;
	if (!args.contains("historyKind"))
		description["kind"] = count == 1 ? "updateDive" : "bulkEdit";
	if (count == 1 && args["rows"][0].is_object())
		tell_dive(description, args["rows"][0]);
}

void tell_first_computer(json &description, const json &args)
{
	const struct dive *d = find_dive(number_at(args, "id"));
	name_dive(description, d);
	const int index = number_at(args, "dcIndex");
	if (d && index >= 0 && index < d->number_of_computers())
		description["computerModel"] = d->get_dc(index)->model;
}

void tell_merge(json &description, const json &args)
{
	json numbers = json::array();
	if (count_at(args, "diveIds")) {
		for (const json &id : args["diveIds"]) {
			const struct dive *d = id.is_number() ? find_dive(id.get<int>()) : nullptr;
			if (d && d->number > 0)
				numbers.push_back(d->number);
		}
	}
	std::sort(numbers.begin(), numbers.end());
	description["diveNumbers"] = numbers;
}

void tell_site(json &description, const json &args)
{
	const struct dive_site *site = number_at(args, "uuid") ? site_of(args) : nullptr;
	description["isNew"] = site == nullptr;
	description["siteName"] = args.contains("name") ? text_at(args, "name") : site ? site->name : "";
}

void tell_deleted_site(json &description, const json &args)
{
	const struct dive_site *site = site_of(args);
	description["siteName"] = site ? site->name : "";
	description["siteDives"] = site ? static_cast<int>(site->dives.size()) : 0;
}

void tell_new_trip(json &description, const json &args)
{
	tell_trip_left(description, args);
	description["tripLocation"] = text_at(args, "location");
}

void tell_trip_joined(json &description, const json &args)
{
	tell_trip_left(description, args);
	description["tripLocation"] = location_of(number_at(args, "tripId"));
}

void tell_trip_left(json &description, const json &args)
{
	description["diveCount"] = count_at(args, "diveIds");
}

void tell_trip(json &description, const json &args)
{
	description["tripLocation"] = args.contains("location") ? text_at(args, "location")
								: location_of(number_at(args, "id"));
}

} // namespace ssrf
