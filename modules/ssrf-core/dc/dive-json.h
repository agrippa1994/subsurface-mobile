// AI-generated (Claude)
//
// All that libdivecomputer's parser says of a dive and the app reads, as JSON:
//
//   fingerprint          hex
//   parserError          there is no parser for it: why. Then there is nothing else.
//   datetime             [year, month, day, hour, minute, second, UTC offset in s or null]
//   divetime, maxdepth   s, m
//   temperatureSurface, temperatureMaximum, temperatureMinimum    degrees C
//   gases                [[oxygen, helium, usage] or null, ..]    fractions, dc_usage_t
//   salinity             [dc_water_t, density]
//   atmospheric          bar
//   location             [latitude, longitude]
//   strings              [[description, value], ..]
//   divemode             dc_divemode_t
//   tanks                [[gas mix or -1, type, volume, work pressure, begin, end, usage] or null, ..]
//   samples, eventNames  see below
//   failed               { key: why }, of the fields whose parsing failed
//
// A field the dive computer does not have is left out. If one has failed there are no
// samples, as the dive is given up.
//
// `samples` is one array of numbers, which is what stays small and quick to read: the
// dc_sample_type_t of each value the parser reports, in its order, and then
//   TIME ms | DEPTH m | PRESSURE tank, bar | TEMPERATURE C | RBT min | HEARTBEAT bpm
//   EVENT type, time, flags, value, index of its name in `eventNames` or -1
//   BEARING deg | SETPOINT bar | PPO2 sensor or -1, bar | CNS fraction
//   DECO type, time, depth, tts | GASMIX index or -1 | TTS s | LOCATION latitude, longitude
// A number that is none (NaN, infinity) is null.
#pragma once

#include "support.h"

#include <libdivecomputer/parser.h>

namespace dc {

json dive_json(dc_parser_t *parser);

} // namespace dc
