// AI-generated (Claude)
// Undo and redo for the logbook, as states of the log rather than inverse commands.
//
// A state is the XML the log would be saved as, the only description of it that is
// complete by construction: whatever the file keeps, a state keeps, for every
// mutation there is and every one still to come. Upstream's undo (commands/) is an
// inverse per operation, on Qt, and is not in this build.
//
// Cost, on the repo's subsurface.xml (6.8 MB, 186 dives), macOS host at -O0:
//   - a change serializes the dives it is known to touch (touched_dives), and the sites,
//     trips and settings around them. For the other dives the text kept here is right.
//     A change not known serializes the log, 47 ms, and so does the first one after a
//     load, unless there was time to do it before (primeHistory). The save that follows
//     writes the state kept here, and serializes nothing;
//   - restoring a state parses the dives it has otherwise, and the sites and trips if any
//     of those differ (swap_dives). A parse of the whole log would be about 375 ms;
//   - memory is the log once plus what changed: a state is a list of shared chunks,
//     cut at each dive, site and trip, and two states share every chunk that came
//     out the same. An edit to one dive costs that dive.
//
// Dive and trip ids are not in the file: a parse hands out new ones, and screens and
// cached queries hold the old. So a state also remembers each dive's ids, and a
// restore puts them back. A dive that comes back is the same dive to everything
// holding its id, its open screen included. No new dive can take such an id, since
// the core's ids only count up (dive_getUniqID).

#include "history.h"

#include "api-errors.h"
#include "args.h"

#include "core/device.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/membuffer.h"
#include "core/parse.h"
#include "core/selection.h"
#include "core/trip.h"
#include "core/xmlparams.h"

#include <algorithm>
#include <cstring>
#include <deque>
#include <map>
#include <memory>
#include <stdexcept>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

// Patch 0011: static upstream, and without the second, which writes the dives in place of
// save_one_dive_to_mb() while it is set.
extern void save_dives_buffer(struct membuffer *b, bool select_only, bool anonymize);
extern void (*save_dives_hook)(struct membuffer *b, const struct dive &dive);

namespace ssrf {

namespace {

// The newest changes are what a diver reaches for, and 50 is more than any phone
// session undoes.
constexpr size_t MAX_ENTRIES = 50;
// What the chunks may hold in all before the oldest entries go. At least one entry
// always stays, so that a logbook above this can still undo its last change.
constexpr size_t MAX_BYTES = 64 * 1024 * 1024;

using chunk = std::shared_ptr<const std::string>;

struct dive_ids {
	int id;
	int trip_id;
	size_t chunk; // Which of the state's chunks is the dive, all of it and nothing else.
};

// when and number, which the file does keep, tell the dives of a state apart. Dives
// agreeing on both are told apart by order only, which at worst swaps their ids:
// for two dives that are the same to the file, nobody can tell.
using dive_key = std::pair<timestamp_t, int>;

struct log_state {
	std::vector<chunk> chunks;
	std::vector<std::pair<dive_key, dive_ids>> ids;
};

struct entry {
	json description;
	log_state before;
	log_state after;
};

// Every chunk any state holds, keyed by its text: what makes equal text a shared
// chunk, and two equal states the same list of pointers.
std::unordered_map<std::string_view, chunk> chunk_pool;
size_t pool_bytes = 0;

// entries[0, position) can be undone, newest last; entries[position, end) redone.
std::vector<entry> entries;
size_t position = 0;
// The log as it stands, once a change has asked for it. Reads do not change what is
// saved (tests/undo-redo.test.ts holds them to that), so it stays right until the
// next change.
std::optional<log_state> current;
// What `current` saw of the core's global fingerprint table. It is written into the file
// but is no part of the log: a download adds to it on its own thread, and a parse does,
// whether or not anything comes of either. `current` is what a save would write only
// while this still holds.
uint64_t current_fingerprints = 0;
// The state last restored, until the log next changes. What the core works out when
// it parses can come out slightly differently from what it saved (a mean depth, say,
// on a file it did not write), and a save after an undo must write the file that was
// there before the change, not one a rounding away from it.
std::optional<log_state> restored;

int next_serial = 1;
int revision = 0;
const char *last_action = "none";
bool changed = false;

chunk intern(std::string_view text)
{
	auto it = chunk_pool.find(text);
	if (it != chunk_pool.end())
		return it->second;
	auto owned = std::make_shared<const std::string>(text);
	chunk_pool.emplace(std::string_view(*owned), owned);
	pool_bytes += owned->size();
	return owned;
}

void drop_unused_chunks()
{
	for (auto it = chunk_pool.begin(); it != chunk_pool.end();) {
		if (it->second.use_count() == 1) {
			pool_bytes -= it->second->size();
			it = chunk_pool.erase(it);
		} else {
			++it;
		}
	}
}

// True at the start of a line opening a site or a trip. Where the cuts fall
// only decides how much is shared: the chunks always add up to the XML, so a change
// in what the core writes could only cost memory.
bool starts_chunk(std::string_view xml, size_t at)
{
	std::string_view rest = xml.substr(at);
	return rest.starts_with("<site ") || rest.starts_with("<trip ");
}

uint64_t fingerprint_key()
{
	uint64_t hash = 0xcbf29ce484222325; // FNV-1a
	auto add = [&hash](uint64_t value) { hash = (hash ^ value) * 0x100000001b3; };
	add(fingerprints.size());
	for (const fingerprint_record &fp : fingerprints) {
		add(fp.model);
		add(fp.serial);
		add(fp.fdeviceid);
		add(fp.fdiveid);
		add(fp.fsize);
		for (unsigned int i = 0; i < fp.fsize; ++i)
			add(fp.raw_data[i]);
	}
	return hash;
}

const struct dive *find_dive(int id)
{
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	return it == divelog.dives.end() ? nullptr : it->get();
}

// The state being captured, for the hook, which is a plain function.
struct capturing {
	log_state state;
	std::unordered_map<int, chunk> known;
	std::unordered_map<int, size_t> chunk_of;

	// Takes over what is in the buffer: the file between two dives.
	void take(membuffer &buffer)
	{
		std::string_view xml(buffer.buffer ? buffer.buffer : "", buffer.len);
		size_t start = 0;
		size_t newline = 0;
		while ((newline = xml.find('\n', newline)) != std::string_view::npos) {
			newline += 1;
			if (newline < xml.size() && starts_chunk(xml, newline)) {
				state.chunks.push_back(intern(xml.substr(start, newline - start)));
				start = newline;
			}
		}
		if (start < xml.size())
			state.chunks.push_back(intern(xml.substr(start)));
		buffer.len = 0;
	}

	void add(const struct dive &d)
	{
		chunk_of[d.id] = state.chunks.size();
		auto it = known.find(d.id);
		if (it != known.end()) {
			state.chunks.push_back(it->second);
			return;
		}
		membuffer text;
		save_one_dive_to_mb(&text, d, false);
		state.chunks.push_back(intern(std::string_view(text.buffer, text.len)));
	}
};
capturing *in_progress = nullptr;

using dive_set = std::unordered_set<int>;

// The log as it would be saved. With `touched`, no other dive differs from `current`,
// whose text is taken for them.
log_state capture(const std::optional<dive_set> &touched = std::nullopt)
{
	capturing work;
	if (touched && current) {
		for (const auto &[key, dive] : current->ids) {
			if (!touched->contains(dive.id))
				work.known.emplace(dive.id, current->chunks[dive.chunk]);
		}
	}

	membuffer buffer;
	struct hooked {
		explicit hooked(capturing *work)
		{
			in_progress = work;
			save_dives_hook = [](struct membuffer *b, const struct dive &d) {
				in_progress->take(*b);
				in_progress->add(d);
			};
		}
		~hooked()
		{
			save_dives_hook = nullptr;
			in_progress = nullptr;
		}
	};
	{
		const hooked hook(&work);
		save_dives_buffer(&buffer, false, false);
	}
	work.take(buffer);

	work.state.ids.reserve(divelog.dives.size());
	for (const auto &d : divelog.dives) {
		work.state.ids.push_back({ dive_key{ d->when, d->number },
					   dive_ids{ d->id, d->divetrip ? d->divetrip->id : 0, work.chunk_of.at(d->id) } });
	}
	return std::move(work.state);
}

void set_current(log_state state)
{
	current = std::move(state);
	current_fingerprints = fingerprint_key();
}

// The dives there are whose text a call can change, asked before it is made. Dives it adds
// or deletes are not among them, nor is what else it may change in the file. Nullopt for
// a method not known here: then no dive is taken to be as it was.
std::optional<dive_set> touched_dives(const std::string &method, const json &args)
{
	dive_set ids;
	auto add_rows = [&](const char *key) {
		for (const json &row : args.at(key))
			ids.insert(static_cast<int>(require_int(row, "id")));
	};
	if (method == "updateDive" || method == "makeFirstDiveComputer") {
		ids.insert(static_cast<int>(require_int(args, "id")));
	} else if (method == "updateDives" || method == "bulkEdit") {
		add_rows("rows");
	} else if (method == "linkDiveMedia") {
		add_rows("groups");
	} else if (method == "createTrip" || method == "addDivesToTrip" || method == "removeDivesFromTrip") {
		for (const json &id : args.at("diveIds"))
			ids.insert(id.get<int>());
	} else if (method == "deleteDiveSite") {
		// They lose their reference to it.
		if (const struct dive_site *site =
			    divelog.sites.get_by_uuid(static_cast<uint32_t>(require_int(args, "uuid")))) {
			for (const struct dive *d : site->dives)
				ids.insert(d->id);
		}
	} else if (method != "addDive" && method != "savePlan" && method != "deleteDive" &&
		   method != "updateTrip" && method != "ungroupDives" && method != "upsertDiveSite") {
		return std::nullopt;
	}
	return ids;
}

// Holds a state taken with kept texts against one that is not. On in the host build,
// where all the tests go through here (scripts/build-host.sh); an app build does without.
void verify([[maybe_unused]] const log_state &state, [[maybe_unused]] const char *what)
{
#ifdef SSRF_VERIFY_HISTORY
	membuffer buffer;
	save_dives_buffer(&buffer, false, false);
	std::string text;
	for (const chunk &part : state.chunks)
		text += *part;
	if (capture().chunks != state.chunks || text != std::string_view(buffer.buffer, buffer.len))
		throw std::logic_error(std::string("history: ") + what + " is not what the log saves as");
#endif
}

void parse_into_log(const log_state &state)
{
	std::string xml;
	size_t size = 0;
	for (const chunk &part : state.chunks)
		size += part->size();
	xml.reserve(size);
	for (const chunk &part : state.chunks)
		xml += *part;

	divelog.clear();
	struct xml_params params;
	if (parse_xml_buffer("logbook history", xml.c_str(), static_cast<int>(xml.size()), &divelog, &params))
		throw api_error("failed to restore the logbook");
	// As load_from_xml(): the app never autogroups, whatever a file has latched.
	divelog.autogroup = false;
	divelog.process_loaded_dives();
}

// False if a dive has no id to go back to, which would be a bug: the caller is told,
// so that it treats every id as new rather than trusting a partial answer.
bool put_ids_back(const log_state &state)
{
	std::map<dive_key, std::deque<dive_ids>> saved;
	for (const auto &[key, ids] : state.ids)
		saved[key].push_back(ids);

	bool all = true;
	for (auto &d : divelog.dives) {
		auto it = saved.find(dive_key{ d->when, d->number });
		if (it == saved.end() || it->second.empty()) {
			all = false;
			continue;
		}
		dive_ids ids = it->second.front();
		it->second.pop_front();
		d->id = ids.id;
		// A trip's id is set once per dive it holds, to the same value: a trip with
		// no dives is not in the file, and so not in a state.
		if (d->divetrip && ids.trip_id)
			d->divetrip->id = ids.trip_id;
	}
	return all;
}

// Replaces the log with `state`. If that fails, puts back the log as it stands, so
// that a failed undo is a message and not an empty logbook on its way to disk.
bool restore(const log_state &state)
{
	try {
		parse_into_log(state);
	} catch (const api_error &) {
		if (current) {
			parse_into_log(*current);
			put_ids_back(*current);
		}
		throw;
	}
	return put_ids_back(state);
}

// A state taken apart: the text of each dive, and the rest of the file around them.
struct outline {
	struct dive_text {
		std::string_view text;
		int trip_id;
	};
	std::unordered_map<int, dive_text> dives;
	std::string rest;
};

outline outline_of(const log_state &state)
{
	outline parts;
	std::vector<bool> is_dive(state.chunks.size(), false);
	for (const auto &[key, dive] : state.ids) {
		is_dive[dive.chunk] = true;
		parts.dives.emplace(dive.id, outline::dive_text{ *state.chunks[dive.chunk], dive.trip_id });
	}
	for (size_t i = 0; i < state.chunks.size(); ++i) {
		if (!is_dive[i])
			parts.rest += *state.chunks[i];
	}
	return parts;
}

// Puts the sites, trips and settings of `state` in place of the log's. The dives `keep`
// names are moved over as they are; of the others there is only a stand-in with the
// dive's attributes and id. False if that did not work out.
bool rebuild_around_dives(const log_state &state, const dive_set &keep)
{
	log_state stand_ins = state;
	for (const auto &[key, dive] : state.ids) {
		// Its first line, which has its date, number and site. A '>' in a value is escaped.
		const std::string &text = *state.chunks[dive.chunk];
		stand_ins.chunks[dive.chunk] =
			std::make_shared<const std::string>(text.substr(0, text.find('>') + 1) + "\n</dive>\n");
	}

	auto old = std::move(divelog);
	try {
		parse_into_log(stand_ins);
	} catch (const api_error &) {
		return false;
	}
	select_single_dive(nullptr);
	if (!put_ids_back(state))
		return false;

	std::unordered_map<int, std::unique_ptr<struct dive> *> kept;
	for (auto &d : old.dives) {
		if (keep.contains(d->id))
			kept.emplace(d->id, &d);
	}
	for (auto &slot : divelog.dives) {
		auto it = kept.find(slot->id);
		if (it == kept.end())
			continue;
		std::unique_ptr<struct dive> d = std::move(*it->second);
		unregister_dive_from_trip(d.get());
		unregister_dive_from_dive_site(d.get());
		if (dive_trip *trip = unregister_dive_from_trip(slot.get()))
			trip->add_dive(d.get());
		if (struct dive_site *site = unregister_dive_from_dive_site(slot.get()))
			site->add_dive(d.get());
		slot = std::move(d);
	}
	return true;
}

// Brings the log from `current` to `state` by parsing only the dives that differ, which
// go into the log itself, among its sites and trips. If those differ, they are made anew
// first. Returns the ids of the dives parsed. Nullopt if something came out otherwise
// than it should: the log is then in no state to be used, and has to be restored whole.
std::optional<dive_set> swap_dives(const log_state &state)
{
	if (!current || current_fingerprints != fingerprint_key())
		return std::nullopt;
	const outline from = outline_of(*current);
	const outline to = outline_of(state);
	const bool rebuild = from.rest != to.rest;

	dive_set keep;
	for (const auto &[id, dive] : to.dives) {
		auto now = from.dives.find(id);
		// Rebuilt trips have their dives, so that one that changed trips is as good.
		if (now != from.dives.end() && now->second.text == dive.text &&
		    (rebuild || now->second.trip_id == dive.trip_id))
			keep.insert(id);
	}
	select_single_dive(nullptr);
	if (rebuild && !rebuild_around_dives(state, keep))
		return std::nullopt;
	for (auto it = divelog.dives.begin(); it != divelog.dives.end();) {
		struct dive *d = it->get();
		if (keep.contains(d->id)) {
			++it;
			continue;
		}
		// Its trip stays, even without dives: the state has it.
		unregister_dive_from_trip(d);
		unregister_dive_from_dive_site(d);
		it = divelog.dives.erase(it);
	}

	dive_set parsed;
	// In the order of the log, since the oxygen load of a dive comes from those before it.
	for (const auto &[key, ids] : state.ids) {
		if (keep.contains(ids.id))
			continue;
		const outline::dive_text &dive = to.dives.at(ids.id);
		const int newest = dive_getUniqID();
		std::string xml = "<divelog program='subsurface' version='3'>\n<dives>\n";
		xml.append(dive.text).append("</dives>\n</divelog>\n");
		struct xml_params params;
		if (parse_xml_buffer("logbook history", xml.c_str(), static_cast<int>(xml.size()), &divelog, &params))
			return std::nullopt;
		auto added = std::find_if(divelog.dives.begin(), divelog.dives.end(),
					  [&](const auto &d) { return d->id > newest; });
		if (added == divelog.dives.end())
			return std::nullopt;
		(*added)->id = ids.id;
		if (ids.trip_id) {
			dive_trip *trip = divelog.trips.get_by_uniq_id(ids.trip_id);
			if (!trip)
				return std::nullopt;
			trip->add_dive(added->get());
			// Worked out from the dives before it, of its own trip only. In a parse
			// of the whole log it is in the trip by then. Not set if the dive
			// computer kept count.
			if ((*added)->cns) {
				(*added)->cns = (*added)->maxcns = 0;
				divelog.dives.update_cylinder_related_info(**added);
			}
		}
		parsed.insert(ids.id);
	}
	divelog.autogroup = false;
	divelog.process_loaded_dives();

	const bool as_it_was = std::equal(
		divelog.dives.begin(), divelog.dives.end(), state.ids.begin(), state.ids.end(),
		[](const auto &d, const auto &saved) {
			return dive_key{ d->when, d->number } == saved.first && d->id == saved.second.id &&
			       (d->divetrip ? d->divetrip->id : 0) == saved.second.trip_id;
		});
	return as_it_was ? std::optional(std::move(parsed)) : std::nullopt;
}

// As verify(), for the dives that swap_dives() parsed and all that is around dives: they
// must be what a parse of the whole log makes of them. Leaves the log as it is.
void verify_swap([[maybe_unused]] const log_state &state, [[maybe_unused]] const dive_set &ids)
{
#ifdef SSRF_VERIFY_HISTORY
	auto texts = [&ids](const log_state &from) {
		std::map<int, chunk> of;
		for (const auto &[key, dive] : from.ids) {
			if (ids.contains(dive.id))
				of[dive.id] = from.chunks[dive.chunk];
		}
		return of;
	};
	auto aside = std::move(divelog);
	select_single_dive(nullptr);
	parse_into_log(state);
	put_ids_back(state);
	const log_state whole = capture();
	divelog = std::move(aside);
	select_newest_visible_dive();
	if (texts(whole) != texts(*current) || outline_of(whole).rest != outline_of(*current).rest)
		throw std::logic_error("history: a dive put back alone is not what the whole log makes of it");
#endif
}

void forget_everything()
{
	entries.clear();
	position = 0;
	current.reset();
	restored.reset();
	drop_unused_chunks();
}

void trim()
{
	drop_unused_chunks();
	while (entries.size() > MAX_ENTRIES || (entries.size() > 1 && pool_bytes > MAX_BYTES)) {
		entries.erase(entries.begin());
		position -= 1;
		drop_unused_chunks();
	}
}

void describe_dive(json &description, const struct dive *d)
{
	if (!d)
		return;
	description["diveNumber"] = d->number;
	if (d->dive_site)
		description["diveSite"] = d->dive_site->name;
}

// The plain facts of a change, as they are before it is made, since a deleted site's
// name is not to be had afterwards. Wording is src/models/logbook-history.ts's. A
// method with no case here is still recorded, and gets a general label there.
json describe(const std::string &method, const json &args)
{
	json description = {
		{ "kind", args.contains("historyKind") ? args["historyKind"].get<std::string>() : method },
		{ "divesBefore", static_cast<int>(divelog.dives.size()) },
		{ "tripsBefore", static_cast<int>(divelog.trips.size()) },
	};
	auto number_at = [&](const char *key, int fallback) {
		auto it = args.find(key);
		return it != args.end() && it->is_number() ? it->get<int>() : fallback;
	};
	auto text_at = [&](const char *key) {
		auto it = args.find(key);
		return it != args.end() && it->is_string() ? it->get<std::string>() : std::string();
	};

	if (method == "updateDives" && args.contains("rows") && args["rows"].is_array()) {
		// Told as what it is to the diver: an edit of that dive, or of several.
		const json &rows = args["rows"];
		description["kind"] = rows.size() == 1 ? "updateDive" : "bulkEdit";
		description["diveCount"] = rows.size();
		if (rows.size() == 1 && rows[0].is_object() && rows[0].contains("id") && rows[0]["id"].is_number())
			describe_dive(description, find_dive(rows[0]["id"].get<int>()));
	} else if (method == "bulkEdit") {
		description["diveCount"] = args.at("rows").size();
	} else if (method == "updateDive" || method == "deleteDive") {
		describe_dive(description, find_dive(number_at("id", 0)));
	} else if (method == "makeFirstDiveComputer") {
		const struct dive *d = find_dive(number_at("id", 0));
		describe_dive(description, d);
		int index = number_at("dcIndex", 0);
		if (d && index >= 0 && index < d->number_of_computers())
			description["computerModel"] = d->get_dc(index)->model;
	} else if (method == "mergeDives") {
		json numbers = json::array();
		if (args.contains("diveIds") && args["diveIds"].is_array()) {
			for (const auto &id : args["diveIds"]) {
				const struct dive *d = id.is_number() ? find_dive(id.get<int>()) : nullptr;
				if (d && d->number > 0)
					numbers.push_back(d->number);
			}
		}
		std::sort(numbers.begin(), numbers.end());
		description["diveNumbers"] = numbers;
	} else if (method == "upsertDiveSite") {
		uint32_t uuid = static_cast<uint32_t>(number_at("uuid", 0));
		const struct dive_site *site = uuid ? divelog.sites.get_by_uuid(uuid) : nullptr;
		description["isNew"] = site == nullptr;
		description["siteName"] = args.contains("name") ? text_at("name") : site ? site->name : "";
	} else if (method == "deleteDiveSite") {
		const struct dive_site *site = divelog.sites.get_by_uuid(static_cast<uint32_t>(number_at("uuid", 0)));
		description["siteName"] = site ? site->name : "";
		description["siteDives"] = site ? static_cast<int>(site->dives.size()) : 0;
	} else if (method == "createTrip" || method == "addDivesToTrip" || method == "removeDivesFromTrip") {
		description["diveCount"] = args.contains("diveIds") && args["diveIds"].is_array() ? args["diveIds"].size() : 0;
		if (method == "createTrip") {
			description["tripLocation"] = text_at("location");
		} else if (method == "addDivesToTrip") {
			const dive_trip *trip = divelog.trips.get_by_uniq_id(number_at("tripId", 0));
			description["tripLocation"] = trip ? trip->location : "";
		}
	} else if (method == "updateTrip") {
		const dive_trip *trip = divelog.trips.get_by_uniq_id(number_at("id", 0));
		description["tripLocation"] = args.contains("location") ? text_at("location") : trip ? trip->location : "";
	}
	return description;
}

json state_json()
{
	return json{
		{ "canUndo", position > 0 },
		{ "canRedo", position < entries.size() },
		{ "undo", position > 0 ? entries[position - 1].description : json(nullptr) },
		{ "redo", position < entries.size() ? entries[position].description : json(nullptr) },
		{ "undoDepth", static_cast<int>(position) },
		{ "redoDepth", static_cast<int>(entries.size() - position) },
		{ "bytes", static_cast<int64_t>(pool_bytes) },
		{ "revision", revision },
		{ "lastAction", last_action },
	};
}

void note(const char *action)
{
	last_action = action;
	revision += 1;
	changed = true;
}

json step(bool back)
{
	if (back ? position == 0 : position == entries.size())
		throw api_error(back ? "there is nothing to undo" : "there is nothing to redo");
	entry &target = entries[back ? position - 1 : position];
	const log_state &goal = back ? target.before : target.after;
	const auto swapped = swap_dives(goal);
	bool ids_kept = swapped || restore(goal);
	restored = goal;
	// Not the goal: the next change is compared with what this log saves as, or
	// that rounding would count as part of it, and a change of nothing as a change.
	if (swapped) {
		// The rest of the log is as `goal` has it, to the letter.
		current = goal;
		set_current(capture(swapped));
		verify(*current, "an undo");
		verify_swap(goal, *swapped);
	} else {
		set_current(capture());
	}
	json description = target.description;
	position += back ? -1 : 1;
	note(back ? "undo" : "redo");
	return json{ { "entry", description }, { "idsKept", ids_kept } };
}

// Reads, and what acts on neither the log nor its file. Everything else counts as a
// change: a read forgotten here costs a serialization and records nothing, since the
// log comes out the same, whereas the other way round would lose a change's undo.
bool leaves_log_alone(const std::string &method)
{
	static const char *const methods[] = {
		"localPhotoLinks", "saveToXML", "listDives", "getDive", "getProfile", "getStatistics", "nitroxPlan", "planDive",
		"gasInfo", "plannerOptions", "plannerSurface", "exportDiveCSV", "configure", "defaultCylinder", "dcListComputers",
		"dcDetect", "dcDownloadStart", "dcDownloadStatus", "dcDownloadCancel", "dcDownloadDiscard",
		"bleScanStart", "bleScanStop", "bleScanStatus", "listDiveSites", "previewDive", "previewNewDive", "listTrips",
		"listMergePairs", "previewMerge", "getLastError", "statsChart", "surfaceGf",
		"listSampleHashes",
	};
	return std::any_of(std::begin(methods), std::end(methods),
			   [&](const char *name) { return method == name; });
}

} // namespace

json history_run(const std::string &method, const json &args, const history_dispatch &dispatch)
{
	if (method == "historyState")
		return state_json();
	if (method == "undo" || method == "redo") {
		json result = step(method == "undo");
		result["state"] = state_json();
		return result;
	}
	if (method == "clearHistory") {
		forget_everything();
		note("clear");
		return state_json();
	}
	// Ahead of the first change, for that not to have to wait for it.
	if (method == "primeHistory") {
		if (!current)
			set_current(capture());
		return json::object();
	}
	if (leaves_log_alone(method))
		return dispatch(method, args);

	if (method == "replaceLogbook") {
		auto result = dispatch(method, args);
		forget_everything();
		note("clear");
		return result;
	}

	// What replaces the log: its history was of another one. A load that fails has
	// left nothing either.
	if (method == "loadFromXML" || method == "clear") {
		forget_everything();
		note("clear");
		return dispatch(method, args);
	}

	restored.reset();
	if (!current)
		set_current(capture());
	json description = describe(method, args);
	std::optional<dive_set> touched;
	try {
		touched = touched_dives(method, args);
	} catch (const std::exception &) {
		// Arguments of the wrong shape, which is for the method to say.
	}

	json result;
	std::exception_ptr failure;
	try {
		result = dispatch(method, args);
	} catch (...) {
		failure = std::current_exception();
	}

	// Compared even after a failure: a mutation that threw half way has still changed
	// the log, and its undo is the way back. An edit that changes nothing, or a call
	// that failed cleanly, leaves no entry.
	// One that threw may have done anything.
	if (failure)
		touched.reset();
	log_state after = capture(touched);
	if (touched)
		verify(after, "an edit");
	if (after.chunks != current->chunks) {
		description["divesAfter"] = static_cast<int>(divelog.dives.size());
		description["tripsAfter"] = static_cast<int>(divelog.trips.size());
		description["serial"] = next_serial++;
		entries.erase(entries.begin() + static_cast<std::ptrdiff_t>(position), entries.end());
		entries.push_back(entry{ std::move(description), std::move(*current), after });
		position = entries.size();
		note("change");
	}
	set_current(std::move(after));
	trim();

	if (failure)
		std::rethrow_exception(failure);
	return result;
}

std::vector<std::shared_ptr<const std::string>> history_log_text()
{
	if (restored)
		return restored->chunks;
	if (!current || current_fingerprints != fingerprint_key())
		return {};
	verify(*current, "the kept state");
	return current->chunks;
}

std::optional<json> history_take_change()
{
	if (!changed)
		return std::nullopt;
	changed = false;
	return state_json();
}

} // namespace ssrf
