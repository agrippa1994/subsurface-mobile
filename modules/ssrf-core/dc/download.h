// AI-generated (Claude)
//
// Downloading the dives of a dive computer, one download at a time. See call.h for the
// arguments and the events.
//
// Threads. Each download has a thread of its own, which opens the device, runs
// libdivecomputer and sends every event of the download. It touches nothing but its own
// Download object, the stream under it and, to send, the event sink: there is no logbook
// here and so no lock on one. What it has to know it asks for, and then it waits. The
// methods below are called on the JS thread. They only start the thread, leave an answer
// for it or set its stop flag, each under a mutex that is never held across an event, a
// wait for the radio or a call into libdivecomputer, so they return at once. The Bluetooth
// driver's thread meets the download's only in ble-stream.cpp.
#pragma once

#include "support.h"

namespace dc {

json download_start(const json &args);
json download_answer(const json &args);
json download_cancel(const json &args);

} // namespace dc
