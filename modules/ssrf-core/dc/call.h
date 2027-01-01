// AI-generated (Claude)
//
// The native side of the dive computer download: libdivecomputer, Bluetooth and the
// thread that joins them. It knows nothing of a logbook. What a dive means, which dives
// are known already and what is kept is decided in TypeScript (src/core/libdivecomputer.ts
// and src/core/api/download.ts), which drives this through the one function below.
//
// Methods, their arguments and what they answer:
//   listComputers   {}                          [{ vendor, products: [..] }]
//   detect          { name }                    { vendor, product } or null
//   scanStart       { knownAddresses? }         {}
//   scanStop        {}                          {}
//   scanStatus      {}                          { adapter, scanning, available, devices }
//   downloadStart   { id, vendor, product, address, btName?, syncTime?, logPath? }   {}
//   downloadAnswer  { id, question, more? , fingerprint? }   {}
//   downloadCancel  {}                          {}
//
// Events of a download, each with "type": "dc" and the "id" it was started with:
//   { kind: "progress", fraction, text? }       text only if there is a new one
//   { kind: "error", text }                     what went wrong, for the user
//   { kind: "devinfo", question, vendor, product, firmware, serial }
//       waits for the answer { fingerprint }: hex, "" to start from the newest dive
//   { kind: "dive", question, fingerprint, .. } see dive-json.h
//       waits for the answer { more }: whether to go on to the next dive
//   { kind: "done", state, error, fraction, connected }     the last one
// and of a scan: { type: "ble", adapter } and { type: "ble", device }.
#pragma once

#include <string>

namespace dc {

// Runs a method and replies { "ok": true, "result": .. } or { "ok": false, "error": .. }.
// Never throws and never waits for the download or the radio. From any thread.
std::string call(const std::string &method, const std::string &args_json);

// Where the events go, one JSON object at a time. Called from the download thread and the
// Bluetooth driver's. Set once by the platform glue, before the first call.
using event_sink = void (*)(const std::string &json);
void set_event_sink(event_sink sink);

} // namespace dc
