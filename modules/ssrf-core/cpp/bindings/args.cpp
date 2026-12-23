// AI-generated (Claude)
#include "args.h"

#include "base64.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"
#include "core/divesite.h"
#include "core/divesitetable.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace ssrf {

std::string get_string(const json &args, const char *key, const char *fallback)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_string())
		fail(std::string("argument '") + key + "' must be a string");
	return it->get<std::string>();
}

int64_t get_int(const json &args, const char *key, int64_t fallback)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_number())
		fail(std::string("argument '") + key + "' must be a number");
	return it->get<int64_t>();
}

int64_t require_int(const json &args, const char *key)
{
	auto it = args.find(key);
	if (it == args.end() || !it->is_number())
		fail(std::string("missing required numeric argument '") + key + "'");
	return it->get<int64_t>();
}

bool get_bool(const json &args, const char *key, bool fallback)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_boolean())
		fail(std::string("argument '") + key + "' must be a boolean");
	return it->get<bool>();
}

int get_int(const json &args, const char *key, int fallback, int min, int max)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_number())
		fail(std::string("argument '") + key + "' must be a number");
	const double value = it->get<double>();
	if (!std::isfinite(value) || value < min || value > max)
		fail(std::string("argument '") + key + "' must be between " + std::to_string(min) + " and " +
		     std::to_string(max));
	return static_cast<int>(std::lround(value));
}

int require_int(const json &args, const char *key, int min, int max)
{
	if (!args.contains(key))
		fail(std::string("missing required numeric argument '") + key + "'");
	return get_int(args, key, 0, min, max);
}

const json &require_array(const json &args, const char *key)
{
	auto it = args.find(key);
	if (it == args.end() || !it->is_array() || it->empty())
		fail(std::string("argument '") + key + "' must be a non-empty array");
	return *it;
}

std::string temp_dir()
{
	const char *tmp = getenv("TMPDIR");
	return tmp && *tmp ? std::string(tmp) : std::string("/tmp");
}

std::string read_file(const std::string &path)
{
	FILE *f = fopen(path.c_str(), "rb");
	if (!f)
		fail("cannot open " + path);
	std::string contents;
	char buffer[64 * 1024];
	size_t got;
	while ((got = fread(buffer, 1, sizeof(buffer), f)) > 0)
		contents.append(buffer, got);
	fclose(f);
	return contents;
}

void write_file(const std::string &path, const std::string &contents)
{
	write_file(path, { std::make_shared<const std::string>(contents) });
}

void write_file(const std::string &path, const std::vector<std::shared_ptr<const std::string>> &parts)
{
	FILE *f = fopen(path.c_str(), "wb");
	if (!f)
		fail("cannot write " + path);
	bool complete = true;
	for (const auto &part : parts)
		complete = complete && fwrite(part->data(), 1, part->size(), f) == part->size();
	int err = fclose(f);
	if (!complete || err)
		fail("short write to " + path);
}

// Accepts either { "path": ... } or { "base64": ... }; the latter is how an
// ArrayBuffer crosses the JSI boundary. Returns the bytes plus a name to report
// in parse errors.
std::pair<std::string, std::string> read_source(const json &args)
{
	std::string path = get_string(args, "path");
	if (!path.empty())
		return { read_file(path), path };
	auto it = args.find("base64");
	if (it == args.end() || !it->is_string())
		fail("expected either 'path' or 'base64'");
	return { base64_decode(it->get<std::string>()), "<buffer>" };
}

// Never call divelog.dives.get_by_uniq_id() with an id that might not exist:
// in a DEBUG build (core/divelist.cpp:757-765) it reports the id and then calls
// exit(1), which takes the whole app down. Ids are process-local and are
// reassigned on every load, so a screen holding a stale one is normal - it has
// to come back as an error, not as a terminated process. The lookup is the same
// linear scan the core does, so nothing is lost by doing it here.
struct dive &require_dive(int id)
{
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	if (it == divelog.dives.end())
		fail("no dive with id " + std::to_string(id));
	return **it;
}

struct dive_site &require_site(uint32_t uuid)
{
	struct dive_site *ds = divelog.sites.get_by_uuid(uuid);
	if (!ds)
		fail("no dive site with uuid " + std::to_string(uuid));
	return *ds;
}

// The dives named by args.diveIds, in the order of the dive table (oldest
// first). Resolved in full before the caller changes anything, so a stale id
// fails the call without a part of the selection having moved.
std::vector<struct dive *> require_dives(const json &args)
{
	if (!args.contains("diveIds") || !args["diveIds"].is_array() || args["diveIds"].empty())
		fail("missing required argument 'diveIds'");
	std::vector<struct dive *> dives;
	for (const auto &id : args["diveIds"]) {
		if (!id.is_number_integer())
			fail("'diveIds' must hold integers");
		struct dive *d = &require_dive(id.get<int>());
		if (std::find(dives.begin(), dives.end(), d) == dives.end())
			dives.push_back(d);
	}
	std::sort(dives.begin(), dives.end(),
		  [](const struct dive *a, const struct dive *b) { return comp_dives(*a, *b) < 0; });
	return dives;
}

} // namespace ssrf
