// AI-generated (Claude)
#include "dive-edit.h"

#include "args.h"
#include "pictures.h"
#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/sample.h"
#include "core/equipment.h"
#include "core/tag.h"
#include "core/trip.h"
#include "core/units.h"

#include <algorithm>
#include <climits>
#include <memory>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace ssrf {

namespace {

// Legacy's cap in checkDepth, for the profile's sake. The floor is above the core's
// SURFACE_THRESHOLD, under which a sample is not counted as being under water.
constexpr int MIN_MANUAL_DEPTH_MM = 1000;
constexpr int MAX_MANUAL_DEPTH_MM = 500000;
constexpr int MAX_MANUAL_DURATION_SEC = 24 * 3600;
constexpr int64_t MIN_DIVE_WHEN = 1;
constexpr int64_t MAX_DIVE_WHEN = 1893456000; // 2030-01-01 UTC, past which the core's date parser gives 0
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

// Checks the shape apply_cylinders and apply_weightsystems share, and returns which
// of the dive's `count` existing entries the list keeps.
std::vector<bool> kept_entries(const json &list, size_t count, const std::string &noun)
{
	if (!list.is_array())
		fail("'" + noun + "s' must be an array");

	int previous = -1;
	bool seen_new = false;
	std::vector<bool> kept(count, false);
	for (const json &entry : list) {
		if (!entry.is_object())
			fail("each entry of '" + noun + "s' must be an object");
		if (!has_source_index(entry)) {
			seen_new = true;
			continue;
		}
		if (seen_new)
			fail("new " + noun + "s must come after the existing ones");
		int idx = static_cast<int>(get_int(entry, "sourceIndex", -1));
		if (idx < 0 || idx >= static_cast<int>(count))
			fail(noun + " sourceIndex " + std::to_string(idx) + " out of range");
		if (idx <= previous)
			fail(noun + "s may not be reordered");
		previous = idx;
		kept[idx] = true;
	}
	return kept;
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
	const std::vector<bool> kept = kept_entries(list, d.cylinders.size(), "cylinder");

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
	const std::vector<bool> kept = kept_entries(list, d.weightsystems.size(), "weightsystem");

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

} // namespace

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
	auto whole = [&patch](const char *key, int &value, int max) {
		int64_t given = get_int(patch, key, value);
		// What is there already may be anything, and may be sent back.
		if (given != value && (given < 0 || given > max))
			fail(std::string("'") + key + "' must be from 0 to " + std::to_string(max));
		value = static_cast<int>(given);
	};
	whole("rating", d.rating, 5);
	whole("visibility", d.visibility, 5);
	whole("number", d.number, INT_MAX);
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

// Reads the patch argument shared by updateDive, previewDive and the shared dives.
const json &require_patch(const json &args)
{
	auto it = args.find("patch");
	if (it == args.end() || !it->is_object())
		fail("missing required object argument 'patch'");
	return *it;
}

namespace {

// What Command::EditDive does to one dive. True when its date changed: the tables
// then need sorting (sort_tables), once however many dives moved.
bool edit_dive(struct dive &d, const json &patch)
{
	timestamp_t was = d.when;
	apply_dive_patch(d, patch);

	if (patch.contains("siteUuid")) {
		uint32_t uuid = static_cast<uint32_t>(get_int(patch, "siteUuid", 0));
		unregister_dive_from_dive_site(&d);
		if (uuid)
			require_site(uuid).add_dive(&d);
	}

	// A new date moves the dive within the tables and nothing more. It stays in its
	// trip wherever the date falls, and keeps its number.
	if (d.when == was)
		return false;
	if (d.divetrip)
		d.divetrip->sort_dives();
	return true;
}

void sort_tables()
{
	divelog.dives.sort();
	divelog.trips.sort();
}

} // namespace

json update_dive(const json &args)
{
	struct dive &d = require_dive(static_cast<int>(require_int(args, "id")));
	if (edit_dive(d, require_patch(args)))
		sort_tables();
	return dive_to_json(d);
}

namespace {

struct row_edit {
	struct dive *target;
	const json *patch;
};

// What is one dive's alone in a log kept with care: its number, and each photo linked to
// it. Refuses a batch that would give either to a second dive.
void require_exclusive(const std::vector<row_edit> &edits)
{
	std::unordered_set<int> numbers;
	std::unordered_set<const struct dive *> renumbered;
	std::unordered_set<std::string> linked;
	for (const auto &d : divelog.dives) {
		for (const auto &pic : d->pictures)
			linked.insert(pic.filename);
	}
	for (const auto &[target, patch] : edits) {
		if (patch->contains("number")) {
			renumbered.insert(target);
			int number = static_cast<int>(get_int(*patch, "number", 0));
			if (number && !numbers.insert(number).second)
				fail("number " + std::to_string(number) + " is given twice");
		}
		if (patch->contains("media")) {
			for (const json &item : patch->at("media").at("add")) {
				if (!linked.insert(item.at("filename").get<std::string>()).second)
					fail("a photo is linked to a dive already");
			}
		}
	}
	for (const auto &d : divelog.dives) {
		if (!renumbered.count(d.get()) && numbers.count(d->number))
			fail("number " + std::to_string(d->number) + " is another dive's");
	}
}

} // namespace

// All of the edits or none: every patch is tried on a copy of its dive first, and what
// a dive refuses, it refuses there, before the log has changed.
//
// A row may say what its dive was when the edit was made up (`before`, a listDives row),
// and is refused if that has changed since. `exclusive`: see require_exclusive().
json update_dives(const json &args)
{
	auto rows = args.find("rows");
	if (rows == args.end() || !rows->is_array() || rows->empty())
		fail("missing required argument 'rows'");

	std::unordered_map<int, struct dive *> by_id;
	for (const auto &d : divelog.dives)
		by_id.emplace(d->id, d.get());

	std::vector<row_edit> edits;
	std::unordered_set<struct dive *> seen;
	for (const json &row : *rows) {
		const int id = static_cast<int>(require_int(row, "id"));
		auto it = by_id.find(id);
		if (it == by_id.end())
			fail("no dive with id " + std::to_string(id));
		struct dive &d = *it->second;
		if (!seen.insert(&d).second)
			fail("dive " + std::to_string(id) + " is in the batch twice");
		if (row.contains("before") && row["before"] != dive_summary_to_json(d))
			fail("dive " + std::to_string(id) + " has changed since");
		const json &patch = require_patch(row);
		struct dive copy = d;
		apply_dive_patch(copy, patch);
		if (uint32_t uuid = static_cast<uint32_t>(get_int(patch, "siteUuid", 0)))
			require_site(uuid);
		edits.push_back({ &d, &patch });
	}
	if (args.value("exclusive", false))
		require_exclusive(edits);

	bool moved = false;
	for (auto &[d, patch] : edits)
		moved |= edit_dive(*d, *patch);
	if (moved)
		sort_tables();

	json out = json::array();
	for (auto &[d, patch] : edits)
		out.push_back(dive_to_json(*d));
	return out;
}

namespace {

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

} // namespace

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

} // namespace ssrf
