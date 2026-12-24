// AI-generated (Claude)
// Which of the GATT services and characteristics of a dive computer carry its data. The
// Bluetooth SIG has no standard for that, so this is a table of what the vendors use, the
// same as upstream's (core/qt-ble.cpp), and rules for the computers it does not have.
#pragma once

#include "gatt-driver.h"

#include <string>
#include <vector>

namespace ssrf::ble {

// The known serial services, most specific first (the same list as qt-ble.cpp).
std::vector<std::string> serial_service_uuids();

// Picks the service that carries the serial data out of everything the device
// exposes, or null if there is none. Exposed for the tests: getting this wrong is
// how "Unable to open" happens on a dive computer nobody here owns.
const Service *select_serial_service(const std::vector<Service> &services);

// What a characteristic of that service is good for.
bool is_write_characteristic(const Characteristic &c);
bool is_read_characteristic(const Characteristic &c);
bool is_notify_characteristic(const Characteristic &c);

} // namespace ssrf::ble
