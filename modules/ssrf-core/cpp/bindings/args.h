// AI-generated (Claude)
// Reading a method's JSON arguments, and finding what they name in the divelog.
// Everything here throws api_error (see fail) when the argument does not hold up.
#pragma once

#include "marshal.h"

#include "api-errors.h"

#include <cstdint>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace ssrf {

// The argument, or `fallback` when it is absent or null.
std::string get_string(const json &args, const char *key, const char *fallback = "");
bool get_bool(const json &args, const char *key, bool fallback);
int64_t get_int(const json &args, const char *key, int64_t fallback);
int64_t require_int(const json &args, const char *key);
// The same, refused outside of `min` to `max`. A fraction is rounded.
int get_int(const json &args, const char *key, int fallback, int min, int max);
int require_int(const json &args, const char *key, int min, int max);
// An array with something in it.
const json &require_array(const json &args, const char *key);

std::string temp_dir();
std::string read_file(const std::string &path);
void write_file(const std::string &path, const std::string &contents);
void write_file(const std::string &path, const std::vector<std::shared_ptr<const std::string>> &parts);
std::pair<std::string, std::string> read_source(const json &args);

struct dive &require_dive(int id);
struct dive_site &require_site(uint32_t uuid);
std::vector<struct dive *> require_dives(const json &args);

} // namespace ssrf
