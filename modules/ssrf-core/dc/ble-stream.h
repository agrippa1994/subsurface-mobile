// AI-generated (Claude)
// A libdivecomputer iostream over Bluetooth LE.
#pragma once

#include <libdivecomputer/context.h>
#include <libdivecomputer/iostream.h>

#include <cstdio>
#include <functional>
#include <string>

namespace dc::ble {

struct stream_options {
	std::string address;
	// Of the dive computer. Heinrichs Weikamp's need a protocol of their own.
	std::string vendor;
	// The advertised name; a few backends derive something from it.
	std::string bt_name;
	// The file libdivecomputer logs into, or null.
	FILE *logfile = nullptr;
	// Whether the download is to end now, and where to say what went wrong. Both are
	// called from the download thread only.
	std::function<bool()> stopping;
	std::function<void(const std::string &)> report_error;
};

// Connects, finds the serial service and subscribes to it. Blocks until that has worked
// or failed.
dc_status_t open_stream(dc_iostream_t **iostream, dc_context_t *context, const stream_options &options);

} // namespace dc::ble
