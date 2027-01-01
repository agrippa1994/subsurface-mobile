// AI-generated (Claude)
#include "scan.h"

#include "detect.h"
#include "gatt-driver.h"
#include "gatt-services.h"

#include <libdivecomputer/descriptor.h>
#include <libdivecomputer/iterator.h>

#include <map>
#include <mutex>
#include <optional>
#include <set>

namespace dc {

namespace {

struct ScanEntry {
	std::string name;
	int rssi = 0;
	std::optional<dc_identity> identity;
};

// What the driver's thread has found, for the JS thread to ask about. The mutex guards
// all three. No event is sent and no driver called while it is held. Never destroyed, as
// the driver's thread does not stop when the process ends.
std::mutex &g_mutex = *new std::mutex;
std::map<std::string, ScanEntry> &g_results = *new std::map<std::string, ScanEntry>;
ble::AdapterState g_adapter = ble::AdapterState::Unknown;
bool g_scanning = false;

const char *adapter_name(ble::AdapterState state)
{
	switch (state) {
	case ble::AdapterState::Unknown:
		return "unknown";
	case ble::AdapterState::Unsupported:
		return "unsupported";
	case ble::AdapterState::Unauthorized:
		return "unauthorized";
	case ble::AdapterState::Off:
		return "off";
	case ble::AdapterState::On:
		return "on";
	}
	return "unknown";
}

json entry_json(const std::string &address, const ScanEntry &entry)
{
	return json{
		{ "address", address },
		{ "name", entry.name },
		{ "rssi", entry.rssi },
		{ "vendor", entry.identity ? json(entry.identity->vendor) : json(nullptr) },
		{ "product", entry.identity ? json(entry.identity->product) : json(nullptr) },
	};
}

} // namespace

json list_computers(const json &)
{
	std::map<std::string, std::set<std::string>> vendors;
	dc_iterator_t *iterator = nullptr;
	dc_descriptor_t *descriptor = nullptr;
	dc_descriptor_iterator(&iterator);
	while (dc_iterator_next(iterator, &descriptor) == DC_STATUS_SUCCESS) {
		// BLE is the one transport this app has. A later one (Android USB serial)
		// is added here and in download_start(). "FIT" is a pseudo-device for files.
		if (!(dc_descriptor_get_transports(descriptor) & DC_TRANSPORT_BLE))
			continue;
		const std::string vendor = dc_descriptor_get_vendor(descriptor);
		if (vendor != "FIT")
			vendors[vendor].insert(dc_descriptor_get_product(descriptor));
	}
	dc_iterator_free(iterator);

	json out = json::array();
	for (const auto &[vendor, products] : vendors)
		out.push_back(json{ { "vendor", vendor }, { "products", products } });
	return out;
}

json scan_start(const json &args)
{
	ble::GattDriver *driver = ble::gatt_driver();
	if (!driver)
		fail("Bluetooth is not available on this device");
	std::vector<std::string> known;
	if (const auto it = args.find("knownAddresses"); it != args.end() && it->is_array())
		known = it->get<std::vector<std::string>>();
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		g_results.clear();
		g_scanning = true;
	}
	driver->start_scan(known, ble::serial_service_uuids());
	return json::object();
}

json scan_stop(const json &)
{
	if (ble::GattDriver *driver = ble::gatt_driver())
		driver->stop_scan();
	std::lock_guard<std::mutex> lock(g_mutex);
	g_scanning = false;
	return json::object();
}

json scan_status(const json &)
{
	std::lock_guard<std::mutex> lock(g_mutex);
	json devices = json::array();
	for (const auto &[address, entry] : g_results)
		devices.push_back(entry_json(address, entry));
	return json{
		{ "adapter", adapter_name(g_adapter) },
		{ "scanning", g_scanning },
		{ "available", ble::gatt_driver() != nullptr },
		{ "devices", std::move(devices) },
	};
}

namespace ble {

void gatt_event_adapter_state(AdapterState state)
{
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		g_adapter = state;
	}
	emit(json{ { "type", "ble" }, { "adapter", adapter_name(state) } });
}

void gatt_event_device_found(const std::string &address, const std::string &name, int rssi)
{
	json device;
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		ScanEntry &entry = g_results[address];
		// Advertisements come without a name now and then; keep the one we have.
		if (!name.empty() && entry.name != name) {
			entry.name = name;
			entry.identity = detect_dive_computer(name);
		}
		entry.rssi = rssi;
		device = entry_json(address, entry);
	}
	emit(json{ { "type", "ble" }, { "device", std::move(device) } });
}

} // namespace ble

} // namespace dc
