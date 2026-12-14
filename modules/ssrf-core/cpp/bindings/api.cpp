// AI-generated (Claude)
#include "api.h"

#include "api-errors.h"
#include "base64.h"
#include "download.h"
#include "history.h"
#include "marshal.h"
#include "planner.h"
#include "stats-chart.h"
#include "surface-gf.h"
#include "suunto-xml.h"
#include "zip-reader.h"

#include "core/deco.h"
#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/equipment.h"
#include "core/errorhelper.h"
#include "core/gas.h"
#include "core/membuffer.h"
#include "core/parse.h"
#include "core/pref.h"
#include "core/profile.h"
#include "core/qthelper.h"
#include "core/save-profiledata.h"
#include "core/statistics.h"
#include "core/subsurface-time.h"
#include "core/tanksensormapping.h"
#include "core/tag.h"
#include "core/trip.h"
#include "core/units.h"
#include "core/xmlparams.h"

#include "ssrf-core-lock.h"

#include <sqlite3.h>

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <optional>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

// core/file.h declares the format importers inside `#if !defined
// (SUBSURFACE_MOBILE)`, and this build defines that macro to keep the
// desktop-only code paths out of the core. The Suunto JSON importer is
// nevertheless compiled here (see core-subset.mjs), so its prototype is
// repeated rather than the guard weakened.
extern int suunto_json_import(const std::string &buffer, const std::string &fit_buffer, struct divelog *log);
extern void set_data_directory(const std::string &path);
// cpp/shim/gettext.cpp: the region's short month names for the core's own labels.
extern void set_month_names(const std::vector<std::string> &names);
// core/equipment.cpp defines it, but no header declares it (desktop reaches it
// through the Qt models); what the core's "add cylinder" starts from.
extern cylinder_t create_new_cylinder(const struct dive *d);
// Made non-static by patches/0011 and 0012: the CSV export runs the stylesheet
// itself when the units are chosen one by one.
extern void save_dives_buffer(struct membuffer *b, bool select_only, bool anonymize);
extern std::pair<int, std::string> transform_xslt(const char *filename, struct membuffer &buf,
						  struct xml_params *params, const char *export_xslt);

std::recursive_mutex &ssrf_core_mutex()
{
	static std::recursive_mutex mutex;
	return mutex;
}

namespace ssrf {

namespace {

// ---------------------------------------------------------------------------
// Process-wide state
// ---------------------------------------------------------------------------

// Every message the core routes through report_error() since the current call
// started. Cleared at the top of each call so getLastError() describes the last
// thing that happened and nothing older.
std::vector<std::string> g_errors;

void collect_error(std::string s)
{
	// A download thread collects its own: this buffer belongs to the JS thread's
	// current call, and a dive failing to parse has nothing to do with that.
	if (collect_thread_error(s))
		return;
	g_errors.push_back(std::move(s));
}

void ensure_init()
{
	static bool done = false;
	if (done)
		return;
	done = true;
	set_error_cb(collect_error);
	parse_xml_init();
	// Populates g_tag_list with the standard tags, so that parsed dives share
	// divetag instances with tags set from the UI.
	taglist_init_global();
}

std::string joined_errors()
{
	std::string out;
	for (const std::string &e : g_errors) {
		if (!out.empty())
			out += "; ";
		out += e;
	}
	return out;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

[[noreturn]] void fail(const std::string &msg)
{
	throw api_error(msg);
}

std::string get_string(const json &args, const char *key, const char *fallback = "")
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_string())
		fail(std::string("argument '") + key + "' must be a string");
	return it->get<std::string>();
}

int64_t get_int(const json &args, const char *key, int64_t fallback)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_number())
		fail(std::string("argument '") + key + "' must be a number");
	return it->get<int64_t>();
}

int64_t require_int(const json &args, const char *key)
{
	auto it = args.find(key);
	if (it == args.end() || !it->is_number())
		fail(std::string("missing required numeric argument '") + key + "'");
	return it->get<int64_t>();
}

std::string temp_dir()
{
	const char *tmp = getenv("TMPDIR");
	return tmp && *tmp ? std::string(tmp) : std::string("/tmp");
}

std::string read_file(const std::string &path)
{
	FILE *f = fopen(path.c_str(), "rb");
	if (!f)
		fail("cannot open " + path);
	std::string contents;
	char buffer[64 * 1024];
	size_t got;
	while ((got = fread(buffer, 1, sizeof(buffer), f)) > 0)
		contents.append(buffer, got);
	fclose(f);
	return contents;
}

void write_file(const std::string &path, const std::string &contents)
{
	FILE *f = fopen(path.c_str(), "wb");
	if (!f)
		fail("cannot write " + path);
	size_t written = fwrite(contents.data(), 1, contents.size(), f);
	int err = fclose(f);
	if (written != contents.size() || err)
		fail("short write to " + path);
}

// Accepts either { "path": ... } or { "base64": ... }; the latter is how an
// ArrayBuffer crosses the JSI boundary. Returns the bytes plus a name to report
// in parse errors.
std::pair<std::string, std::string> read_source(const json &args)
{
	std::string path = get_string(args, "path");
	if (!path.empty())
		return { read_file(path), path };
	auto it = args.find("base64");
	if (it == args.end() || !it->is_string())
		fail("expected either 'path' or 'base64'");
	return { base64_decode(it->get<std::string>()), "<buffer>" };
}

bool contains_ci(const std::string &haystack, const std::string &needle)
{
	if (needle.empty())
		return true;
	auto it = std::search(haystack.begin(), haystack.end(), needle.begin(), needle.end(),
			      [](unsigned char a, unsigned char b) { return std::tolower(a) == std::tolower(b); });
	return it != haystack.end();
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

// Never call divelog.dives.get_by_uniq_id() with an id that might not exist:
// in a DEBUG build (core/divelist.cpp:757-765) it reports the id and then calls
// exit(1), which takes the whole app down. Ids are process-local and are
// reassigned on every load, so a screen holding a stale one is normal - it has
// to come back as an error, not as a terminated process. The lookup is the same
// linear scan the core does, so nothing is lost by doing it here.
struct dive &require_dive(int id)
{
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	if (it == divelog.dives.end())
		fail("no dive with id " + std::to_string(id));
	return **it;
}

struct dive_site &require_site(uint32_t uuid)
{
	struct dive_site *ds = divelog.sites.get_by_uuid(uuid);
	if (!ds)
		fail("no dive site with uuid " + std::to_string(uuid));
	return *ds;
}

// ---------------------------------------------------------------------------
// Methods
// ---------------------------------------------------------------------------

// Autogrouping is off in this app, always: a trip exists because a file says it
// does, never because two dives happen to fall within TRIP_THRESHOLD (three
// days, core/trip.cpp) of each other. There is no UI to turn it on or off, so
// the only way it could ever be on is by accident - and it is easy to have by
// accident, because `<autogroup state='1'/>` in any file ever loaded latches the
// flag on: parse-xml.cpp only ever sets it to true, and divelog::clear() does
// not reset it. Clearing it after every parse, before any post-processing, is
// what keeps "the file had no trips" and "the app shows no trips" the same
// statement.
void disable_autogroup()
{
	divelog.autogroup = false;
}

// True when the document says it is a Subsurface logbook. An SSRF file with no
// dives in it is a legitimate thing to open - the app can write one - whereas
// any other document that yields nothing is a file picked by mistake.
bool declares_divelog(const std::string &bytes)
{
	return bytes.find("<divelog") != std::string::npos;
}

json load_from_xml(const json &args)
{
	auto [contents, name] = read_source(args);
	// Cleared before anything can fail, so that "the load failed" always means
	// "the module holds no dives" - src/store/log-store.ts drops its cache on
	// that basis rather than showing dives the module no longer has.
	divelog.clear();
	if (contents.empty())
		fail("empty logbook: " + name);

	struct xml_params params;
	if (parse_xml_buffer(name.c_str(), contents.c_str(), static_cast<int>(contents.size()), &divelog, &params))
		fail("failed to parse " + name);
	disable_autogroup();

	// The XML parser accepts a well-formed document it has no table entry for
	// and simply produces nothing, so a recipe file or a settings export would
	// otherwise "load" as an empty logbook and replace what the user was
	// looking at. Import already refuses such a file (see import_file); a load
	// has to as well.
	if (divelog.dives.empty() && divelog.sites.empty() && divelog.trips.empty() &&
	    !declares_divelog(contents)) {
		divelog.clear();
		fail("no dives found in " + name);
	}

	// Assigns dive numbers, computes surface intervals and CNS, and sorts the
	// table - the same post-processing the desktop app runs after a load.
	divelog.process_loaded_dives();

	return json{
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "sites", static_cast<int>(divelog.sites.size()) },
		{ "trips", static_cast<int>(divelog.trips.size()) },
	};
}

json save_to_xml(const json &args)
{
	std::string path = get_string(args, "path");
	if (path.empty())
		fail("missing required argument 'path'");

	// Atomic: serialize to a sibling temp file, then rename over the target, so
	// a crash mid-write can never truncate the logbook. rename(2) is atomic
	// within a filesystem and the temp file is deliberately a sibling.
	std::string tmp = path + ".tmp";
	if (std::optional<std::string> restored = history_restored_xml()) {
		try {
			write_file(tmp, *restored);
		} catch (...) {
			remove(tmp.c_str());
			throw;
		}
	} else if (save_dives(tmp.c_str())) {
		remove(tmp.c_str());
		fail("failed to serialize logbook to " + tmp);
	}
	if (rename(tmp.c_str(), path.c_str())) {
		remove(tmp.c_str());
		fail("failed to move " + tmp + " into place");
	}

	return json{
		{ "path", path },
		{ "dives", static_cast<int>(divelog.dives.size()) },
	};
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

// --- Trips -----------------------------------------------------------------
//
// The undo commands the desktop and the legacy mobile app go through
// (commands/command_divelist.cpp, command_edit_trip.cpp) are Qt and not part of
// this build, so these methods repeat what those commands do to the core, built
// from the same core functions: the behaviour stays the core's, only the undo
// bookkeeping and the Qt signals are left out.

dive_trip &require_trip(int id)
{
	dive_trip *trip = divelog.trips.get_by_uniq_id(id);
	if (!trip)
		fail("no trip with id " + std::to_string(id));
	return *trip;
}

// The dives named by args.diveIds, in the order of the dive table (oldest
// first). Resolved in full before the caller changes anything, so a stale id
// fails the call without a part of the selection having moved.
std::vector<struct dive *> require_dives(const json &args)
{
	if (!args.contains("diveIds") || !args["diveIds"].is_array() || args["diveIds"].empty())
		fail("missing required argument 'diveIds'");
	std::vector<struct dive *> dives;
	for (const auto &id : args["diveIds"]) {
		if (!id.is_number_integer())
			fail("'diveIds' must hold integers");
		struct dive *d = &require_dive(id.get<int>());
		if (std::find(dives.begin(), dives.end(), d) == dives.end())
			dives.push_back(d);
	}
	std::sort(dives.begin(), dives.end(),
		  [](const struct dive *a, const struct dive *b) { return comp_dives(*a, *b) < 0; });
	return dives;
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

// --- Merging ---------------------------------------------------------------
//
// dive_table::merge_dives() only builds the merged dive. What goes around it is
// the MergeDives command of commands/command_divelist.cpp, which is Qt and not
// part of this build: it is repeated here with the undo bookkeeping and the
// signals left out, in the same order. The rule of what may be merged is that of
// QMLManager::canMerge() in the legacy mobile app.

// "Don't merge dives if there's more than half an hour between them."
constexpr int MERGE_MAX_GAP_SECONDS = 30 * 60;

bool may_merge(const struct dive &earlier, const struct dive &later)
{
	return earlier.endtime() + MERGE_MAX_GAP_SECONDS >= later.when;
}

// Seconds on the surface between two dives of the table; 0 when they overlap.
int surface_gap(const struct dive &earlier, const struct dive &later)
{
	return std::max(0, static_cast<int>(later.when - earlier.endtime()));
}

// Merging renumbers the cylinders through a table the size of the dive's cylinder
// list, without checking (event_renumber() and dc_tank_sensor_mappings_renumber()
// in core/dive.cpp). A gas change or a sensor mapping naming a cylinder the dive
// does not have reads past that table, and the dive then points at an arbitrary
// cylinder. The parser lets such a file through, so these dives are not merged.
bool cylinder_references_valid(const struct dive &d)
{
	int cylinders = static_cast<int>(d.cylinders.size());
	for (const struct divecomputer &dc : d.dcs) {
		for (const struct event &ev : dc.events) {
			if (ev.is_gaschange() && ev.gas.index >= cylinders)
				return false;
		}
		for (const struct tank_sensor_mapping &mapping : dc.tank_sensor_mappings) {
			if (mapping.sensor_id != NO_SENSOR &&
			    (mapping.cylinder_index < 0 || mapping.cylinder_index >= cylinders))
				return false;
		}
	}
	return true;
}

// The pairs of neighbours in the dive table that may be merged, oldest first.
json list_merge_pairs()
{
	json out = json::array();
	for (size_t i = 1; i < divelog.dives.size(); ++i) {
		const struct dive &earlier = *divelog.dives[i - 1];
		const struct dive &later = *divelog.dives[i];
		if (may_merge(earlier, later) && cylinder_references_valid(earlier) &&
		    cylinder_references_valid(later))
			out.push_back(json{
				{ "earlierId", earlier.id },
				{ "laterId", later.id },
				{ "surfaceIntervalSec", surface_gap(earlier, later) },
			});
	}
	return out;
}

// The dives named by args.diveIds, oldest first, once they are known to be
// neighbours in the table within reach of each other.
std::vector<struct dive *> require_mergeable(const json &args)
{
	std::vector<struct dive *> dives = require_dives(args);
	if (dives.size() < 2)
		fail("merging takes at least two dives");
	for (const struct dive *d : dives) {
		if (!cylinder_references_valid(*d))
			fail("a dive that names a cylinder it does not have cannot be merged");
	}
	size_t first = divelog.dives.get_idx(dives[0]);
	for (size_t i = 1; i < dives.size(); ++i) {
		if (divelog.dives[first + i].get() != dives[i])
			fail("only neighbouring dives can be merged");
		if (!may_merge(*dives[i - 1], *dives[i]))
			fail("dives more than 30 minutes apart cannot be merged");
	}
	return dives;
}

struct prepared_merge {
	std::unique_ptr<struct dive> dive;
	std::optional<location_t> set_location;
	std::vector<std::pair<struct dive *, int>> renumber;
};

// The constructor of the MergeDives command. Changes nothing in the log.
prepared_merge prepare_merge(const std::vector<struct dive *> &dives)
{
	auto [merged, set_location] = divelog.dives.merge_dives(dives);

	// Upstream keeps only one picture table. Preserve capture times relative
	// to the new start, including desktop paths and unknown URI versions.
	merged->pictures.clear();
	for (const auto *source : dives) {
		for (auto pic : source->pictures) {
			if (get_picture_idx(merged->pictures, pic.filename) >= 0)
				continue;
			auto offset = source->when - merged->when + pic.offset.seconds;
			if (offset < -INT_MAX || offset > INT_MAX)
				fail("Picture offset out of range");
			pic.offset.seconds = static_cast<int>(offset);
			add_picture(merged->pictures, std::move(pic));
		}
	}

	// The merged dive gets the number of the first dive with a non-zero number.
	for (const struct dive *d : dives) {
		if (d->number) {
			merged->number = d->number;
			break;
		}
	}

	// fixup_dive() only fills in a sample pressure that is unset, and merging copied
	// the first dive's. Without this the tank would read that dive's end pressure,
	// and the SAC with it, until the next load works out the merged samples.
	for (cylinder_t &cyl : merged->cylinders) {
		cyl.sample_start = 0_bar;
		cyl.sample_end = 0_bar;
	}
	divelog.dives.fixup_dive(*merged);

	// The following dives close the gap only if both ends are numbered in order.
	// So 1 3 6 7 8 with 1 and 3 merged is 1 4 5 6: missing numbers stay missing.
	// A run out of order stops it: then all bets are off about what the user meant.
	std::vector<std::pair<struct dive *, int>> renumber;
	int first = dives.front()->number;
	int last = dives.back()->number;
	if (first && last && first < last) {
		int diff = last - first;
		int previous = first;
		size_t next = divelog.dives.get_idx(dives.front()) + dives.size();
		for (size_t i = next; i < divelog.dives.size(); ++i) {
			int number = divelog.dives[i]->number - diff;
			if (number <= previous)
				break;
			renumber.emplace_back(divelog.dives[i].get(), number);
			previous = number;
		}
	}
	return { std::move(merged), std::move(set_location), std::move(renumber) };
}

// What mergeDives would leave behind, for the question asked before it. A read:
// the merged dive is thrown away, never entered into a trip or a site.
json preview_merge(const json &args)
{
	std::vector<struct dive *> dives = require_mergeable(args);
	prepared_merge merge = prepare_merge(dives);
	int gap = 0;
	for (size_t i = 1; i < dives.size(); ++i)
		gap += surface_gap(*dives[i - 1], *dives[i]);
	return json{
		{ "dive", dive_to_json(*merge.dive) },
		{ "surfaceIntervalSec", gap },
		{ "renumberedDives", static_cast<int>(merge.renumber.size()) },
	};
}

// redoit() of the MergeDives command. The merged dive enters its trip before the
// source dives leave, so a trip they all belonged to is never empty on the way.
// A site left without dives stays: desktop Subsurface keeps it too, and it is in
// the file. The sources' other trips go away with their last dive.
json merge_dives(const json &args)
{
	std::vector<struct dive *> dives = require_mergeable(args);
	prepared_merge merge = prepare_merge(dives);

	for (auto &[renumbered, number] : merge.renumber) {
		renumbered->number = number;
		renumbered->invalidate_cache();
	}

	// merge_dives() names the trip and the site but enters the dive in neither.
	dive_trip *trip = merge.dive->divetrip;
	dive_site *site = merge.dive->dive_site;
	merge.dive->divetrip = nullptr;
	merge.dive->dive_site = nullptr;
	if (trip)
		trip->add_dive(merge.dive.get());
	if (site)
		site->add_dive(merge.dive.get());
	struct dive *merged = divelog.dives.register_dive(std::move(merge.dive));

	for (struct dive *d : dives)
		divelog.delete_single_dive(static_cast<int>(divelog.dives.get_idx(d)));
	divelog.trips.sort();

	if (merge.set_location && site)
		site->location = *merge.set_location;

	return json{
		{ "id", merged->id },
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "trips", static_cast<int>(divelog.trips.size()) },
	};
}

// --- Dive computers --------------------------------------------------------
//
// MoveDiveComputerToFront of commands/command_divelist.cpp (desktop's "Make
// first dive computer"), with the undo bookkeeping and the signals left out:
// clone_make_first_dc() builds a copy with the computer moved to the front, and
// the copy replaces the dive in the table, in the old dive's trip and site
// (DiveComputerBase). The copy enters the trip before the old dive leaves it, so
// a trip of one dive does not go away on the way.
//
// One difference: the core hands the copy a new id, as two dives with one id
// would confuse its lookups. Once the old dive is gone the copy takes its id
// back, so to the screens and cached queries it is the same dive, as it is to
// the file (ids are not saved). register_dive() invalidates the copy's caches.
json make_first_dive_computer(const json &args)
{
	struct dive &d = require_dive(static_cast<int>(require_int(args, "id")));
	int index = static_cast<int>(require_int(args, "dcIndex"));
	int count = d.number_of_computers();
	if (index < 0 || index >= count)
		fail("dive computer " + std::to_string(index) + " out of range, the dive has " +
		     std::to_string(count));
	if (index == 0)
		return dive_to_json(d);

	int id = d.id;
	std::unique_ptr<struct dive> copy = clone_make_first_dc(d, index);
	copy->selected = false;
	copy->divetrip = nullptr;
	copy->dive_site = nullptr;
	if (d.divetrip)
		d.divetrip->add_dive(copy.get());
	if (d.dive_site)
		d.dive_site->add_dive(copy.get());
	struct dive *replacement = divelog.dives.register_dive(std::move(copy));

	divelog.delete_single_dive(static_cast<int>(divelog.dives.get_idx(&d)));
	replacement->id = id;
	divelog.trips.sort();

	return dive_to_json(*replacement);
}

// Scan only the picture tables. No dive profiles or filenames unrelated
// to this library need to cross JSI for a foreground retry.
json local_photo_links()
{
	std::set<std::string> links;
	for (const auto &d : divelog.dives)
		for (const auto &pic : d->pictures)
			if (pic.filename.starts_with("ssrf-photos://v1/local/"))
				links.insert(pic.filename);
	return links;
}

json promote_photo_links(const json &args)
{
	const auto &links = args.at("links");
	if (!links.is_object())
		fail("Expected Photos mappings");
	for (const auto &[from, to] : links.items()) {
		auto name = to.get<std::string>();
		if (!from.starts_with("ssrf-photos://v1/local/") ||
		    !name.starts_with("ssrf-photos://v1/cloud/") || name.back() == '/' ||
		    name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~:/%") != std::string::npos)
			fail("Invalid Photos mapping");
	}

	// PhotoKit answers asynchronously. Change only links still present,
	// keeping their current offsets and GPS even if the dive was edited.
	int changed = 0;
	for (auto &d : divelog.dives) {
		bool reorder = false;
		for (auto &pic : d->pictures) {
			auto it = links.find(pic.filename);
			if (it == links.end())
				continue;
			const auto &name = it->get_ref<const std::string &>();
			if (get_picture_idx(d->pictures, name) >= 0)
				continue; // Two timings for one asset cannot be combined safely.
			pic.filename = name;
			reorder = true;
			++changed;
		}
		if (reorder)
			std::sort(d->pictures.begin(), d->pictures.end());
	}
	return changed;
}

json list_dives()
{
	json out = json::array();
	for (const auto &d : divelog.dives)
		out.push_back(dive_summary_to_json(*d));
	return out;
}

json get_dive(const json &args)
{
	return dive_to_json(require_dive(static_cast<int>(require_int(args, "id"))));
}

// Bounds on a gradient factor, in percent. Desktop Subsurface's preference
// dialog allows the same range; anything outside it is a typo rather than a
// plan.
static const int GF_MIN = 10;
static const int GF_MAX = 150;

// Gradient factors. set_gf() writes the process-global buehlmann_config, so
// they are set on every call that plots rather than once at startup - the
// caller's preference is the only thing that decides what a plot shows. The
// defaults are default_prefs' (core/pref.cpp), which this build never copies
// into `prefs`.
void apply_gradient_factors(const json &args)
{
	int gfLow = static_cast<int>(get_int(args, "gfLow", 30));
	int gfHigh = static_cast<int>(get_int(args, "gfHigh", 75));
	gfLow = std::clamp(gfLow, GF_MIN, GF_MAX);
	gfHigh = std::clamp(gfHigh, GF_MIN, GF_MAX);
	// A gf_low above gf_high has no meaning for the Buehlmann model; the
	// stricter of the two wins rather than the call failing.
	if (gfLow > gfHigh)
		gfHigh = gfLow;
	set_gf(static_cast<short>(gfLow), static_cast<short>(gfHigh));
}

// Turns the core's calculated NDL/TTS on for one plot and back off afterwards.
// It is a process-global the rest of the module expects to stay false.
struct calcndltts_scope {
	bool saved;
	calcndltts_scope() : saved(prefs.calcndltts) { prefs.calcndltts = true; }
	~calcndltts_scope() { prefs.calcndltts = saved; }
	calcndltts_scope(const calcndltts_scope &) = delete;
	calcndltts_scope &operator=(const calcndltts_scope &) = delete;
};

// Hides every other dive from init_decompression() for one plot, so the dive
// is computed as if the diver started it with clean tissues. That function is
// the only reader of divelog.dives on the plotting path (profile.cpp:1207).
// The caller holds the core lock, so nothing else sees the empty table.
struct hidden_dives_scope {
	std::vector<std::unique_ptr<dive>> stash;
	hidden_dives_scope() { stash.swap(divelog.dives); }
	~hidden_dives_scope() { stash.swap(divelog.dives); }
	hidden_dives_scope(const hidden_dives_scope &) = delete;
	hidden_dives_scope &operator=(const hidden_dives_scope &) = delete;
};

// The surface interval init_decompression() would return for `d`
// (divelist.cpp:721), without replaying any tissues: the time since the end
// of the latest earlier dive it would add, or 48h when there is none. That
// dive is the closest earlier one, restricted to d's trip when d has one;
// further-back dives in the chain only load the tissues, they do not change
// the last interval. A negative value means the dives overlap.
static int surface_interval_before(const struct dive &d)
{
	const int none = 48 * 60 * 60;
	const struct dive *prev = nullptr;
	for (const auto &p : divelog.dives) {
		if (p.get() == &d || p->when >= d.when)
			continue;
		if (d.divetrip && p->divetrip != d.divetrip)
			continue;
		if (!prev || p->when > prev->when)
			prev = p.get();
	}
	if (!prev || prev->endtime() + none < d.when)
		return none;
	return static_cast<int>(d.when - prev->endtime());
}

json get_profile(const json &args)
{
	const struct dive &d = require_dive(static_cast<int>(require_int(args, "id")));
	int dcIndex = static_cast<int>(get_int(args, "dcIndex", 0));
	// dive::get_dc() clamps and wraps its argument modulo the number of
	// divecomputers, so it never reports an out-of-range index - it would
	// silently plot a different divecomputer. Reject it here instead.
	if (dcIndex < 0 || static_cast<size_t>(dcIndex) >= d.dcs.size())
		fail("dive " + std::to_string(d.id) + " has no divecomputer " + std::to_string(dcIndex));

	apply_gradient_factors(args);
	const struct divecomputer *dc = d.get_dc(dcIndex);

	// Replaying the tissues of every earlier dive is the expensive part of a
	// plot: init_decompression() (profile.cpp:1207) walks back through every
	// dive that started within 48h of the next one, which on a long run of
	// daily dives is the whole run. Only one pass here sees the full log; the
	// other passes hide it and cost a single dive.
	//
	// The full pass runs with calcndltts on, for the calculated NDL/TTS. That
	// switch also overwrites the dive computer's own `ndl` with 2h wherever
	// the diver is shallower than 3m (profile.cpp:789-791), and `ndlSec` has
	// to stay what the computer recorded. That value comes straight from the
	// samples (populate_plot_entries, profile.cpp:408) and does not depend on
	// tissues, so it is taken from a plain pass over this dive alone.
	plot_info pi = [&] {
		calcndltts_scope calc_on;
		return create_plot_info_new(&d, dc, nullptr);
	}();
	plot_info recorded = [&] {
		hidden_dives_scope hidden;
		return create_plot_info_new(&d, dc, nullptr);
	}();
	if (recorded.entry.size() == pi.entry.size()) {
		for (size_t i = 0; i < pi.entry.size(); ++i)
			pi.entry[i].ndl = recorded.entry[i].ndl;
	}
	json out = plot_info_to_json(pi);

	// The surface interval before this dive, or 48h when no earlier dive is
	// close enough to leave nitrogen behind. Only a dive that starts loaded
	// gets the clean-tissue comparison.
	int surface_interval = surface_interval_before(d);
	bool loaded = surface_interval >= 0 && surface_interval < 48 * 60 * 60;
	out["surfaceIntervalSec"] = loaded ? json(surface_interval) : json(nullptr);
	if (!loaded) {
		out["fresh"] = nullptr;
		return out;
	}

	plot_info fresh = [&] {
		calcndltts_scope calc_on;
		hidden_dives_scope hidden;
		return create_plot_info_new(&d, dc, nullptr);
	}();
	if (fresh.entry.size() != pi.entry.size()) {
		out["fresh"] = nullptr;
		return out;
	}
	json ndl = json::array(), tts = json::array(), in_deco = json::array();
	for (const struct plot_data &e : fresh.entry) {
		ndl.push_back(e.ndl_calc);
		tts.push_back(e.tts_calc);
		in_deco.push_back(e.in_deco_calc);
	}
	out["fresh"] = json{ { "ndlCalcSec", std::move(ndl) },
			     { "ttsCalcSec", std::move(tts) },
			     { "inDecoCalc", std::move(in_deco) } };
	return out;
}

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

// utc_mktime() (core/time.cpp) gives 0 for any year past 2029, so a later date
// would be saved and then lost when the file is read back.
constexpr int64_t MIN_DIVE_WHEN = 1;
constexpr int64_t MAX_DIVE_WHEN = 1893456000; // 2030-01-01 00:00:00
// Legacy's cap in checkDepth, for the profile's sake. The floor is above the core's
// SURFACE_THRESHOLD, under which a sample is not counted as being under water.
constexpr int MIN_MANUAL_DEPTH_MM = 1000;
constexpr int MAX_MANUAL_DEPTH_MM = 500000;
constexpr int MAX_MANUAL_DURATION_SEC = 24 * 3600;
constexpr int64_t MIN_TEMPERATURE_MKELVIN = 173150; // -100 C
constexpr int64_t MAX_TEMPERATURE_MKELVIN = 373150; // 100 C

// Overwrites exactly the fields the entry mentions, leaving the rest of the
// cylinder as it was - the same partial-update rule the dive patch follows.
void apply_cylinder_patch(cylinder_t &cyl, const json &entry)
{
	if (entry.contains("description"))
		cyl.type.description = get_string(entry, "description");
	if (entry.contains("sizeMl"))
		cyl.type.size.mliter = static_cast<int>(get_int(entry, "sizeMl", 0));
	if (entry.contains("workingPressureMbar"))
		cyl.type.workingpressure.mbar = static_cast<int>(get_int(entry, "workingPressureMbar", 0));
	// Raw permille, sentinel and all: 0/0 is how the core spells air, and
	// resolving it here would turn "air" into a literal 20.9% nitrox in the
	// saved file.
	if (entry.contains("o2Permille"))
		cyl.gasmix.o2.permille = static_cast<int>(get_int(entry, "o2Permille", 0));
	if (entry.contains("hePermille"))
		cyl.gasmix.he.permille = static_cast<int>(get_int(entry, "hePermille", 0));
	if (entry.contains("startMbar"))
		cyl.start.mbar = static_cast<int>(get_int(entry, "startMbar", 0));
	if (entry.contains("endMbar"))
		cyl.end.mbar = static_cast<int>(get_int(entry, "endMbar", 0));
	if (entry.contains("use")) {
		int64_t use = get_int(entry, "use", OC_GAS);
		if (use < 0 || use >= NUM_GAS_USE)
			fail("cylinder 'use' out of range");
		cyl.cylinder_use = static_cast<enum cylinderuse>(use);
	}
}

// True when the entry describes a cylinder the dive already has.
bool has_source_index(const json &entry)
{
	auto it = entry.find("sourceIndex");
	return it != entry.end() && !it->is_null();
}

/*
 * `cylinders` is the whole resulting list, not a delta: an entry carrying
 * `sourceIndex` keeps the dive's existing cylinder at that index, an entry
 * without one is new. Entries must stay in source order and the new ones must
 * come last, so the only structural change a patch can express is removal plus
 * appending - which is exactly what the editor offers, and what keeps the
 * sample sensors and gas-switch events remappable.
 */
void apply_cylinders(struct dive &d, const json &list)
{
	if (!list.is_array())
		fail("'cylinders' must be an array");

	int previous = -1;
	bool seen_new = false;
	std::vector<bool> kept(d.cylinders.size(), false);
	for (const json &entry : list) {
		if (!entry.is_object())
			fail("each entry of 'cylinders' must be an object");
		if (!has_source_index(entry)) {
			seen_new = true;
			continue;
		}
		if (seen_new)
			fail("new cylinders must come after the existing ones");
		int idx = static_cast<int>(get_int(entry, "sourceIndex", -1));
		if (idx < 0 || idx >= static_cast<int>(d.cylinders.size()))
			fail("cylinder sourceIndex " + std::to_string(idx) + " out of range");
		if (idx <= previous)
			fail("cylinders may not be reordered");
		previous = idx;
		kept[idx] = true;
	}

	// A cylinder the samples or the gas-switch events still refer to has no
	// sensible replacement, and dropping it would leave those events pointing
	// at "unknown gas". Refuse rather than quietly degrade the dive.
	for (int idx = 0; idx < static_cast<int>(kept.size()); ++idx) {
		if (!kept[idx] && d.is_cylinder_used(idx))
			fail("cylinder " + std::to_string(idx) + " is used by the dive and cannot be removed");
	}

	// Back to front, so the indices still to be visited stay valid.
	// remove_cylinder() only erases; it is cylinder_renumber() that moves the
	// tank-sensor mappings and the gas-switch indices along with it, which is
	// why the core's own edit commands always run the pair together.
	for (int idx = static_cast<int>(kept.size()) - 1; idx >= 0; --idx) {
		if (kept[idx])
			continue;
		std::vector<int> mapping =
			get_cylinder_map_for_remove(static_cast<int>(d.cylinders.size()), idx);
		remove_cylinder(&d, idx);
		cylinder_renumber(d, mapping.data());
	}

	// What is left is the kept cylinders in order, so the entries line up with
	// them one by one and the new ones append past the end.
	size_t at = 0;
	for (const json &entry : list) {
		if (has_source_index(entry)) {
			apply_cylinder_patch(d.cylinders[at], entry);
			++at;
		} else {
			cylinder_t cyl;
			cyl.manually_added = true;
			apply_cylinder_patch(cyl, entry);
			d.cylinders.push_back(std::move(cyl));
		}
	}
}

// Overwrites exactly the fields the entry mentions, like apply_cylinder_patch.
void apply_weightsystem_patch(weightsystem_t &ws, const json &entry)
{
	if (entry.contains("description"))
		ws.description = get_string(entry, "description");
	if (entry.contains("weightGrams")) {
		ws.weight.grams = static_cast<int>(get_int(entry, "weightGrams", 0));
		// auto_filled means "we derived this weight from the type, so a later
		// change to the type may overwrite it". A weight the diver has now
		// typed is no longer that. An entry that only carries a sourceIndex
		// touches nothing and must leave the flag alone.
		ws.auto_filled = false;
	}
}

/*
 * `weightsystems` is the whole resulting list, on the same terms as
 * `cylinders`: an entry with `sourceIndex` keeps the existing weightsystem at
 * that index, one without is new, and anything left out is removed.
 *
 * Simpler than the cylinder case, because nothing else in a dive refers to a
 * weightsystem: no samples, no events, so no used-check and no renumbering. The
 * source order rule is kept anyway so both editors can share one patch shape.
 */
void apply_weightsystems(struct dive &d, const json &list)
{
	if (!list.is_array())
		fail("'weightsystems' must be an array");

	int previous = -1;
	bool seen_new = false;
	std::vector<bool> kept(d.weightsystems.size(), false);
	for (const json &entry : list) {
		if (!entry.is_object())
			fail("each entry of 'weightsystems' must be an object");
		if (!has_source_index(entry)) {
			seen_new = true;
			continue;
		}
		if (seen_new)
			fail("new weightsystems must come after the existing ones");
		int idx = static_cast<int>(get_int(entry, "sourceIndex", -1));
		if (idx < 0 || idx >= static_cast<int>(d.weightsystems.size()))
			fail("weightsystem sourceIndex " + std::to_string(idx) + " out of range");
		if (idx <= previous)
			fail("weightsystems may not be reordered");
		previous = idx;
		kept[idx] = true;
	}

	// Back to front, so the indices still to be visited stay valid.
	for (int idx = static_cast<int>(kept.size()) - 1; idx >= 0; --idx) {
		if (!kept[idx])
			d.weightsystems.remove(idx);
	}

	// What is left is the kept weightsystems in order, so the entries line up
	// with them one by one and the new ones append past the end.
	size_t at = 0;
	for (const json &entry : list) {
		if (has_source_index(entry)) {
			apply_weightsystem_patch(d.weightsystems[at], entry);
			++at;
		} else {
			weightsystem_t ws;
			apply_weightsystem_patch(ws, entry);
			// So the core's own weight-type table learns a description this
			// diver types, the same way parsing a file teaches it one.
			add_weightsystem_description(ws);
			d.weightsystems.push_back(std::move(ws));
		}
	}
}

// When a dive took place, its temperatures and, for a manually added dive, the
// figures its profile is drawn from. Legacy's checkDate, checkDuration and
// checkDepth (mobile-widgets/qmlmanager.cpp) and desktop's EditDepth and
// EditDuration (commands/command_edit.cpp), with the one difference that a change
// the core would ignore is refused here rather than logged: on a downloaded dive,
// depth and duration come from the samples.
void apply_dive_basics(struct dive &d, const json &patch)
{
	bool changed = false;

	if (patch.contains("when")) {
		int64_t when = get_int(patch, "when", 0);
		if (when < MIN_DIVE_WHEN || when >= MAX_DIVE_WHEN)
			fail("'when' must be a date from 1970 to the end of 2029");
		d.when = d.dcs[0].when = when;
		changed = true;
	}

	auto temperature = [&](const char *key, temperature_t &value) {
		if (!patch.contains(key))
			return;
		int64_t mkelvin = get_int(patch, key, 0);
		if (mkelvin != 0 && (mkelvin < MIN_TEMPERATURE_MKELVIN || mkelvin > MAX_TEMPERATURE_MKELVIN))
			fail(std::string("'") + key + "' is out of range");
		value.mkelvin = static_cast<uint32_t>(mkelvin);
		changed = true;
	};
	temperature("airTempMkelvin", d.airtemp);
	temperature("waterTempMkelvin", d.watertemp);

	bool new_depth = patch.contains("maxDepthMm"), new_duration = patch.contains("durationSec");
	if (new_depth || new_duration || patch.contains("meanDepthMm")) {
		struct divecomputer &dc = d.dcs[0];
		if (!is_dc_manually_added_dive(&dc))
			fail("depth and duration can only be changed on a manually added dive: on this one they come from its samples");

		int depth = dc.maxdepth.mm, seconds = dc.duration.seconds;
		if (new_depth)
			depth = static_cast<int>(get_int(patch, "maxDepthMm", 0));
		if (new_duration)
			seconds = static_cast<int>(get_int(patch, "durationSec", 0));
		if (depth < MIN_MANUAL_DEPTH_MM || depth > MAX_MANUAL_DEPTH_MM)
			fail("'maxDepthMm' must be from 1 m to 500 m");
		if (seconds < 1 || seconds > MAX_MANUAL_DURATION_SEC)
			fail("'durationSec' must be from 1 second to 24 hours");

		// What the core does when depth or duration change: the old average belongs
		// to the old profile. An average given with them is what the new one aims for.
		int mean = new_depth || new_duration ? 0 : dc.meandepth.mm;
		if (patch.contains("meanDepthMm"))
			mean = static_cast<int>(get_int(patch, "meanDepthMm", 0));
		if (mean < 0 || mean >= depth)
			fail("'meanDepthMm' must be less than the maximum depth");

		dc.duration.seconds = seconds;
		dc.maxdepth.mm = depth;
		dc.meandepth.mm = mean;
		dc.samples.clear();
		fake_dc(&dc);

		// As in AddDive: fixup_dive() takes the maximum and the duration from the
		// samples just made, and it only ever raises a maximum it finds set. CNS and
		// the maximum CNS are of the profile that was replaced.
		dc.maxdepth = 0_m;
		d.maxdepth = 0_m;
		d.meandepth = 0_m;
		d.cns = 0;
		changed = true;
	}

	if (changed) {
		// Rebuilt from the samples and the water temperature; the old water
		// temperature would otherwise stay in the range until the next load.
		d.mintemp = temperature_t();
		d.maxtemp = temperature_t();
		divelog.dives.fixup_dive(d);
	}
}

picture_table patched_pictures(const struct dive &d, const json &media)
{
	auto pictures = d.pictures;
	std::optional<picture> removed;
	if (media.contains("remove")) {
		auto name = get_string(media, "remove");
		int index = get_picture_idx(pictures, name);
		if (!name.starts_with("ssrf-photos://v1/") || index < 0)
			fail("Unknown Photos link");
		removed = pictures[index];
		pictures.erase(pictures.begin() + index);
	}
	if (!media.contains("add") || !media.at("add").is_array())
		fail("Expected Photos links");
	for (const auto &item : media.at("add")) {
		picture pic{};
		pic.filename = get_string(item, "filename");
		if (!item.contains("offsetSec") || !item.at("offsetSec").is_number_integer())
			fail("Expected whole seconds");
		auto offset = require_int(item, "offsetSec");
		if (!(pic.filename.starts_with("ssrf-photos://v1/cloud/") ||
		      pic.filename.starts_with("ssrf-photos://v1/local/")) ||
		    pic.filename.back() == '/' || pic.filename.find_first_not_of(
			    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~:/%") != std::string::npos ||
		    offset < -INT_MAX || offset > INT_MAX || get_picture_idx(pictures, pic.filename) >= 0)
			fail("Invalid or duplicate Photos link");
		if (removed && removed->filename == pic.filename)
			pic.location = removed->location;
		pic.offset.seconds = static_cast<int>(offset);
		add_picture(pictures, std::move(pic));
	}
	return pictures;
}

// Stage every affected table before committing any changes. The history
// wrapper captures one undo step for the entire reviewed selection.
json link_dive_media(const json &args)
{
	const auto &groups = args.at("groups");
	if (!groups.is_array())
		fail("Expected dive groups");
	std::vector<std::pair<struct dive *, picture_table>> staged;
	std::set<int> ids;
	std::set<std::string> filenames;
	for (const auto &d : divelog.dives)
		for (const auto &pic : d->pictures)
			filenames.insert(pic.filename);
	for (const auto &group : groups) {
		int id = static_cast<int>(require_int(group, "id"));
		if (!ids.insert(id).second || group.contains("remove"))
			fail("Invalid dive group");
		auto &d = require_dive(id);
		for (const auto &item : group.at("add"))
			if (!filenames.insert(get_string(item, "filename")).second)
				fail("Media already linked");
		staged.emplace_back(&d, patched_pictures(d, group));
	}
	for (auto &[d, pictures] : staged)
		d->pictures.swap(pictures);
	return staged.size();
}

// The part of a dive patch that does not touch the divelog itself, so that it
// can also be applied to a throwaway copy of a dive (see preview_dive()).
// Registering the dive with a site is deliberately not here: that mutates the
// site table, which a preview must not do.
void apply_dive_patch(struct dive &d, const json &patch)
{
	if (patch.contains("media"))
		d.pictures = patched_pictures(d, patch.at("media"));
	if (patch.contains("notes"))
		d.notes = get_string(patch, "notes");
	if (patch.contains("buddy"))
		d.buddy = get_string(patch, "buddy");
	if (patch.contains("diveguide"))
		d.diveguide = get_string(patch, "diveguide");
	if (patch.contains("suit"))
		d.suit = get_string(patch, "suit");
	if (patch.contains("rating"))
		d.rating = static_cast<int>(get_int(patch, "rating", d.rating));
	if (patch.contains("visibility"))
		d.visibility = static_cast<int>(get_int(patch, "visibility", d.visibility));
	if (patch.contains("number"))
		d.number = static_cast<int>(get_int(patch, "number", d.number));
	if (patch.contains("invalid"))
		d.invalid = patch["invalid"].get<bool>();

	if (patch.contains("tags")) {
		if (!patch["tags"].is_array())
			fail("'tags' must be an array of strings");
		d.tags.clear();
		for (const json &tag : patch["tags"])
			taglist_add_tag(d.tags, tag.get<std::string>());
		taglist_cleanup(d.tags);
	}

	if (patch.contains("cylinders")) {
		apply_cylinders(d, patch["cylinders"]);
		// SAC, OTU and CNS are derived from the cylinders and their start/end
		// pressures, so a cylinder edit that left them alone would show the
		// figures of the dive as it was before. This is the same recomputation
		// the desktop app's dive-list model does after an equipment edit.
		divelog.dives.update_cylinder_related_info(d);
	}

	// No recomputation here: nothing derived from a dive depends on the weight
	// the diver carried. `total_weight()` is summed on demand.
	if (patch.contains("weightsystems"))
		apply_weightsystems(d, patch["weightsystems"]);

	// After the cylinders, since fixing the dive up works out its SAC.
	apply_dive_basics(d, patch);

	// The full-text cache indexes notes/buddy/tags, so it is stale now.
	d.invalidate_cache();
}

// Reads the patch argument shared by updateDive and previewDive.
const json &require_patch(const json &args)
{
	auto it = args.find("patch");
	if (it == args.end() || !it->is_object())
		fail("missing required object argument 'patch'");
	return *it;
}

json update_dive(const json &args)
{
	struct dive &d = require_dive(static_cast<int>(require_int(args, "id")));
	const json &patch = require_patch(args);

	timestamp_t was = d.when;
	apply_dive_patch(d, patch);

	if (patch.contains("siteUuid")) {
		uint32_t uuid = static_cast<uint32_t>(get_int(patch, "siteUuid", 0));
		unregister_dive_from_dive_site(&d);
		if (uuid)
			require_site(uuid).add_dive(&d);
	}

	// As Command::EditDive: a new date moves the dive within the tables and nothing
	// more. It stays in its trip wherever the date falls, and keeps its number.
	if (d.when != was) {
		if (d.divetrip)
			d.divetrip->sort_dives();
		divelog.dives.sort();
		divelog.trips.sort();
	}

	return dive_to_json(d);
}

// A dive as the diver describes it, not yet in the log: Command::AddDive and
// dive_table::default_dive() with the diver's figures. The core's default cylinder
// is left out: with no pressures it gives no SAC, and only says "unknown".
std::unique_ptr<struct dive> new_manual_dive(const json &args)
{
	require_int(args, "when");
	require_int(args, "durationSec");
	require_int(args, "maxDepthMm");
	auto d = std::make_unique<struct dive>();
	make_manually_added_dive_dc(&d->dcs[0]);
	apply_dive_patch(*d, args);
	return d;
}

json add_dive(const json &args)
{
	// Looked up first, so that a site no longer there adds nothing.
	uint32_t uuid = static_cast<uint32_t>(get_int(args, "siteUuid", 0));
	struct dive_site *site = uuid ? &require_site(uuid) : nullptr;

	std::unique_ptr<struct dive> d = new_manual_dive(args);
	// The core's rule: the next number at the end of the log, none in the middle.
	// Autogrouping is off (see disable_autogroup), so the dive joins no trip, not
	// even one whose dates it falls between.
	if (!args.contains("number")) {
		const size_t index = divelog.dives.get_insertion_index(d.get());
		if (index > INT_MAX)
			fail("Dive insertion index out of range");
		d->number = divelog.dives.get_dive_nr_at_idx(static_cast<int>(index));
	}
	struct dive *added = divelog.dives.register_dive(std::move(d));
	if (site)
		site->add_dive(added);
	return dive_to_json(*added);
}

// What add_dive would add, for the SAC on the form. The log is untouched.
json preview_new_dive(const json &args)
{
	return dive_to_json(*new_manual_dive(args));
}

/*
 * What the dive would look like with `patch` applied, without applying it.
 *
 * The editor needs this for one thing the user can watch change while typing:
 * the SAC rate, which follows from the cylinder sizes and the start/end
 * pressures through gas compressibility (`cylinder_t::gas_volume`) and the
 * dive's mean depth. Recomputing that in TypeScript would be a second
 * implementation of core physics that could disagree with the file; running the
 * core over a copy of the dive cannot.
 *
 * `siteUuid` is ignored here - a preview must not touch the site table.
 */
json preview_dive(const json &args)
{
	const struct dive &original = require_dive(static_cast<int>(require_int(args, "id")));
	struct dive copy = original;
	apply_dive_patch(copy, require_patch(args));
	// Unconditionally, unlike update_dive: a preview of a pressure change is
	// the one thing this method exists for, and the copy is thrown away.
	divelog.dives.update_cylinder_related_info(copy);
	return dive_to_json(copy);
}

// The start of the legacy dive summary's periods (DiveSummaryModel::calc in
// qt-models/divesummarymodel.cpp): now, on the wall clock dives are stored in,
// less `months` calendar months - QDateTime::addMonths(), which keeps the day
// of the month and clamps it to the target month's length. `now` is that wall
// clock in core seconds; 0 means the device's current time.
timestamp_t months_before(int months, timestamp_t now)
{
	if (!now)
		now = time(nullptr) + gettimezoneoffset();
	struct tm tm;
	utc_mkdate(now, &tm);
	int month = tm.tm_mon - months;
	int year = tm.tm_year;
	while (month < 0) {
		month += 12;
		--year;
	}
	static const int days[] = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
	bool leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
	int last_day = days[month] + (month == 1 && leap ? 1 : 0);
	tm.tm_year = year;
	tm.tm_mon = month;
	tm.tm_mday = std::min(tm.tm_mday, last_day);
	return utc_mktime(&tm);
}

// Marks the dives matching `filter` as selected, since that is the input the
// core's statistics code takes (it reads dive->selected). An absent or empty
// filter selects every valid dive.
//
// `recentMonths` (1, 3, 6 or 12 in the app) is the legacy summary's period:
// the dives after months_before(recentMonths, nowWhen), strictly, as there.
int apply_stats_filter(const json &filter)
{
	int recent_months = static_cast<int>(get_int(filter, "recentMonths", 0));
	if (recent_months < 0 || recent_months > 1200)
		fail("argument 'recentMonths' must be between 0 and 1200");
	timestamp_t recent_start = recent_months ? months_before(recent_months, get_int(filter, "nowWhen", 0)) : 0;
	int64_t from = get_int(filter, "fromWhen", 0);
	int64_t to = get_int(filter, "toWhen", 0);
	uint32_t site = static_cast<uint32_t>(get_int(filter, "siteUuid", 0));
	int trip = static_cast<int>(get_int(filter, "tripId", 0));
	int64_t minDepth = get_int(filter, "minDepthMm", 0);
	int64_t maxDepth = get_int(filter, "maxDepthMm", 0);
	std::string tag = get_string(filter, "tag");
	std::string buddy = get_string(filter, "buddy");
	bool includeInvalid = filter.value("includeInvalid", false);
	bool excludePlanned = filter.value("excludePlanned", false);

	int selected = 0;
	for (const auto &dp : divelog.dives) {
		struct dive &d = *dp;
		bool match = true;
		if (!includeInvalid && d.invalid)
			match = false;
		if (excludePlanned && d.is_planned())
			match = false;
		if (from && d.when < from)
			match = false;
		if (recent_months && d.when <= recent_start)
			match = false;
		if (to && d.when > to)
			match = false;
		if (site && (!d.dive_site || d.dive_site->uuid != site))
			match = false;
		if (trip && (!d.divetrip || d.divetrip->id != trip))
			match = false;
		if (minDepth && d.maxdepth.mm < minDepth)
			match = false;
		if (maxDepth && d.maxdepth.mm > maxDepth)
			match = false;
		if (!buddy.empty() && !contains_ci(d.buddy, buddy) && !contains_ci(d.diveguide, buddy))
			match = false;
		if (!tag.empty()) {
			bool found = false;
			for (const divetag *t : d.tags)
				found = found || (t && contains_ci(t->name, tag));
			if (!found)
				match = false;
		}
		d.selected = match;
		if (match)
			selected++;
	}
	return selected;
}

// Buckets the core does not compute, aggregated here rather than in JS so all
// statistics come out of C++ (the same reason calculate_stats_summary() does
// the rest):
//
//  - "timeline": one entry per calendar month that has dives, carrying the
//    year. The core's stats_monthly does group by (year, month) but its
//    `period` only holds the month, so a chart across years cannot label it.
//  - "byDuration": a duration histogram, which the core has no equivalent of.
//    10-minute buckets, mirroring desktop's default duration binner; the last
//    bucket is open-ended.
//  - "siteCount": distinct dive sites among the matched dives.
//
// All of these run over the same selection the core's statistics read, i.e.
// after apply_stats_filter(), and skip invalid dives exactly as it does.
const int STATS_DURATION_BUCKET_MIN = 10;
const int STATS_MAX_DURATION_MIN = 180;

json extra_statistics()
{
	const int nr_buckets = STATS_MAX_DURATION_MIN / STATS_DURATION_BUCKET_MIN + 1;
	std::vector<int> duration_dives(nr_buckets, 0);
	std::vector<int64_t> duration_time(nr_buckets, 0);

	json timeline = json::array();
	int prev_year = 0, prev_month = 0;

	std::vector<uint32_t> sites;

	// The legacy summary's other rows (divesummarymodel.cpp, calculateDive):
	// first and last dive, dives on a mix richer than air, and dives deeper than
	// 39 m. Planned dives count here as they do in the core's statistics; the
	// filter leaves them out on request.
	timestamp_t first_when = 0, last_when = 0;
	int nitrox_dives = 0, deep_dives = 0;

	for (const auto &dp : divelog.dives) {
		const struct dive &d = *dp;
		if (!d.selected || d.invalid)
			continue;

		if (!first_when || d.when < first_when)
			first_when = d.when;
		if (d.when > last_when)
			last_when = d.when;
		if (std::any_of(d.cylinders.begin(), d.cylinders.end(),
				[](const cylinder_t &cyl) { return cyl.gasmix.o2.permille > 210; }))
			nitrox_dives++;
		if (d.maxdepth.mm > 39000)
			deep_dives++;

		int idx = d.duration.seconds / 60 / STATS_DURATION_BUCKET_MIN;
		idx = std::clamp(idx, 0, nr_buckets - 1);
		duration_dives[idx]++;
		duration_time[idx] += d.duration.seconds;

		struct tm tm;
		utc_mkdate(d.when, &tm);
		if (timeline.empty() || tm.tm_year != prev_year || tm.tm_mon + 1 != prev_month) {
			prev_year = tm.tm_year;
			prev_month = tm.tm_mon + 1;
			timeline.push_back(json{
				{ "year", prev_year },
				{ "month", prev_month },
				{ "dives", 0 },
				{ "totalTimeSec", 0 },
				{ "maxDepthMm", 0 },
			});
		}
		json &entry = timeline.back();
		entry["dives"] = entry["dives"].get<int>() + 1;
		entry["totalTimeSec"] = entry["totalTimeSec"].get<int64_t>() + d.duration.seconds;
		entry["maxDepthMm"] = std::max(entry["maxDepthMm"].get<int>(), d.maxdepth.mm);

		if (d.dive_site && std::find(sites.begin(), sites.end(), d.dive_site->uuid) == sites.end())
			sites.push_back(d.dive_site->uuid);
	}

	json by_duration = json::array();
	for (int i = 0; i < nr_buckets; ++i) {
		bool last = i == nr_buckets - 1;
		by_duration.push_back(json{
			{ "fromMin", i * STATS_DURATION_BUCKET_MIN },
			{ "toMin", last ? json(nullptr) : json((i + 1) * STATS_DURATION_BUCKET_MIN) },
			{ "dives", duration_dives[i] },
			{ "totalTimeSec", duration_time[i] },
		});
	}

	return json{
		{ "timeline", timeline },
		{ "byDuration", by_duration },
		{ "siteCount", static_cast<int>(sites.size()) },
		{ "firstWhen", first_when },
		{ "lastWhen", last_when },
		{ "nitroxDives", nitrox_dives },
		{ "deepDives", deep_dives },
		{ "periodStartWhen", 0 },
	};
}

json get_statistics(const json &args)
{
	json filter = json::object();
	auto it = args.find("filter");
	if (it != args.end() && it->is_object())
		filter = *it;

	// Note: this leaves the selection set to the filter result. The only other
	// reader of dive->selected is exportDiveCSV, which sets it itself, and the
	// next getStatistics() overwrites it, so there is no state to unwind.
	int selected = apply_stats_filter(filter);

	json out = stats_summary_to_json(calculate_stats_summary(true));
	out["total"] = stats_to_json(calculate_stats_selected());
	out["matched"] = selected;
	out.update(extra_statistics());
	// Where a recent period starts, so the screen can say "since 9 Aug 2026".
	int recent_months = static_cast<int>(get_int(filter, "recentMonths", 0));
	if (recent_months)
		out["periodStartWhen"] = months_before(recent_months, get_int(filter, "nowWhen", 0));
	return out;
}

// One chart of the configurable statistics, over the same dives getStatistics reads.
json get_stats_chart(const json &args)
{
	json filter = json::object();
	auto it = args.find("filter");
	if (it != args.end() && it->is_object())
		filter = *it;
	apply_stats_filter(filter);

	std::vector<struct dive *> dives;
	for (const auto &dp : divelog.dives) {
		if (dp->selected)
			dives.push_back(dp.get());
	}
	return stats_chart(args, dives);
}

// Bounds the nitrox calculator accepts. The depth range is the one a
// recreational or technical open-circuit dive can sensibly ask about; below
// 3 m the core's own profile code does not compute an NDL either
// (calculate_ndl_tts in core/profile.cpp).
static const int NITROX_MIN_DEPTH_MM = 3000;
static const int NITROX_MAX_DEPTH_MM = 100000;
static const int NITROX_MIN_PO2_MBAR = 1000;
static const int NITROX_MAX_PO2_MBAR = 1600;

// The NDL is searched in whole minutes, as the profile does, up to this cap.
// Past it the answer is "no practical limit" - a square dive that long is a
// gas question, not a deco one - and the loop would only burn time.
static const int NDL_STEP_SEC = 60;
static const int NDL_CAP_SEC = 300 * 60;

// No-decompression time of a square dive: arrive at `depth` with tissues
// saturated at the surface, stay on `mix` until the Buehlmann ceiling leaves
// the surface. This is the loop calculate_ndl_tts() runs for every profile
// sample (core/profile.cpp), applied from a clean tissue state rather than
// from wherever a recorded dive left it. Returns the minutes that can be
// spent without a ceiling, or -1 when that reaches the cap.
int square_ndl_minutes(const struct dive &d, depth_t depth, struct gasmix mix)
{
	struct deco_state ds;
	double surface_bar = d.get_surface_pressure().mbar / 1000.0;
	clear_deco(&ds, surface_bar, false);
	double ambient_bar = d.depth_to_bar(depth);
	for (int sec = 0; sec < NDL_CAP_SEC; sec += NDL_STEP_SEC) {
		add_segment(&ds, ambient_bar, mix, NDL_STEP_SEC, 0, OC, 0, false);
		double tolerance = tissue_tolerance_calc(&ds, &d, ambient_bar, false);
		if (deco_allowed_depth(tolerance, surface_bar, &d, true).mm > 0)
			return sec / 60;
	}
	return -1;
}

// nitroxPlan: the Tools tab's nitrox calculator. For one mix it reports the
// maximum operating depth at the working pO2 and at the 1.6 bar contingency
// limit, the best mix for the planned depth, the pO2 there, and the
// no-decompression limit at that depth - beside the same limit on air, so the
// benefit of the mix is a number rather than a claim.
//
// Everything is the core's: dive::gas_mod(), dive::best_o2() and the Buehlmann
// model in deco.cpp. The dive is a scratch one; it only carries the surface
// pressure and salinity that every depth/pressure conversion in the core reads
// off a dive.
json nitrox_plan(const json &args)
{
	int depth_mm = static_cast<int>(require_int(args, "depthMm"));
	int o2 = static_cast<int>(require_int(args, "o2Permille"));
	int po2_max = static_cast<int>(get_int(args, "maxPo2Mbar", 1400));
	int salinity = static_cast<int>(get_int(args, "salinity", SEAWATER_SALINITY));
	if (depth_mm < NITROX_MIN_DEPTH_MM || depth_mm > NITROX_MAX_DEPTH_MM)
		fail("argument 'depthMm' must be between " + std::to_string(NITROX_MIN_DEPTH_MM) + " and " +
		     std::to_string(NITROX_MAX_DEPTH_MM));
	if (o2 < 210 || o2 > 1000)
		fail("argument 'o2Permille' must be between 210 and 1000");
	if (po2_max < NITROX_MIN_PO2_MBAR || po2_max > NITROX_MAX_PO2_MBAR)
		fail("argument 'maxPo2Mbar' must be between " + std::to_string(NITROX_MIN_PO2_MBAR) + " and " +
		     std::to_string(NITROX_MAX_PO2_MBAR));
	if (salinity != SEAWATER_SALINITY && salinity != FRESHWATER_SALINITY)
		fail("argument 'salinity' must be " + std::to_string(SEAWATER_SALINITY) + " (sea) or " +
		     std::to_string(FRESHWATER_SALINITY) + " (fresh)");

	apply_gradient_factors(args);

	struct dive d;
	d.surface_pressure = 1_atm;
	d.dcs[0].surface_pressure = 1_atm;
	d.dcs[0].salinity = salinity;

	struct gasmix nitrox = { fraction_t{ .permille = o2 }, 0_percent };
	struct gasmix air = { fraction_t{ .permille = O2_IN_AIR }, 0_percent };
	depth_t depth{ .mm = depth_mm };
	depth_t exact{ .mm = 1 };

	// best_o2() reads the limit from the preferences, which this build never
	// fills in; set it for the call rather than reimplement the formula.
	prefs.modpO2 = po2_max / 1000.0;
	fraction_t best = d.best_o2(depth, false);

	int ndl = square_ndl_minutes(d, depth, nitrox);
	int air_ndl = square_ndl_minutes(d, depth, air);
	int ambient = d.depth_to_mbar(depth);

	return json{
		{ "modMm", d.gas_mod(nitrox, pressure_t{ .mbar = po2_max }, exact).mm },
		{ "contingencyModMm", d.gas_mod(nitrox, 1600_mbar, exact).mm },
		{ "bestMixPermille", best.permille },
		{ "ambientMbar", ambient },
		{ "po2Mbar", static_cast<int>(lrint(ambient * o2 / 1000.0)) },
		{ "ndlMin", ndl < 0 ? json(nullptr) : json(ndl) },
		{ "airNdlMin", air_ndl < 0 ? json(nullptr) : json(air_ndl) },
		{ "airModMm", d.gas_mod(air, pressure_t{ .mbar = po2_max }, exact).mm },
	};
}

// exportDiveCSV: writes one dive as CSV, in one of the three CSV flavours the
// desktop app's export dialog offers. All three are the core's own writers,
// which only know how to export "the selected dives", so the selection is set
// to exactly this dive first (see get_statistics for why that needs no undo):
//
//  - "details": the samples as downloaded from the dive computer, through the
//    desktop's xml2detailscsv.xslt.
//  - "summary": one row of dive information, no profile, xml2summarycsv.xslt.
//  - "profile": the computed profile panel data, save-profiledata.cpp. That
//    plots the dive, so it takes the same gradient factors as getProfile.
//
// `units` picks the stylesheets' unit system (0 metric, 1 imperial) exactly
// like the desktop dialog's units box; the profile writer has none and always
// writes the core's raw integer units.
json export_dive_csv(const json &args)
{
	struct dive &target = require_dive(static_cast<int>(require_int(args, "id")));
	std::string path = get_string(args, "path");
	if (path.empty())
		fail("missing required argument 'path'");
	std::string format = get_string(args, "format", "details");
	int units = static_cast<int>(get_int(args, "units", 0));
	if (units != 0 && units != 1)
		fail("argument 'units' must be 0 (metric) or 1 (imperial)");

	for (auto &d : divelog.dives)
		d->selected = d.get() == &target;

	if (format == "profile") {
		apply_gradient_factors(args);
		if (save_profiledata(path.c_str(), true))
			fail("failed to write " + path);
	} else if (format == "details" || format == "summary") {
		const char *stylesheet = format == "details" ? "xml2detailscsv.xslt" : "xml2summarycsv.xslt";
		// `unitPrefs` names each quantity's unit, as the screens show them; the
		// patched stylesheets take one switch per quantity, each defaulting to
		// `units` (patches/xslt-0001). Without it this is export_dives_xslt().
		std::pair<int, std::string> result;
		auto prefs_arg = args.find("unitPrefs");
		if (prefs_arg != args.end() && !prefs_arg->is_null()) {
			struct units chosen = units_from_json(*prefs_arg, units ? IMPERIAL_units : SI_units);
			membuffer buf;
			xml_params params;
			save_dives_buffer(&buf, true, false);
			xml_params_add_int(&params, "units", units);
			xml_params_add_int(&params, "unitsDepth", chosen.length == units::FEET);
			xml_params_add_int(&params, "unitsPressure", chosen.pressure == units::PSI);
			xml_params_add_int(&params, "unitsVolume", chosen.volume == units::CUFT);
			xml_params_add_int(&params, "unitsTemperature", chosen.temperature == units::FAHRENHEIT);
			xml_params_add_int(&params, "unitsWeight", chosen.weight == units::LBS);
			result = transform_xslt(path.c_str(), buf, &params, stylesheet);
		} else {
			result = export_dives_xslt(path.c_str(), true, units, stylesheet, false);
		}
		auto [error, message] = result;
		if (error)
			fail(message.empty() ? "failed to write " + path : message);
	} else {
		fail("unknown CSV format '" + format + "'");
	}

	return json{ { "path", path }, { "format", format } };
}

// Parses a Suunto DM4/DM5 sqlite database into `log`. `path` must name a real
// file: the importers read the profile blobs through sqlite, which cannot work
// off a buffer.
void parse_suunto_db_into(const std::string &path, const std::string &contents,
			  const std::string &name, struct divelog &log)
{
	sqlite3 *handle = nullptr;
	if (sqlite3_open(path.c_str(), &handle)) {
		if (handle)
			sqlite3_close(handle);
		fail("not a readable Suunto database: " + name);
	}

	// Same schema probes the desktop app uses in core/file.cpp: DM5 stores the
	// profile in SampleBlob, DM4 in ProfileBlob.
	static const char dm5_test[] =
		"select count(*) from sqlite_master where type='table' and name='Dive' and sql like '%SampleBlob%'";
	static const char dm4_test[] =
		"select count(*) from sqlite_master where type='table' and name='Dive' and sql like '%ProfileBlob%'";
	// The probe aborts the statement (non-zero return) when the count comes back
	// as '0', so SQLITE_OK means "this schema matched" - same trick as upstream.
	auto schema_matches = [handle](const char *sql) {
		auto probe = [](void *, int, char **data, char **) -> int { return *data[0] == '0'; };
		return sqlite3_exec(handle, sql, probe, nullptr, nullptr) == SQLITE_OK;
	};

	int rc;
	if (schema_matches(dm5_test)) {
		rc = parse_dm5_buffer(handle, path.c_str(), contents.data(), static_cast<int>(contents.size()), &log);
	} else if (schema_matches(dm4_test)) {
		rc = parse_dm4_buffer(handle, path.c_str(), contents.data(), static_cast<int>(contents.size()), &log);
	} else {
		sqlite3_close(handle);
		fail("unrecognized database schema (expected Suunto DM4 or DM5): " + name);
	}
	sqlite3_close(handle);
	if (rc)
		fail("failed to import " + name);
}

// Merges an already parsed import log into the module's divelog and reports the
// same counts the UI shows. `imported` is what the parser produced; a dive the
// core recognized as one it already has is merged in place, so it does not move
// the total - which is what makes "import the same file twice" a no-op.
json merge_import_log(struct divelog &log, int imported, int failed, int flags = import_flags::merge_all_trips)
{
	// SAC, OTU and CNS are computed, not parsed: a logbook file carries them
	// because whoever wrote it had computed them, but a freshly imported dive
	// has nothing until someone does. Desktop Subsurface computes them in its
	// dive-list model; this module has no such model, so it does it here, on
	// the dives being imported and on nothing else.
	for (auto &d : log.dives)
		divelog.dives.update_cylinder_related_info(*d);

	size_t before = divelog.dives.size();
	// Both logs: add_imported_dives autogroups the import log on the way in,
	// process_loaded_dives below autogroups the merged one.
	log.autogroup = false;
	disable_autogroup();
	// Consumes `log`. The default, merge_all_trips, matches the mobile app's
	// import path.
	divelog.add_imported_dives(log, flags);
	int added = static_cast<int>(divelog.dives.size() - before);

	// The core autogroups the *imported* dives among themselves, so an import
	// can leave dives outside a trip that a fresh load of the same log would
	// group. Running the post-load processing here settles the log to exactly
	// what reopening the file gives - which is the state the app must show,
	// since the file it just wrote is the source of truth.
	divelog.process_loaded_dives();

	return json{
		{ "added", added },
		{ "merged", imported - added },
		{ "failed", failed },
		{ "dives", static_cast<int>(divelog.dives.size()) },
		{ "sites", static_cast<int>(divelog.sites.size()) },
	};
}

// Stages a buffer into a temp file when the caller passed bytes rather than a
// path, and removes it again on the way out - sqlite needs a real file.
struct staged_file {
	std::string path;
	bool owned = false;

	staged_file(const json &args, const std::string &contents, const char *suffix)
	{
		path = get_string(args, "path");
		if (!path.empty())
			return;
		owned = true;
		path = temp_dir() + "/ssrf-import" + suffix;
		write_file(path, contents);
	}
	~staged_file()
	{
		if (owned)
			remove(path.c_str());
	}
};

json import_suunto(const json &args)
{
	auto [contents, name] = read_source(args);
	if (contents.empty())
		fail("empty Suunto database: " + name);

	struct divelog log;
	{
		staged_file file(args, contents, "-suunto.db");
		parse_suunto_db_into(file.path, contents, name, log);
	}
	return merge_import_log(log, static_cast<int>(log.dives.size()), 0);
}

// ---------------------------------------------------------------------------
// importFile: one entry point for every format the app accepts
// ---------------------------------------------------------------------------

bool looks_like_json(const std::string &bytes)
{
	for (char c : bytes) {
		if (isspace(static_cast<unsigned char>(c)))
			continue;
		return c == '{';
	}
	return false;
}

bool looks_like_sqlite(const std::string &bytes)
{
	static const char magic[] = "SQLite format 3";
	return bytes.compare(0, sizeof(magic) - 1, magic) == 0;
}

// Parses one XML document into `log`. This is the same call loadFromXML makes,
// which is what gives an import every format the core's XSLT table covers
// (Suunto DM4/SDM, UDDF, MacDive, ...) as well as plain SSRF.
//
// The one thing the core leaves undone is the sample blobs of a Suunto DM4 XML
// export - see cpp/bindings/suunto-xml.h.
void parse_xml_into(const std::string &contents, const std::string &name, struct divelog &log)
{
	size_t before = log.dives.size();
	struct xml_params params;
	if (parse_xml_buffer(name.c_str(), contents.c_str(), static_cast<int>(contents.size()), &log, &params))
		fail("failed to parse " + name);
	decode_suunto_dm4_profile(contents, log, before);
}

// A Suunto .sde (and a divelogs.de .dld) is a zip of XML documents, one per
// dive. Every entry is parsed into the same log, so the whole archive arrives as
// one import. An entry that fails to parse is counted rather than fatal: a
// single bad dive in an export of hundreds must not lose the rest.
int parse_zip_into(const std::string &contents, const std::string &name, struct divelog &log)
{
	std::vector<zip_entry> entries = zip_read_all(contents);
	if (entries.empty())
		fail("archive contains no files: " + name);

	int failed = 0;
	int parsed = 0;
	for (const zip_entry &entry : entries) {
		// Upstream skips the picture directory of a .dld the same way.
		if (entry.name.find("pictures/") != std::string::npos)
			continue;
		size_t before = log.dives.size();
		struct xml_params params;
		if (parse_xml_buffer((name + "/" + entry.name).c_str(), entry.contents.c_str(),
				     static_cast<int>(entry.contents.size()), &log, &params)) {
			failed++;
			continue;
		}
		parsed++;
		// A .sde is one DM4 XML document per dive, so the blobs are here too.
		decode_suunto_dm4_profile(entry.contents, log, before);
	}
	if (!parsed && failed)
		fail("no file in " + name + " could be parsed");
	return failed;
}

json import_file(const json &args)
{
	auto [contents, name] = read_source(args);
	if (contents.empty())
		fail("empty file: " + name);

	struct divelog log;
	int failed = 0;
	if (looks_like_json(contents)) {
		// The JSON the Suunto app exports (Nautic, Ocean, EON, D5). The
		// importer reports 0 both for "not a dive" (a running activity, say)
		// and for a document it could not read; the core message it left
		// behind travels back in the envelope's `errors`.
		if (suunto_json_import(contents, std::string(), &log) <= 0)
			fail("no Suunto dive found in " + name);
	} else if (looks_like_sqlite(contents)) {
		staged_file file(args, contents, "-suunto.db");
		parse_suunto_db_into(file.path, contents, name, log);
	} else if (looks_like_zip(contents)) {
		failed = parse_zip_into(contents, name, log);
	} else {
		parse_xml_into(contents, name, log);
	}

	int imported = static_cast<int>(log.dives.size());
	if (!imported && !failed)
		fail("no dives found in " + name);
	return merge_import_log(log, imported, failed);
}

// Paths the core needs from the app: the directory holding the XSLT
// stylesheets, which is how every non-SSRF XML format is read (the desktop app
// gets them from Qt resources - see cpp/shim/qthelper.cpp).
// The core's default cylinder (`prefs.default_cylinder`), by its name in the
// tank table. fill_default_cylinder() looks it up in `tank_info_table`, which
// holds the built-in types plus the log's own once a log has been loaded; a name
// not there yet means the table has not been built, so it is built.
void set_default_cylinder(const std::string &name)
{
	auto known = [&name] {
		return std::any_of(tank_info_table.begin(), tank_info_table.end(),
				   [&name](const tank_info &info) { return info.name == name; });
	};
	if (!name.empty() && !known()) {
		reset_tank_info_table(tank_info_table);
		if (!known())
			fail("unknown cylinder type '" + name + "'");
	}
	prefs.default_cylinder = name;
}

// What a new cylinder starts as with the default cylinder set:
// create_new_cylinder(), as desktop's "add cylinder" and the core's default
// dive use it - the type's size and working pressure, filled to it, air. Null
// when no default is set.
json default_cylinder_json()
{
	if (prefs.default_cylinder.empty())
		return nullptr;
	struct dive d;
	return new_cylinder_to_json(create_new_cylinder(&d));
}

//
// And the app's preferences the core reads itself: `monthNames`, the twelve short
// month names of the device's region, January first, for the month labels the
// core writes (statistics binners, trip titles); `defaultCylinder`, the name of
// the cylinder type new dives, downloaded dives without a size and the planner
// start from ("" for none, the core's default).
json configure(const json &args)
{
	std::string xslt = get_string(args, "xsltDir");
	std::string data = get_string(args, "dataDir");
	auto months = args.find("monthNames");
	bool has_months = months != args.end() && !months->is_null();
	auto cylinder = args.find("defaultCylinder");
	bool has_cylinder = cylinder != args.end() && !cylinder->is_null();
	if (xslt.empty() && data.empty() && !has_months && !has_cylinder)
		fail("missing required argument 'xsltDir', 'dataDir', 'monthNames' or 'defaultCylinder'");
	if (has_cylinder) {
		if (!cylinder->is_string())
			fail("argument 'defaultCylinder' must be a string");
		set_default_cylinder(cylinder->get<std::string>());
	}
	if (has_months) {
		if (!months->is_array() || months->size() != 12)
			fail("argument 'monthNames' must be an array of 12 strings");
		std::vector<std::string> names;
		for (const json &name : *months) {
			if (!name.is_string())
				fail("argument 'monthNames' must be an array of 12 strings");
			names.push_back(name.get<std::string>());
		}
		set_month_names(names);
	}
	if (!xslt.empty())
		set_xslt_directory(xslt);
	if (!data.empty()) {
		// Where upstream's downloader keeps fingerprints, and ours its log.
		set_data_directory(data);
		set_download_directory(data);
	}
	return json{ { "xsltDir", xslt }, { "dataDir", data } };
}

json dispatch(const std::string &method, const json &args)
{
	if (method == "loadFromXML")
		return load_from_xml(args);
	if (method == "saveToXML")
		return save_to_xml(args);
	if (method == "localPhotoLinks")
		return local_photo_links();
	if (method == "linkDiveMedia")
		return link_dive_media(args);
	if (method == "promotePhotoLinks")
		return promote_photo_links(args);
	if (method == "listDives")
		return list_dives();
	if (method == "getDive")
		return get_dive(args);
	if (method == "getProfile")
		return get_profile(args);
	if (method == "getStatistics")
		return get_statistics(args);
	if (method == "statsChart")
		return get_stats_chart(args);
	if (method == "nitroxPlan")
		return nitrox_plan(args);
	if (method == "surfaceGf") {
		apply_gradient_factors(args);
		return surface_gf(args);
	}
	if (method == "planDive")
		return plan_dive(args);
	if (method == "savePlan")
		return save_plan(args);
	if (method == "gasInfo")
		return gas_info(args);
	if (method == "plannerOptions")
		return planner_options();
	if (method == "plannerSurface")
		return planner_surface(args);
	if (method == "exportDiveCSV")
		return export_dive_csv(args);
	if (method == "importSuunto")
		return import_suunto(args);
	if (method == "importFile")
		return import_file(args);
	if (method == "configure")
		return configure(args);
	if (method == "defaultCylinder")
		return default_cylinder_json();
	if (method == "dcListComputers")
		return dc_list_computers();
	if (method == "dcDetect")
		return dc_detect(args);
	if (method == "dcDownloadStart")
		return dc_download_start(args);
	if (method == "dcDownloadStatus")
		return dc_download_status();
	if (method == "dcDownloadCancel")
		return dc_download_cancel();
	if (method == "dcDownloadAccept") {
		return dc_download_accept(args, [](struct divelog &log, int imported) {
			// What the legacy app passes (DiveImportedModel::recordDives): the dive
			// computer knows better than the log, and a dive that overlaps an
			// existing one is the same dive.
			return merge_import_log(log, imported, 0, import_flags::prefer_imported | import_flags::is_downloaded);
		});
	}
	if (method == "dcDownloadDiscard")
		return dc_download_discard();
	if (method == "bleScanStart")
		return ble_scan_start(args);
	if (method == "bleScanStop")
		return ble_scan_stop();
	if (method == "bleScanStatus")
		return ble_scan_status();
	if (method == "listDiveSites")
		return list_dive_sites();
	if (method == "upsertDiveSite")
		return upsert_dive_site(args);
	if (method == "deleteDiveSite")
		return delete_dive_site(args);
	if (method == "updateDive")
		return update_dive(args);
	if (method == "addDive")
		return add_dive(args);
	if (method == "previewNewDive")
		return preview_new_dive(args);
	if (method == "deleteDive")
		return delete_dive(args);
	if (method == "previewDive")
		return preview_dive(args);
	if (method == "ungroupDives")
		return ungroup_dives();
	if (method == "listTrips")
		return list_trips();
	if (method == "createTrip")
		return create_trip(args);
	if (method == "addDivesToTrip")
		return add_dives_to_trip(args);
	if (method == "removeDivesFromTrip")
		return remove_dives_from_trip(args);
	if (method == "updateTrip")
		return update_trip(args);
	if (method == "listMergePairs")
		return list_merge_pairs();
	if (method == "previewMerge")
		return preview_merge(args);
	if (method == "mergeDives")
		return merge_dives(args);
	if (method == "makeFirstDiveComputer")
		return make_first_dive_computer(args);
	if (method == "getLastError")
		return joined_errors();
	if (method == "clear") {
		divelog.clear();
		disable_autogroup();
		return json::object();
	}
	fail("unknown method '" + method + "'");
}

} // namespace

std::string call(const std::string &method, const std::string &args_json)
{
	const std::lock_guard<std::recursive_mutex> core_lock(ssrf_core_mutex());
	ensure_init();
	// getLastError reports what the *previous* call recorded, so it must not
	// wipe the buffer it is about to read.
	if (method != "getLastError")
		g_errors.clear();

	json response;
	try {
		json args = args_json.empty() ? json::object() : json::parse(args_json);
		if (!args.is_object())
			fail("arguments must be a JSON object");
		response = json{ { "ok", true }, { "result", history_run(method, args, dispatch) } };
	} catch (const std::exception &e) {
		response = json{
			{ "ok", false },
			{ "error", e.what() },
			{ "errors", g_errors },
		};
	}
	// Core messages that did not abort the call are still worth surfacing.
	if (response["ok"].get<bool>() && !g_errors.empty())
		response["errors"] = g_errors;
	// On any reply: a mutation that failed half way has still changed the history.
	if (std::optional<json> history = history_take_change())
		response["history"] = std::move(*history);
	return response.dump();
}

} // namespace ssrf
