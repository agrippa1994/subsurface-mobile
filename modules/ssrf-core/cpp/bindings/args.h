// AI-generated (Claude)
// Reading a method's JSON arguments, and finding what they name in the divelog.
// Everything here throws api_error (see fail) when the argument does not hold up.
#pragma once

#include "marshal.h"

#include "api-errors.h"

#include <climits>
#include <cstdint>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace ssrf {

// The argument, or `fallback` when it is absent or null.
std::string get_string(const json &args, const char *key, const char *fallback = "");
bool get_bool(const json &args, const char *key, bool fallback);
// Refused outside of `min` to `max`, and never cut to size. A fraction is rounded.
int get_int(const json &args, const char *key, int fallback, int min = INT_MIN, int max = INT_MAX);
// Seconds since 1970, which an int runs out of in 2038. 0 when it is absent or null.
int64_t get_when(const json &args, const char *key);
// What the core names a site by. 0 names none.
uint32_t get_uuid(const json &args, const char *key);

// The argument, which has to be there, and has to have something in it.
std::string require_string(const json &args, const char *key);
int require_int(const json &args, const char *key, int min = INT_MIN, int max = INT_MAX);
const json &require_array(const json &args, const char *key);

// A partial update: overwrites `value` if `patch` mentions the field. Null empties it.
void overwrite(const json &patch, const char *key, std::string &value);
void overwrite(const json &patch, const char *key, int &value);

std::string temp_dir();
std::string read_file(const std::string &path);
void write_file(const std::string &path, const std::string &contents);
void write_file(const std::string &path, const std::vector<std::shared_ptr<const std::string>> &parts);
std::pair<std::string, std::string> read_source(const json &args);

// The dive `id` names.
struct dive &require_dive(const json &args);
// The dives `diveIds` names, in the order of the dive table (oldest first).
std::vector<struct dive *> require_dives(const json &args);
// The site the argument names. Null if it names none, being absent, null or 0.
struct dive_site *get_site(const json &args, const char *key);
struct dive_site &require_site(const json &args, const char *key);

} // namespace ssrf
