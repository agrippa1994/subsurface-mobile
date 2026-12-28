// AI-generated (Claude)
#include "profile-plot.h"

#include "args.h"
#include "fnv1a.h"
#include "gradient-factors.h"
#include "restored.h"

#include "core/dive.h"
#include "core/divecomputer.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/event.h"
#include "core/pref.h"
#include "core/profile.h"
#include "core/sample.h"
#include "core/trip.h"

#include <cstdio>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace ssrf {

namespace {

// How long after a dive the core starts the next one with its nitrogen (init_decompression(),
// divelist.cpp).
constexpr int RESIDUAL_LIMIT_SEC = 48 * 60 * 60;

// A plot with the core's calculated NDL and TTS, which it leaves out unless told otherwise.
// The switch is a process-global the rest of the module expects to stay false.
plot_info calculated_plot(const struct dive &d, const struct divecomputer &dc)
{
	restored calculated(prefs.calcndltts);
	prefs.calcndltts = true;
	return create_plot_info_new(&d, &dc, nullptr);
}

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
int surface_interval_before(const struct dive &d)
{
	const struct dive *prev = nullptr;
	for (const auto &p : divelog.dives) {
		if (p.get() == &d || p->when >= d.when)
			continue;
		if (d.divetrip && p->divetrip != d.divetrip)
			continue;
		if (!prev || p->when > prev->when)
			prev = p.get();
	}
	if (!prev || prev->endtime() + RESIDUAL_LIMIT_SEC < d.when)
		return RESIDUAL_LIMIT_SEC;
	return static_cast<int>(d.when - prev->endtime());
}

} // namespace

json residual_interval(int surface_interval_sec)
{
	const bool loaded = surface_interval_sec >= 0 && surface_interval_sec < RESIDUAL_LIMIT_SEC;
	return loaded ? json(surface_interval_sec) : json(nullptr);
}

json get_profile(const json &args)
{
	const struct dive &d = require_dive(args);
	int dcIndex = get_int(args, "dcIndex", 0);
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
	plot_info pi = calculated_plot(d, *dc);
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
	const json interval = residual_interval(surface_interval_before(d));
	out["surfaceIntervalSec"] = interval;
	if (interval.is_null()) {
		out["fresh"] = nullptr;
		return out;
	}

	plot_info fresh = [&] {
		hidden_dives_scope hidden;
		return calculated_plot(d, *dc);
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
		fnv1a hash;
		auto add = [&hash](int64_t value) { hash.add(static_cast<uint64_t>(value)); };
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
		snprintf(text, sizeof(text), "%016llx", static_cast<unsigned long long>(hash.value()));
		out.push_back(json{ { "id", d->id }, { "hash", text } });
	}
	return out;
}

} // namespace ssrf
