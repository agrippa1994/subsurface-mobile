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
#include <optional>

namespace ssrf {

namespace {

// Nullopt when it is absent or null.
std::optional<int64_t> whole_number(const json &args, const char *key, int64_t min, int64_t max)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return std::nullopt;
	if (!it->is_number())
		fail(std::string("argument '") + key + "' must be a number");
	const double value = it->get<double>();
	if (!std::isfinite(value) || value < static_cast<double>(min) || value > static_cast<double>(max))
		fail(std::string("argument '") + key + "' must be between " + std::to_string(min) + " and " +
		     std::to_string(max));
	return std::llround(value);
}

} // namespace

std::string get_string(const json &args, const char *key, const char *fallback)
{
	auto it = args.find(key);
	if (it == args.end() || it->is_null())
		return fallback;
	if (!it->is_string())
		fail(std::string("argument '") + key + "' must be a string");
	return it->get<std::string>();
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
	return static_cast<int>(whole_number(args, key, min, max).value_or(fallback));
}

int64_t get_when(const json &args, const char *key)
{
	constexpr int64_t END_OF_9999 = 253402300799;
	return whole_number(args, key, 0, END_OF_9999).value_or(0);
}

uint32_t get_uuid(const json &args, const char *key)
{
	return static_cast<uint32_t>(whole_number(args, key, 0, UINT32_MAX).value_or(0));
}

std::string require_string(const json &args, const char *key)
{
	std::string value = get_string(args, key);
	if (value.empty())
		fail(std::string("missing required argument '") + key + "'");
	return value;
}

int require_int(const json &args, const char *key, int min, int max)
{
	const std::optional<int64_t> value = whole_number(args, key, min, max);
	if (!value)
		fail(std::string("missing required numeric argument '") + key + "'");
	return static_cast<int>(*value);
}

const json &require_array(const json &args, const char *key)
{
	auto it = args.find(key);
	if (it == args.end() || !it->is_array() || it->empty())
		fail(std::string("argument '") + key + "' must be a non-empty array");
	return *it;
}

void overwrite(const json &patch, const char *key, std::string &value)
{
	if (patch.contains(key))
		value = get_string(patch, key);
}

void overwrite(const json &patch, const char *key, int &value)
{
	if (patch.contains(key))
		value = get_int(patch, key, 0);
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

namespace {

// Never call divelog.dives.get_by_uniq_id() with an id that might not exist:
// in a DEBUG build (core/divelist.cpp:757-765) it reports the id and then calls
// exit(1), which takes the whole app down. Ids are process-local and are
// reassigned on every load, so a screen holding a stale one is normal - it has
// to come back as an error, not as a terminated process. The lookup is the same
// linear scan the core does, so nothing is lost by doing it here.
struct dive &find_dive(int64_t id)
{
	auto it = std::find_if(divelog.dives.begin(), divelog.dives.end(),
			       [id](const auto &d) { return d->id == id; });
	if (it == divelog.dives.end())
		fail("no dive with id " + std::to_string(id));
	return **it;
}

} // namespace

struct dive &require_dive(const json &args)
{
	return find_dive(require_int(args, "id"));
}

// Resolved in full before the caller changes anything, so a stale id fails the call
// without a part of the selection having moved.
std::vector<struct dive *> require_dives(const json &args)
{
	std::vector<struct dive *> dives;
	for (const auto &id : require_array(args, "diveIds")) {
		if (!id.is_number_integer())
			fail("'diveIds' must hold integers");
		struct dive *d = &find_dive(id.get<int64_t>());
		if (std::find(dives.begin(), dives.end(), d) == dives.end())
			dives.push_back(d);
	}
	std::sort(dives.begin(), dives.end(),
		  [](const struct dive *a, const struct dive *b) { return comp_dives(*a, *b) < 0; });
	return dives;
}

struct dive_site *get_site(const json &args, const char *key)
{
	const uint32_t uuid = get_uuid(args, key);
	if (!uuid)
		return nullptr;
	struct dive_site *site = divelog.sites.get_by_uuid(uuid);
	if (!site)
		fail("no dive site with uuid " + std::to_string(uuid));
	return site;
}

struct dive_site &require_site(const json &args, const char *key)
{
	struct dive_site *site = get_site(args, key);
	if (!site)
		fail(std::string("missing required argument '") + key + "'");
	return *site;
}

} // namespace ssrf
