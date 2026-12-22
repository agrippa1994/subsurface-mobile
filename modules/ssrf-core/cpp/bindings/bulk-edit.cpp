#include "bulk-edit.h"
#include "api-errors.h"
#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/tag.h"
#include "core/trip.h"
#include <algorithm>
#include <cctype>
#include <climits>
#include <optional>
#include <unordered_map>
#include <unordered_set>

namespace ssrf {
namespace {
struct edit {
	struct dive *target;
	std::optional<std::string> buddy, guide, suit;
	std::optional<int> rating, number;
	std::optional<int64_t> when;
	std::optional<struct dive_site *> site; // present null detaches
	std::optional<tag_list> tags;
};

int64_t integer(const json &value, int64_t low, int64_t high)
{
	if (!value.is_number_integer() || value < low || value > high)
		throw api_error("Invalid bulk integer");
	return value.get<int64_t>();
}

// Same reserved namespace as models/gear.ts. Ordinary operations can never
// replace the tag list or delete an unknown equipment reference.
std::string gear_id(const std::string &name)
{
	const auto start = name.find_first_not_of(" \t\r\n");
	if (start == std::string::npos || name.find_last_not_of(" \t\r\n") - start != 40)
		return {};
	auto s = name.substr(start, 41);
	for (auto &c : s) c = std::tolower(static_cast<unsigned char>(c));
	if (s.compare(0, 5, "gear:")) return {};
	auto id = s.substr(5);
	for (size_t i = 0; i < id.size(); ++i) {
		bool dash = i == 8 || i == 13 || i == 18 || i == 23;
		if (dash ? id[i] != '-' : !std::isxdigit(static_cast<unsigned char>(id[i])))
			return {};
	}
	return id;
}

void change_tags(edit &e, const json &values, bool equipment, bool add)
{
	if (!values.is_array()) throw api_error("Expected tag array");
	if (!e.tags) e.tags = e.target->tags;
	auto &tags = *e.tags;
	for (const auto &value : values) {
		auto text = value.get<std::string>();
		auto name = equipment ? "gear:" + text : text;
		if (text.empty() || name.find(',') != std::string::npos || !gear_id(name).empty() != equipment)
			throw api_error("Invalid bulk tag");
		if (add) {
			taglist_add_tag(tags, name);
		} else {
			tags.erase(std::remove_if(tags.begin(), tags.end(), [&](const divetag *tag) {
				return tag && (equipment ? gear_id(tag->name) == gear_id(name) : tag->name == name);
			}), tags.end());
		}
	}
}

edit prepare(struct dive *target, const json &patch)
{
	if (!patch.is_object() || patch.empty()) throw api_error("Invalid bulk patch");
	edit e{};
	e.target = target;
	for (auto it = patch.begin(); it != patch.end(); ++it) {
		const auto &key = it.key();
		const auto &v = it.value();
		if (key == "buddy") e.buddy = v.get<std::string>();
		else if (key == "diveguide") e.guide = v.get<std::string>();
		else if (key == "suit") e.suit = v.get<std::string>();
		else if (key == "rating") e.rating = integer(v, 0, 5);
		else if (key == "number") e.number = integer(v, 1, INT_MAX);
		else if (key == "when") {
			if (target->dcs.empty()) throw api_error("Missing primary computer");
			e.when = integer(v, MIN_DIVE_WHEN, MAX_DIVE_WHEN - 1);
		} else if (key == "siteUuid") {
			auto uuid = integer(v, 0, UINT32_MAX);
			auto *site = uuid ? divelog.sites.get_by_uuid(uuid) : nullptr;
			if (uuid && !site) throw api_error("Missing site");
			e.site = site;
		} else if (key == "addTags" || key == "removeTags") {
			change_tags(e, v, false, key == "addTags");
		} else if (key == "addGear" || key == "removeGear") {
			change_tags(e, v, true, key == "addGear");
		} else throw api_error("Unsupported bulk field");
	}
	if (e.tags) taglist_cleanup(*e.tags);
	return e;
}

void commit(edit &e)
{
	auto &d = *e.target;
	if (e.buddy) d.buddy.swap(*e.buddy);
	if (e.guide) d.diveguide.swap(*e.guide);
	if (e.suit) d.suit.swap(*e.suit);
	if (e.tags) d.tags.swap(*e.tags);
	if (e.rating) d.rating = *e.rating;
	if (e.number) d.number = *e.number;
	if (e.when) d.when = d.dcs[0].when = *e.when;
	if (e.site) {
		unregister_dive_from_dive_site(&d);
		if (*e.site) (*e.site)->add_dive(&d);
	}
	d.invalidate_cache();
}
} // namespace

json bulk_edit(const json &args)
{
	const auto &rows = args.at("rows");
	if (!rows.is_array() || rows.empty()) throw api_error("Empty batch");
	std::unordered_map<int, struct dive *> by_id;
	std::unordered_map<struct dive_site *, size_t> additions;
	std::unordered_set<int> numbers;
	std::unordered_set<dive_trip *> trips;
	std::vector<edit> staged;
	staged.reserve(rows.size());
	bool moved = false;
	for (auto &d : divelog.dives) by_id.emplace(d->id, d.get());
	for (const auto &row : rows) {
		auto it = by_id.find(integer(row.at("id"), INT_MIN, INT_MAX));
		if (it == by_id.end() || !it->second) throw api_error("Missing or repeated dive");
		auto *d = it->second;
		if (row.at("before") != dive_summary_to_json(*d)) throw api_error("Stale selection");
		auto &e = staged.emplace_back(prepare(d, row.at("patch")));
		if (e.number && !numbers.insert(*e.number).second) throw api_error("Duplicate number");
		if (e.site && *e.site) ++additions[*e.site];
		if (e.when) {
			moved = true;
			if (d->divetrip) trips.insert(d->divetrip);
		}
		it->second = nullptr;
	}
	for (const auto &e : staged)
		if (!e.number && numbers.count(e.target->number)) throw api_error("Number in use");
	for (const auto &[id, d] : by_id)
		if (d && numbers.count(d->number)) throw api_error("Number in use");

	for (const auto &[site, count] : additions)
		site->dives.reserve(site->dives.size() + count);
	for (auto &e : staged) commit(e);
	if (moved) {
		for (auto *trip : trips) trip->sort_dives();
		divelog.dives.sort();
		divelog.trips.sort();
	}
	return staged.size();
}
} // namespace ssrf
