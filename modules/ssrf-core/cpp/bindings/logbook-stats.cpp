// AI-generated (Claude)
#include "logbook-stats.h"

#include "args.h"
#include "stats-chart.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/statistics.h"
#include "core/subsurface-time.h"
#include "core/tag.h"
#include "core/trip.h"

#include <algorithm>
#include <cctype>
#include <ctime>
#include <string>
#include <vector>

namespace ssrf {

namespace {

bool contains_ci(const std::string &haystack, const std::string &needle)
{
	if (needle.empty())
		return true;
	auto it = std::search(haystack.begin(), haystack.end(), needle.begin(), needle.end(),
			      [](unsigned char a, unsigned char b) { return std::tolower(a) == std::tolower(b); });
	return it != haystack.end();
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

} // namespace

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

} // namespace ssrf
