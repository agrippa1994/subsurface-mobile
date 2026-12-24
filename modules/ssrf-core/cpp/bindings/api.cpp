// AI-generated (Claude)
#include "api.h"

#include "api-errors.h"
#include "configuration.h"
#include "csv-export.h"
#include "dive-edit.h"
#include "dive-list.h"
#include "download.h"
#include "history.h"
#include "import.h"
#include "logbook-io.h"
#include "logbook-stats.h"
#include "marshal.h"
#include "merge.h"
#include "methods.h"
#include "nitrox.h"
#include "pictures.h"
#include "planner.h"
#include "profile-plot.h"
#include "share.h"
#include "sites.h"
#include "surface-gf.h"
#include "trips.h"

#include "core/errorhelper.h"
#include "core/parse.h"
#include "core/tag.h"

#include "ssrf-core-lock.h"

#include <algorithm>
#include <optional>
#include <string>
#include <utility>
#include <vector>

std::recursive_mutex &ssrf_core_mutex()
{
	static std::recursive_mutex mutex;
	return mutex;
}

namespace ssrf {

namespace {

// Every message the core routed through report_error() since the current call started.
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

// A method that takes no arguments, as the table wants them.
template <json (*run)()> json plain(const json &)
{
	return run();
}

} // namespace

const std::vector<method> &methods()
{
	// A row without an effect is an edit.
	static const std::vector<method> table = {
		// The log and its file
		{ "loadFromXML", effect::replaces, load_from_xml },
		{ "replaceLogbook", effect::exchanges, replace_logbook },
		{ "saveToXML", effect::reads, save_to_xml },
		{ "clear", effect::replaces, clear_logbook },
		{ "exportDiveCSV", effect::reads, export_dive_csv },
		{ "importFile", import_file },
		{ "exportSharedDive", effect::reads, export_shared_dive },
		{ "readSharedDive", effect::reads, read_shared_dive },
		{ "previewSharedDive", effect::reads, preview_shared_dive },
		{ "addSharedDive", add_shared_dive },
		{ "configure", effect::reads, configure },

		// Reads
		{ "listDives", effect::reads, list_dives },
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
		{ "surfaceGf", effect::reads, surface_gf },
		{ "planDive", effect::reads, plan_dive },
		{ "gasInfo", effect::reads, gas_info },
		{ "plannerOptions", effect::reads, plain<planner_options> },
		{ "plannerSurface", effect::reads, planner_surface },
		{ "defaultCylinder", effect::reads, plain<default_cylinder_json> },

		// Dives
		{ "addDive", add_dive },
		{ "savePlan", save_plan },
		{ "updateDives", update_dives },
		{ "deleteDive", delete_dive },
		{ "makeFirstDiveComputer", make_first_dive_computer },
		{ "mergeDives", merge_dives },
		{ "promotePhotoLinks", promote_photo_links },

		// Sites and trips
		{ "upsertDiveSite", upsert_dive_site },
		{ "deleteDiveSite", delete_dive_site },
		{ "createTrip", create_trip },
		{ "addDivesToTrip", add_dives_to_trip },
		{ "removeDivesFromTrip", remove_dives_from_trip },
		{ "updateTrip", update_trip },
		{ "ungroupDives", ungroup_dives },

		// The undo history
		{ "historyState", effect::reads, history_state },
		{ "undo", effect::steps, history_undo },
		{ "redo", effect::steps, history_redo },
		{ "clearHistory", effect::steps, history_clear },
		{ "primeHistory", effect::steps, history_prime },

		// Dive computers. A download goes into a log of its own until it is accepted.
		{ "dcListComputers", effect::reads, plain<dc_list_computers> },
		{ "dcDownloadStart", effect::reads, dc_download_start },
		{ "dcDownloadStatus", effect::reads, plain<dc_download_status> },
		{ "dcDownloadCancel", effect::reads, plain<dc_download_cancel> },
		{ "dcDownloadAccept", accept_download },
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
