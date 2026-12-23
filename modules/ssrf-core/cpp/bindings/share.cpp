// AI-generated (Claude)
// The file is an ordinary SSRF logbook of one dive and its site, so desktop Subsurface
// opens it. An attribute on the root, which the parser ignores, tells the app that it is
// a dive someone shared rather than a logbook.
#include "share.h"

#include "args.h"
#include "dive-edit.h"
#include "text-fold.h"

#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/membuffer.h"
#include "core/parse.h"
#include "core/tag.h"
#include "core/trip.h"
#include "core/units.h"
#include "core/xmlparams.h"

#include <algorithm>
#include <memory>
#include <regex>
#include <string>
#include <utility>

// Made non-static by patch 0013.
extern void save_one_dive_site(struct membuffer *b, const struct dive_site &ds, bool anonymize);

namespace ssrf {

namespace {

constexpr const char *MARKER = "shared='dive'";

// Two sites of one name this close are one site, whatever else was noted about them.
constexpr unsigned int SAME_SITE_METERS = 1000;

// `ssi` says the dive is in the sender's SSI logbook (src/models/ssi/tag.ts), and
// `gear:<uuid>` names an item of the sender's inventory (src/models/gear.ts). Any other
// tag is the diver's, `gear:rental` too. tests/shared-dive.test.ts holds this to those files.
bool is_senders_own(const std::string &tag)
{
	static const std::regex own("ssi|gear:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}",
				    std::regex::ECMAScript | std::regex::icase);
	return std::regex_match(tag, own);
}

// Takes off the dive what only means something in the logbook it comes from. Done on the
// way out, so that it does not leave the phone, and on the way in, whoever wrote the file.
void strip(struct dive &d)
{
	d.number = 0;
	d.notrip = false;
	d.pictures.clear();
	d.tags.erase(std::remove_if(d.tags.begin(), d.tags.end(),
				    [](const divetag *tag) { return is_senders_own(tag->name); }),
		     d.tags.end());
}

bool is_shared_dive(const std::string &contents)
{
	const size_t root = contents.find("<divelog");
	if (root == std::string::npos || root > 1024)
		return false;
	return contents.substr(root, contents.find('>', root) - root).find(MARKER) != std::string::npos;
}

struct shared_dive {
	struct divelog log;
	struct dive *dive = nullptr;
	// The site in this logbook that the dive's is, if there is one.
	struct dive_site *known_site = nullptr;
};

struct dive_site *find_known_site(const struct dive_site &site)
{
	if (struct dive_site *same = divelog.sites.get_same(site))
		return same;
	if (site.name.empty())
		return nullptr;
	for (const auto &ds : divelog.sites) {
		if (!contains_ignoring_case(ds->name, site.name) || !contains_ignoring_case(site.name, ds->name))
			continue;
		if (!ds->has_gps_location() || !site.has_gps_location() ||
		    get_distance(ds->location, site.location) <= SAME_SITE_METERS)
			return ds.get();
	}
	return nullptr;
}

// Comes out the same each time for one file and one logbook, which is what lets a patch
// made against the reply of readSharedDive be applied by addSharedDive.
shared_dive parse_shared_dive(const std::string &contents, const std::string &name)
{
	shared_dive out;
	struct xml_params params;
	if (parse_xml_buffer(name.c_str(), contents.c_str(), static_cast<int>(contents.size()), &out.log, &params))
		fail("failed to parse " + name);
	if (out.log.dives.size() != 1)
		fail("not one dive in " + name);

	struct dive &d = *out.log.dives[0];
	unregister_dive_from_trip(&d);
	strip(d);
	int last = 0;
	for (const auto &other : divelog.dives)
		last = std::max(last, other->number);
	d.number = last + 1;

	if (d.dive_site) {
		out.known_site = find_known_site(*d.dive_site);
		// A uuid is often made from the name alone, so another site can have it. Told
		// apart here, as register_site() would, so that it never names the wrong one.
		while (!out.known_site && (d.dive_site->uuid == 0 || divelog.sites.get_by_uuid(d.dive_site->uuid)))
			++d.dive_site->uuid;
	}
	divelog.dives.update_cylinder_related_info(d);
	out.dive = &d;
	return out;
}

json shared_dive_to_json(const shared_dive &shared, const struct dive &d)
{
	json out = dive_to_json(d);
	if (shared.known_site) {
		out["siteUuid"] = shared.known_site->uuid;
		out["siteName"] = shared.known_site->name;
	}
	return out;
}

bool overlap(const struct dive &a, const struct dive &b)
{
	return a.when == b.when || (a.when < b.endtime() && b.when < a.endtime());
}

} // namespace

json export_shared_dive(const json &args)
{
	const struct dive &original = require_dive(static_cast<int>(require_int(args, "id")));
	std::string path = get_string(args, "path");
	if (path.empty())
		fail("missing required argument 'path'");

	struct dive copy = original;
	strip(copy);
	// Nor does a logbook keep a site that says nothing.
	if (copy.dive_site && copy.dive_site->is_empty())
		copy.dive_site = nullptr;

	// Without the settings of a whole logbook, which hold the fingerprints of the sender's
	// dive computers.
	membuffer buf;
	put_format(&buf, "<divelog program='subsurface' version='3' %s>\n<divesites>\n", MARKER);
	if (copy.dive_site)
		save_one_dive_site(&buf, *copy.dive_site, false);
	put_string(&buf, "</divesites>\n<dives>\n");
	save_one_dive_to_mb(&buf, copy, false);
	put_string(&buf, "</dives>\n</divelog>\n");
	write_file(path, std::string(buf.buffer, buf.len));
	return json{ { "path", path } };
}

json read_shared_dive(const json &args)
{
	auto [contents, name] = read_source(args);
	if (!is_shared_dive(contents))
		return nullptr;
	shared_dive shared = parse_shared_dive(contents, name);

	json overlaps = json::array();
	for (const auto &d : divelog.dives) {
		if (overlap(*d, *shared.dive))
			overlaps.push_back(dive_summary_to_json(*d));
	}
	return json{
		{ "dive", shared_dive_to_json(shared, *shared.dive) },
		{ "overlaps", std::move(overlaps) },
	};
}

// The dive as add_shared_dive would add it. As with preview_dive, `siteUuid` is ignored.
json preview_shared_dive(const json &args)
{
	auto [contents, name] = read_source(args);
	shared_dive shared = parse_shared_dive(contents, name);
	apply_dive_patch(*shared.dive, require_patch(args));
	divelog.dives.update_cylinder_related_info(*shared.dive);
	return shared_dive_to_json(shared, *shared.dive);
}

namespace {

// The site the dive goes to in this logbook. `own` is the one it came with, if any, and is
// moved into the logbook if it is new here.
struct dive_site *settle_site(shared_dive &shared, struct dive_site *own, const json &patch)
{
	if (patch.contains("siteUuid")) {
		const uint32_t uuid = static_cast<uint32_t>(get_int(patch, "siteUuid", 0));
		return uuid ? &require_site(uuid) : nullptr;
	}
	if (shared.known_site)
		return shared.known_site;
	if (!own || own->is_empty())
		return nullptr;
	// The plain pull: the sorted one searches by uuid, which parse_shared_dive() may have
	// changed.
	return divelog.sites.register_site(shared.log.sites.owning_table<dive_site>::pull(own).ptr).ptr;
}

} // namespace

// Never merged into a dive that is there, unlike an import: the diver was asked.
json add_shared_dive(const json &args)
{
	auto [contents, name] = read_source(args);
	const json &patch = require_patch(args);
	shared_dive shared = parse_shared_dive(contents, name);
	apply_dive_patch(*shared.dive, patch);

	// The last that can be refused, and before anything else is in the logbook.
	struct dive_site *site = settle_site(shared, unregister_dive_from_dive_site(shared.dive), patch);
	auto [owned, idx] = shared.log.dives.pull(shared.dive);
	struct dive *added = divelog.dives.register_dive(std::move(owned));
	if (site)
		site->add_dive(added);
	return dive_to_json(*added);
}

} // namespace ssrf
