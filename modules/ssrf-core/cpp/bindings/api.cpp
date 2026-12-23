// AI-generated (Claude)
#include "api.h"

#include "args.h"
#include "dive-edit.h"
#include "download.h"
#include "edit-notes.h"
#include "history.h"
#include "import.h"
#include "logbook-stats.h"
#include "marshal.h"
#include "merge.h"
#include "methods.h"
#include "pictures.h"
#include "planner.h"
#include "surface-gf.h"
#include "trips.h"

#include "core/deco.h"
#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/equipment.h"
#include "core/errorhelper.h"
#include "core/event.h"
#include "core/gas.h"
#include "core/membuffer.h"
#include "core/parse.h"
#include "core/pref.h"
#include "core/profile.h"
#include "core/qthelper.h"
#include "core/sample.h"
#include "core/save-profiledata.h"
#include "selection.h"
#include "core/subsurface-time.h"
#include "core/tag.h"
#include "core/trip.h"
#include "core/units.h"
#include "core/xmlparams.h"

#include "ssrf-core-lock.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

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

json parse_logbook(const std::string &contents, const std::string &name)
{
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

json load_from_xml(const json &args)
{
	auto [contents, name] = read_source(args);
	return parse_logbook(contents, name);
}

json save_to_xml(const json &args, const std::string *original = nullptr, bool replacing = false)
{
	std::string path = get_string(args, "path");
	if (path.empty())
		fail("missing required argument 'path'");

	// Atomic: serialize to a sibling temp file, then rename over the target, so
	// a crash mid-write can never truncate the logbook. rename(2) is atomic
	// within a filesystem and the temp file is deliberately a sibling.
	std::string tmp = path + ".tmp";
	// While replacing, the history is still of the log that was there before.
	std::vector<std::shared_ptr<const std::string>> parts;
	if (original)
		parts.push_back(std::make_shared<const std::string>(*original));
	else if (!replacing)
		parts = history_log_text();
	if (!parts.empty()) {
		try {
			write_file(tmp, parts);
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

// Under the core lock, retain the previous object graph (including IDs) until
// the candidate has parsed and its sibling temp file has been renamed.
json replace_logbook(const json &args)
{
	// process_loaded_dives changes the global selection outside the divelog.
	const auto selection = getDiveSelection();
	auto previous = std::move(divelog);
	try {
		auto bytes = read_file(args.at("source").get<std::string>());
		auto result = parse_logbook(bytes, args.at("source").get<std::string>());
		save_to_xml(args, args.value("preserveBytes", false) ? &bytes : nullptr, true);
		return result;
	} catch (...) {
		divelog = std::move(previous);
		// Moving back already restores the individual flags (also used by stats).
		current_dive = selection.empty() ? nullptr : selection.front();
		amount_selected = static_cast<int>(selection.size());
		throw;
	}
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

// One hash per dive of what the depth, temperature and heart rate of its profile are
// plotted from, so that a caller can tell which profiles are worth computing again:
// populate_plot_entries() and calculate_max_limits_new() (core/profile.cpp) read them
// off the samples, and draw a point at every event. All computers count, since they all
// set where the plot ends. Deco, and all a profile knows of other dives, is not in it.
json list_sample_hashes()
{
	json out = json::array();
	for (const auto &d : divelog.dives) {
		uint64_t hash = 0xcbf29ce484222325; // FNV-1a, a value at a time
		auto add = [&hash](int64_t value) {
			hash = (hash ^ static_cast<uint64_t>(value)) * 0x100000001b3;
			hash ^= hash >> 32;
		};
		for (const struct divecomputer &dc : d->dcs) {
			add(dc.samples.size());
			for (const struct sample &s : dc.samples) {
				add(s.time.seconds);
				add(s.depth.mm);
				add(s.temperature.mkelvin);
				add(s.heartbeat);
			}
			add(dc.events.size());
			for (const struct event &ev : dc.events)
				add(ev.time.seconds);
		}
		char text[17];
		snprintf(text, sizeof(text), "%016llx", static_cast<unsigned long long>(hash));
		out.push_back(json{ { "id", d->id }, { "hash", text } });
	}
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

// Paths the core needs from the app: the directory holding the XSLT
// stylesheets, which is how every non-SSRF XML format is read (the desktop app
// gets them from Qt resources - see cpp/shim/qthelper.cpp).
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

json clear(const json &)
{
	divelog.clear();
	disable_autogroup();
	return json::object();
}

json accept_download(const json &args)
{
	return dc_download_accept(args, [](struct divelog &log, int imported) {
		// What the legacy app passes (DiveImportedModel::recordDives): the dive
		// computer knows better than the log, and a dive that overlaps an
		// existing one is the same dive.
		return merge_import_log(log, imported, 0, import_flags::prefer_imported | import_flags::is_downloaded);
	});
}

json live_surface_gf(const json &args)
{
	apply_gradient_factors(args);
	return surface_gf(args);
}

// A method that takes no arguments, as the table wants them.
template <json (*run)()> json plain(const json &)
{
	return run();
}

} // namespace

const std::vector<method> &methods()
{
	static const std::vector<method> table = {
		// The log and its file
		{ "loadFromXML", effect::replaces, load_from_xml },
		{ "replaceLogbook", effect::exchanges, replace_logbook },
		{ "saveToXML", effect::reads, [](const json &args) { return save_to_xml(args); } },
		{ "clear", effect::replaces, clear },
		{ "exportDiveCSV", effect::reads, export_dive_csv },
		{ "importSuunto", effect::edits, import_suunto },
		{ "importFile", effect::edits, import_file },
		{ "configure", effect::reads, configure },
		{ "getLastError", effect::reads, [](const json &) { return json(joined_errors()); } },

		// Reads
		{ "listDives", effect::reads, plain<list_dives> },
		{ "getDive", effect::reads, get_dive },
		{ "getProfile", effect::reads, get_profile },
		{ "listSampleHashes", effect::reads, plain<list_sample_hashes> },
		{ "localPhotoLinks", effect::reads, plain<local_photo_links> },
		{ "getStatistics", effect::reads, get_statistics },
		{ "statsChart", effect::reads, get_stats_chart },
		{ "listDiveSites", effect::reads, plain<list_dive_sites> },
		{ "listTrips", effect::reads, plain<list_trips> },
		{ "listMergePairs", effect::reads, plain<list_merge_pairs> },
		{ "previewMerge", effect::reads, preview_merge },
		{ "previewDive", effect::reads, preview_dive },
		{ "previewNewDive", effect::reads, preview_new_dive },

		// Calculators
		{ "nitroxPlan", effect::reads, nitrox_plan },
		{ "surfaceGf", effect::reads, live_surface_gf },
		{ "planDive", effect::reads, plan_dive },
		{ "gasInfo", effect::reads, gas_info },
		{ "plannerOptions", effect::reads, plain<planner_options> },
		{ "plannerSurface", effect::reads, planner_surface },
		{ "defaultCylinder", effect::reads, plain<default_cylinder_json> },

		// Dives
		{ "addDive", effect::edits, add_dive, no_dive },
		{ "savePlan", effect::edits, save_plan, no_dive },
		{ "updateDive", effect::edits, update_dive, the_dive, tell_dive },
		{ "updateDives", effect::edits, update_dives, the_rows, tell_rows },
		{ "deleteDive", effect::edits, delete_dive, no_dive, tell_dive },
		{ "makeFirstDiveComputer", effect::edits, make_first_dive_computer, the_dive, tell_first_computer },
		{ "mergeDives", effect::edits, merge_dives, nullptr, tell_merge },
		{ "promotePhotoLinks", effect::edits, promote_photo_links },

		// Sites and trips
		{ "upsertDiveSite", effect::edits, upsert_dive_site, no_dive, tell_site },
		{ "deleteDiveSite", effect::edits, delete_dive_site, the_dives_of_the_site, tell_deleted_site },
		{ "createTrip", effect::edits, create_trip, the_listed_dives, tell_new_trip },
		{ "addDivesToTrip", effect::edits, add_dives_to_trip, the_listed_dives, tell_trip_joined },
		{ "removeDivesFromTrip", effect::edits, remove_dives_from_trip, the_listed_dives, tell_trip_left },
		{ "updateTrip", effect::edits, update_trip, no_dive, tell_trip },
		{ "ungroupDives", effect::edits, plain<ungroup_dives>, no_dive },

		// The undo history
		{ "historyState", effect::reads, history_state },
		{ "undo", effect::steps, history_undo },
		{ "redo", effect::steps, history_redo },
		{ "clearHistory", effect::steps, history_clear },
		{ "primeHistory", effect::steps, history_prime },

		// Dive computers. A download goes into a log of its own until it is accepted.
		{ "dcListComputers", effect::reads, plain<dc_list_computers> },
		{ "dcDetect", effect::reads, dc_detect },
		{ "dcDownloadStart", effect::reads, dc_download_start },
		{ "dcDownloadStatus", effect::reads, plain<dc_download_status> },
		{ "dcDownloadCancel", effect::reads, plain<dc_download_cancel> },
		{ "dcDownloadAccept", effect::edits, accept_download },
		{ "dcDownloadDiscard", effect::reads, plain<dc_download_discard> },
		{ "bleScanStart", effect::reads, ble_scan_start },
		{ "bleScanStop", effect::reads, plain<ble_scan_stop> },
		{ "bleScanStatus", effect::reads, plain<ble_scan_status> },
	};
	return table;
}

const char *effect_name(effect acts)
{
	switch (acts) {
	case effect::reads:
		return "reads";
	case effect::edits:
		return "edits";
	case effect::replaces:
		return "replaces";
	case effect::exchanges:
		return "exchanges";
	case effect::steps:
		return "steps";
	}
	return "";
}

namespace {

const method &find_method(const std::string &name)
{
	const auto &table = methods();
	auto it = std::find_if(table.begin(), table.end(), [&name](const method &m) { return name == m.name; });
	if (it == table.end())
		fail("unknown method '" + name + "'");
	return *it;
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
		response = json{ { "ok", true }, { "result", history_run(find_method(method), args) } };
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
