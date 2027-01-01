// AI-generated (Claude)
// What the files of this directory share.
#pragma once

#include <libdivecomputer/common.h>
#include <nlohmann/json.hpp>

#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

namespace dc {

using json = nlohmann::json;

// What a method throws to answer { ok: false, error: <message> }.
[[noreturn]] void fail(const std::string &message);

std::string get_string(const json &args, const char *key);
std::string require_string(const json &args, const char *key);
bool get_bool(const json &args, const char *key);

// A name or a string of a dive computer need not be UTF-8: what is not is replaced.
std::string dump(const json &value);

// Sends an event to the app, see set_event_sink().
void emit(const json &event);

std::string format(const char *fmt, ...) __attribute__((format(printf, 1, 2)));

std::string to_hex(const unsigned char *data, size_t size);
std::vector<unsigned char> from_hex(const std::string &hex);

// The words of libdivecomputer's examples/common.c.
const char *status_text(dc_status_t status);

} // namespace dc
