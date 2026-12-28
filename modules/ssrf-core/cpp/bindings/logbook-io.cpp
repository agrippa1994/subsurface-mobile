// AI-generated (Claude)
#include "logbook-io.h"

#include "args.h"
#include "history.h"

#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"
#include "core/parse.h"
#include "core/trip.h"
#include "core/xmlparams.h"
#include "selection.h"

#include <cstdio>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace ssrf {

// Autogrouping is off in this app, always: a trip exists because a file says it
// does, never because two dives happen to fall within TRIP_THRESHOLD (three
// days, core/trip.cpp) of each other. There is no UI to turn it on or off, so
// the only way it could ever be on is by accident - and it is easy to have by
// accident, because `<autogroup state='1'/>` in any file ever loaded latches the
// flag on: parse-xml.cpp only ever sets it to true, and divelog::clear() does
// not reset it. Clearing it after every parse, before any post-processing, is
// what keeps "the file had no trips" and "the app shows no trips" the same
// statement.
bool parse_xml(const std::string &name, const std::string &xml, struct divelog &log)
{
	struct xml_params params;
	const int error = parse_xml_buffer(name.c_str(), xml.c_str(), static_cast<int>(xml.size()), &log, &params);
	log.autogroup = false;
	return !error;
}

namespace {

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
	// "the module holds no dives": the app then shows an error rather than dives the
	// module no longer has.
	divelog.clear();
	if (contents.empty())
		fail("empty logbook: " + name);

	if (!parse_xml(name, contents, divelog))
		fail("failed to parse " + name);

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

// `original`, the bytes the log was read from, is written as it is. While `replacing`, the
// history is still of the log that was there before.
json write_logbook(const std::string &path, const std::string *original, bool replacing)
{
	// Atomic: serialize to a sibling temp file, then rename over the target, so
	// a crash mid-write can never truncate the logbook. rename(2) is atomic
	// within a filesystem and the temp file is deliberately a sibling.
	std::string tmp = path + ".tmp";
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

} // namespace

json load_from_xml(const json &args)
{
	auto [contents, name] = read_source(args);
	return parse_logbook(contents, name);
}

json save_to_xml(const json &args)
{
	return write_logbook(require_string(args, "path"), nullptr, false);
}

// Under the core lock, retain the previous object graph (including IDs) until
// the candidate has parsed and its sibling temp file has been renamed.
json replace_logbook(const json &args)
{
	const std::string source = require_string(args, "source");
	const std::string path = require_string(args, "path");
	const bool preserve = get_bool(args, "preserveBytes", false);
	// process_loaded_dives changes the global selection outside the divelog.
	const auto selection = getDiveSelection();
	auto previous = std::move(divelog);
	try {
		auto bytes = read_file(source);
		auto result = parse_logbook(bytes, source);
		write_logbook(path, preserve ? &bytes : nullptr, true);
		return result;
	} catch (...) {
		divelog = std::move(previous);
		// Moving back already restores the individual flags (also used by stats).
		current_dive = selection.empty() ? nullptr : selection.front();
		amount_selected = static_cast<int>(selection.size());
		throw;
	}
}

json clear_logbook(const json &)
{
	divelog.clear();
	return json::object();
}

} // namespace ssrf
