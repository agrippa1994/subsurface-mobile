// AI-generated (Claude)
#include "gatt-services.h"

#include <algorithm>
#include <cctype>
#include <iterator>

namespace ssrf::ble {

namespace {

const std::string BASE_UUID_SUFFIX = "-0000-1000-8000-00805f9b34fb";

// Same order as serial_service_uuids in core/qt-ble.cpp: first match wins. The
// Bluetooth SIG never standardized a serial service over GATT, so every vendor
// has its own.
const char *const KNOWN_SERIAL_SERVICES[] = {
	"0000fefb-0000-1000-8000-00805f9b34fb", // Heinrichs Weikamp (Telit/Stollmann)
	"2456e1b9-26e2-8f83-e744-f34f01e9d701", // Heinrichs Weikamp (U-Blox)
	"544e326b-5b72-c6b0-1c46-41c1bc448118", // Mares BlueLink Pro
	"98ae7120-e62e-11e3-badd-0002a5d5c51b", // Suunto (EON Steel/Core, G5)
	"cb3c4555-d670-4670-bc20-b61dbc851e9a", // Pelagic (i770R, i200C, Pro Plus X, Geo 4.0)
	"ca7b0001-f785-4c38-b599-c7c5fbadb034", // Pelagic (i330R, DSX)
	"fdcdeaaa-295d-470e-bf15-04217b7aa0a0", // ScubaPro (G2, G3)
	"fe25c237-0ece-443c-b0aa-e02033e7029d", // Shearwater (Perdix/Teric/Peregrine/Tern)
	"1aa44039-1667-4b29-87cc-dfecaaf31d97", // Shearwater (Perdix 3)
	"0000fcef-0000-1000-8000-00805f9b34fb", // Divesoft
	"6e400001-b5a3-f393-e0a9-e50e24dc10b8", // Cressi; before the Nordic UART on purpose
	"6e400001-b5a3-f393-e0a9-e50e24dcca9e", // Nordic Semi UART
	"00000001-8c3b-4f2c-a59e-8c08224f3253", // Halcyon Symbios
	"84968ffe-d26d-478a-b953-5010bcf58bca", // Seac
};

// Firmware update services: never the serial port, even if they look like one.
const char *const UPGRADE_SERVICES[] = {
	"00001530-1212-efde-1523-785feabcd123", // Nordic
	"9e5d1e47-5c13-43a0-8635-82ad38a1386f", // Broadcom #1
	"a86abc2d-d44c-442e-99f7-80059a873e36", // Broadcom #2
};

// Characteristics that look usable and are not (McLean Extreme, Halcyon).
const char *const SKIP_FOR_ANY[] = {
	"49535343-6daa-4d02-abf6-19569aca69fe",
	"49535343-aca3-481c-91ec-d85e28a60318",
	"49535343-026e-3a9b-954c-97daef17e26e",
	"49535343-4c8a-39b3-2f49-511cff073b7e",
};
const char *const SKIP_FOR_READ = "00000101-8c3b-4f2c-a59e-8c08224f3253";
const char *const SKIP_FOR_WRITE = "00000201-8c3b-4f2c-a59e-8c08224f3253";

template <size_t N>
bool in_list(const std::string &uuid, const char *const (&list)[N])
{
	return std::any_of(std::begin(list), std::end(list), [&uuid](const char *entry) { return uuid == entry; });
}

bool is_standard_uuid(const std::string &uuid)
{
	return uuid.size() == 36 && uuid.compare(0, 4, "0000") == 0 && uuid.compare(8, std::string::npos, BASE_UUID_SUFFIX) == 0;
}

bool usable(const Service &s)
{
	bool readable = false, writable = false;
	for (const Characteristic &c : s.characteristics) {
		readable |= is_notify_characteristic(c) || is_read_characteristic(c);
		writable |= is_write_characteristic(c);
	}
	return readable && writable;
}

} // namespace

bool is_write_characteristic(const Characteristic &c)
{
	if (in_list(c.uuid, SKIP_FOR_ANY) || c.uuid == SKIP_FOR_WRITE)
		return false;
	return c.props & (PROP_WRITE | PROP_WRITE_NO_RESPONSE);
}

bool is_read_characteristic(const Characteristic &c)
{
	if (in_list(c.uuid, SKIP_FOR_ANY) || c.uuid == SKIP_FOR_READ)
		return false;
	return c.props & PROP_READ;
}

// Upstream also asks for a descriptor to exist. Notify implies a CCCD, and the
// platform APIs do not hand descriptors over without another round trip.
bool is_notify_characteristic(const Characteristic &c)
{
	if (in_list(c.uuid, SKIP_FOR_ANY) || c.uuid == SKIP_FOR_READ)
		return false;
	return c.props & (PROP_NOTIFY | PROP_INDICATE);
}

std::string normalize_uuid(const std::string &uuid)
{
	std::string out;
	out.reserve(uuid.size());
	for (char c : uuid) {
		if (c == '{' || c == '}')
			continue;
		out += static_cast<char>(tolower(static_cast<unsigned char>(c)));
	}
	if (out.size() == 4)
		return "0000" + out + BASE_UUID_SUFFIX;
	if (out.size() == 8)
		return out + BASE_UUID_SUFFIX;
	return out;
}

std::vector<std::string> serial_service_uuids()
{
	return { std::begin(KNOWN_SERIAL_SERVICES), std::end(KNOWN_SERIAL_SERVICES) };
}

const Service *select_serial_service(const std::vector<Service> &services)
{
	// A known service wins outright, in the order of the table: a Cressi also
	// exposes a Nordic UART, and only the first is the right one.
	for (const char *known : KNOWN_SERIAL_SERVICES) {
		for (const Service &s : services) {
			if (s.uuid == known)
				return usable(s) ? &s : nullptr;
		}
	}
	// Otherwise the first vendor-specific service that can do both directions.
	// Standard services are battery level and device name; upgrade services are
	// known to look like serial ports.
	for (const Service &s : services) {
		if (is_standard_uuid(s.uuid) || in_list(s.uuid, UPGRADE_SERVICES))
			continue;
		if (usable(s))
			return &s;
	}
	return nullptr;
}

} // namespace ssrf::ble
