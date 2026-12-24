// AI-generated (Claude)
// Cost, on the repo's subsurface.xml (6.8 MB, 186 dives), macOS host at -O0:
//   - the state of the whole log takes 47 ms, and with an earlier one to go by, the time of
//     the dives that changed since, and of the sites, trips and settings around them;
//   - putting a state back parses the dives it has otherwise, and the sites and trips if any
//     of those differ (swap_dives). A parse of the whole log would be about 375 ms.
#include "log-state.h"

#include "api-errors.h"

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
#include <deque>
#include <map>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <unordered_map>

// Patch 0011: static upstream, and without the second, which writes the dives in place of
// save_one_dive_to_mb() while it is set.
extern void save_dives_buffer(struct membuffer *b, bool select_only, bool anonymize);
extern void (*save_dives_hook)(struct membuffer *b, const struct dive &dive);

namespace ssrf {

namespace {

// Every chunk any state holds, keyed by its text: what makes equal text a shared
// chunk, and two equal states the same list of pointers.
std::unordered_map<std::string_view, chunk> chunk_pool;
size_t pool_bytes = 0;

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

log_state capture(capturing work)
{
	// Before the log is read, so that what a download adds meanwhile makes the state stale.
	work.state.fingerprints = fingerprint_key();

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

// False if a dive has no id to go back to (restored_log::ids_kept).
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

// Brings the log from `now` to `state` by parsing only the dives that differ, which
// go into the log itself, among its sites and trips. If those differ, they are made anew
// first. Returns the ids of the dives parsed. Nullopt if something came out otherwise
// than it should: the log is then in no state to be used, and has to be restored whole.
std::optional<dive_set> swap_dives(const log_state &state, const log_state &now)
{
	if (!now.holds())
		return std::nullopt;
	const outline from = outline_of(now);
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
// must be what a parse of the whole log makes of them. `swapped` is what they are. Leaves
// the log as it is.
void verify_swap([[maybe_unused]] const log_state &state, [[maybe_unused]] const log_state &swapped,
		 [[maybe_unused]] const dive_set &ids)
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
	const log_state whole = capture_log();
	divelog = std::move(aside);
	select_newest_visible_dive();
	if (texts(whole) != texts(swapped) || outline_of(whole).rest != outline_of(swapped).rest)
		throw std::logic_error("history: a dive put back alone is not what the whole log makes of it");
#endif
}

// Parses all of `goal`. If that fails, puts back the log as it was, so that a failed undo
// is a message and not an empty logbook on its way to disk.
bool parse_whole(const log_state &goal, const log_state *now)
{
	try {
		parse_into_log(goal);
	} catch (const api_error &) {
		if (now) {
			parse_into_log(*now);
			put_ids_back(*now);
		}
		throw;
	}
	return put_ids_back(goal);
}

} // namespace

bool log_state::holds() const
{
	return fingerprints == fingerprint_key();
}

log_state capture_log()
{
	return capture({});
}

log_state capture_log(const log_state &before, const dive_set &changed)
{
	capturing work;
	for (const auto &[key, dive] : before.ids) {
		if (!changed.contains(dive.id))
			work.known.emplace(dive.id, before.chunks[dive.chunk]);
	}
	log_state state = capture(std::move(work));
	verify(state, "a state taken from the one before");
	return state;
}

restored_log restore_log(const log_state &goal, const log_state *now)
{
	if (now) {
		if (const std::optional<dive_set> parsed = swap_dives(goal, *now)) {
			// The rest of the log is as `goal` has it, to the letter.
			log_state state = capture_log(goal, *parsed);
			verify_swap(goal, state, *parsed);
			return { std::move(state), true };
		}
	}
	const bool ids_kept = parse_whole(goal, now);
	return { capture_log(), ids_kept };
}

void verify([[maybe_unused]] const log_state &state, [[maybe_unused]] const char *what)
{
#ifdef SSRF_VERIFY_HISTORY
	membuffer buffer;
	save_dives_buffer(&buffer, false, false);
	std::string text;
	for (const chunk &part : state.chunks)
		text += *part;
	if (capture_log().chunks != state.chunks || text != std::string_view(buffer.buffer, buffer.len))
		throw std::logic_error(std::string("history: ") + what + " is not what the log saves as");
#endif
}

size_t chunk_bytes()
{
	return pool_bytes;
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

} // namespace ssrf
