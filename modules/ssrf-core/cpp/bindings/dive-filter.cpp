// AI-generated (Claude)
#include "dive-filter.h"

#include "args.h"
#include "text-fold.h"

#include "core/dive.h"
#include "core/divesite.h"
#include "core/subsurface-time.h"
#include "core/tag.h"
#include "core/trip.h"

#include <algorithm>
#include <ctime>

namespace ssrf {

namespace {

const json &filter_argument(const json &args)
{
	static const json everything = json::object();
	auto it = args.find("filter");
	return it != args.end() && it->is_object() ? *it : everything;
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

// `recentMonths` (1, 3, 6 or 12 in the app) is the legacy summary's period.
timestamp_t recent_period_start(const json &filter)
{
	const int months = get_int(filter, "recentMonths", 0, 0, 1200);
	return months ? months_before(months, get_int(filter, "nowWhen", 0)) : 0;
}

} // namespace

dive_filter::dive_filter(const json &args)
{
	const json &filter = filter_argument(args);
	from = get_int(filter, "fromWhen", 0);
	to = get_int(filter, "toWhen", 0);
	recent_start = recent_period_start(filter);
	site = static_cast<uint32_t>(get_int(filter, "siteUuid", 0));
	trip = static_cast<int>(get_int(filter, "tripId", 0));
	min_depth = get_int(filter, "minDepthMm", 0);
	max_depth = get_int(filter, "maxDepthMm", 0);
	tag = get_string(filter, "tag");
	buddy = get_string(filter, "buddy");
	include_invalid = get_bool(filter, "includeInvalid", false);
	exclude_planned = get_bool(filter, "excludePlanned", false);
}

bool dive_filter::matches(const struct dive &d) const
{
	if ((d.invalid && !include_invalid) || (exclude_planned && d.is_planned()))
		return false;
	// Strictly after the start of a recent period, as in the legacy summary.
	if ((from && d.when < from) || (to && d.when > to) || (recent_start && d.when <= recent_start))
		return false;
	if (site && (!d.dive_site || d.dive_site->uuid != site))
		return false;
	if (trip && (!d.divetrip || d.divetrip->id != trip))
		return false;
	if ((min_depth && d.maxdepth.mm < min_depth) || (max_depth && d.maxdepth.mm > max_depth))
		return false;
	if (!contains_ignoring_case(d.buddy, buddy) && !contains_ignoring_case(d.diveguide, buddy))
		return false;
	return tag.empty() || std::any_of(d.tags.begin(), d.tags.end(), [this](const divetag *t) {
		       return t && contains_ignoring_case(t->name, tag);
	       });
}

} // namespace ssrf
