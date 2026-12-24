// AI-generated (Claude)
#include "import.h"

#include "args.h"
#include "download.h"
#include "suunto-xml.h"
#include "zip-reader.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesitetable.h"
#include "core/parse.h"
#include "core/trip.h"
#include "core/xmlparams.h"

#include <sqlite3.h>
#include <cctype>
#include <cstdio>
#include <string>
#include <vector>

// core/file.h declares the format importers inside `#if !defined
// (SUBSURFACE_MOBILE)`, and this build defines that macro to keep the
// desktop-only code paths out of the core. The Suunto JSON importer is
// nevertheless compiled here (see core-subset.mjs), so its prototype is
// repeated rather than the guard weakened.
extern int suunto_json_import(const std::string &buffer, const std::string &fit_buffer, struct divelog *log);

namespace ssrf {

namespace {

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

} // namespace

// Merges an already parsed import log into the module's divelog and reports the
// same counts the UI shows. `imported` is what the parser produced; a dive the
// core recognized as one it already has is merged in place, so it does not move
// the total - which is what makes "import the same file twice" a no-op.
json merge_import_log(struct divelog &log, int imported, int failed, int flags)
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
	divelog.autogroup = false;
	// Consumes `log`.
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

namespace {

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

} // namespace

// One entry point for every format the app accepts.
json import_file(const json &args, edit_step &)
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
	return merge_import_log(log, imported, failed, import_flags::merge_all_trips);
}

json accept_download(const json &args, edit_step &)
{
	return dc_download_accept(args, [](struct divelog &log, int imported) {
		// What the legacy app passes (DiveImportedModel::recordDives): the dive
		// computer knows better than the log, and a dive that overlaps an
		// existing one is the same dive.
		return merge_import_log(log, imported, 0, import_flags::prefer_imported | import_flags::is_downloaded);
	});
}

} // namespace ssrf
