// AI-generated (Claude)
#include "csv-export.h"

#include "args.h"
#include "gradient-factors.h"

#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/membuffer.h"
#include "core/save-profiledata.h"
#include "core/units.h"
#include "core/xmlparams.h"

#include <string>
#include <utility>

// Made non-static by patches/0011 and 0012: the export runs the stylesheet itself, since
// every quantity has a unit of its own here.
extern void save_dives_buffer(struct membuffer *b, bool select_only, bool anonymize);
extern std::pair<int, std::string> transform_xslt(const char *filename, struct membuffer &buf,
						  struct xml_params *params, const char *export_xslt);

namespace ssrf {

// All three formats are the core's own writers, which only know how to export "the selected
// dives", so the selection is set to exactly this dive first (see get_statistics for why
// that needs no undo):
//
//  - "details": the samples as downloaded from the dive computer, through the
//    desktop's xml2detailscsv.xslt.
//  - "summary": one row of dive information, no profile, xml2summarycsv.xslt.
//  - "profile": the computed profile panel data, save-profiledata.cpp. That
//    plots the dive, so it takes the same gradient factors as getProfile, and always
//    writes the core's raw integer units.
//
// `units` names the unit of each quantity, as the screens show them, metric where it does
// not. The patched stylesheets take one switch per quantity (patches/xslt-0001).
json export_dive_csv(const json &args)
{
	struct dive &target = require_dive(static_cast<int>(require_int(args, "id")));
	std::string path = get_string(args, "path");
	if (path.empty())
		fail("missing required argument 'path'");
	std::string format = get_string(args, "format", "details");
	auto given = args.find("units");
	const struct units chosen = given != args.end() ? units_from_json(*given, SI_units) : SI_units;

	for (auto &d : divelog.dives)
		d->selected = d.get() == &target;

	if (format == "profile") {
		apply_gradient_factors(args);
		if (save_profiledata(path.c_str(), true))
			fail("failed to write " + path);
	} else if (format == "details" || format == "summary") {
		const char *stylesheet = format == "details" ? "xml2detailscsv.xslt" : "xml2summarycsv.xslt";
		membuffer buf;
		xml_params params;
		save_dives_buffer(&buf, true, false);
		xml_params_add_int(&params, "units", 0);
		xml_params_add_int(&params, "unitsDepth", chosen.length == units::FEET);
		xml_params_add_int(&params, "unitsPressure", chosen.pressure == units::PSI);
		xml_params_add_int(&params, "unitsVolume", chosen.volume == units::CUFT);
		xml_params_add_int(&params, "unitsTemperature", chosen.temperature == units::FAHRENHEIT);
		xml_params_add_int(&params, "unitsWeight", chosen.weight == units::LBS);
		auto [error, message] = transform_xslt(path.c_str(), buf, &params, stylesheet);
		if (error)
			fail(message.empty() ? "failed to write " + path : message);
	} else {
		fail("unknown CSV format '" + format + "'");
	}

	return json{ { "path", path }, { "format", format } };
}

} // namespace ssrf
