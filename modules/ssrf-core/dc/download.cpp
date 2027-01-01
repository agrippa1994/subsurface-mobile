// AI-generated (Claude)
//
// The flow is that of do_libdivecomputer_import() in upstream's core/libdivecomputer.cpp,
// and so are the texts.
#include "download.h"

#include "ble-stream.h"
#include "detect.h"
#include "dive-json.h"
#include "gatt-driver.h"

#include <libdivecomputer/context.h>
#include <libdivecomputer/device.h>
#include <libdivecomputer/iterator.h>
#include <libdivecomputer/version.h>

#include <atomic>
#include <chrono>
#include <cinttypes>
#include <condition_variable>
#include <memory>
#include <mutex>
#include <optional>
#include <thread>

namespace dc {

namespace {

// How long the download waits for TypeScript to decide on a dive. An answer takes
// milliseconds, or seconds if the JS thread is in the middle of parsing a large logbook,
// so this is well above any of that. It never comes if the JavaScript that started the
// download has gone (a reload, a crash), and then neither the dive computer, which shows a
// transfer all the while, nor the next download must wait for long. A dive computer that
// gives up an idle link sooner ends the download with an I/O error like any other.
constexpr int ANSWER_TIMEOUT_SEC = 30;

struct Answer {
	bool more = false;
	std::vector<unsigned char> fingerprint;
};

std::string or_empty(const char *text)
{
	return text ? text : "";
}

// A static table entry of libdivecomputer, which never needs freeing.
dc_descriptor_t *find_model(dc_family_t family, unsigned int model)
{
	dc_iterator_t *iterator = nullptr;
	dc_descriptor_t *descriptor = nullptr;
	dc_descriptor_t *found = nullptr;
	dc_descriptor_iterator(&iterator);
	while (!found && dc_iterator_next(iterator, &descriptor) == DC_STATUS_SUCCESS) {
		if (dc_descriptor_get_type(descriptor) == family && dc_descriptor_get_model(descriptor) == model)
			found = descriptor;
	}
	dc_iterator_free(iterator);
	return found;
}

class Download {
public:
	explicit Download(const json &args) :
		id(args.value("id", int64_t(0))),
		vendor(require_string(args, "vendor")),
		product(require_string(args, "product")),
		address(require_string(args, "address")),
		bt_name(get_string(args, "btName")),
		log_path(get_string(args, "logPath")),
		sync_time(get_bool(args, "syncTime")),
		descriptor(const_cast<dc_descriptor_t *>(find_descriptor(vendor, product)))
	{
		if (!descriptor)
			fail("unknown dive computer: " + vendor + " " + product);
		if (!(dc_descriptor_get_transports(descriptor) & DC_TRANSPORT_BLE))
			fail(vendor + " " + product + " cannot be reached over Bluetooth LE");
	}

	// On the download's thread. What it returns is the last event, for the caller to
	// send once the next download may start.
	json run();

	// From any thread.
	void answer(int64_t to, int number, Answer reply);
	void cancel();

private:
	enum class Stop {
		No,
		Cancelled,  // The user wants it to end.
		Unanswered, // Nobody is there any more to decide what to do with the dives.
	};

	std::string import();
	std::string import_from_device(dc_device_t *device);
	void synchronize_time(dc_device_t *device);
	std::optional<Answer> ask(json event);
	void send(const char *kind, json event) const;
	void report(const std::string &text) const;
	void say(const std::string &text);
	void send_progress(bool with_text);

	void on_event(dc_device_t *device, dc_event_type_t type, const void *data);
	void on_progress(const dc_event_progress_t &progress);
	void on_devinfo(dc_device_t *device, const dc_event_devinfo_t &devinfo);
	bool on_dive(const unsigned char *data, unsigned int size, const unsigned char *fingerprint, unsigned int fsize);
	void refine(dc_descriptor_t *better);

	static void event_cb(dc_device_t *device, dc_event_type_t type, const void *data, void *self)
	{
		static_cast<Download *>(self)->on_event(device, type, data);
	}
	static int cancel_cb(void *self) { return static_cast<Download *>(self)->stop != Stop::No; }
	static int dive_cb(const unsigned char *data, unsigned int size, const unsigned char *fingerprint, unsigned int fsize,
			   void *self)
	{
		return static_cast<Download *>(self)->on_dive(data, size, fingerprint, fsize);
	}
	static void log_cb(dc_context_t *, dc_loglevel_t level, const char *file, unsigned int line, const char *function,
			   const char *message, void *self)
	{
		static_cast<Download *>(self)->log(level, file, line, function, message);
	}
	void log(dc_loglevel_t level, const char *file, unsigned int line, const char *function, const char *message) const;

	const int64_t id;

	// Only the download's thread touches these, once it runs.
	std::string vendor, product;
	const std::string address, bt_name, log_path;
	const bool sync_time;
	dc_descriptor_t *descriptor;
	dc_device_t *device = nullptr;
	FILE *logfile = nullptr;
	const std::chrono::steady_clock::time_point started = std::chrono::steady_clock::now();
	bool connected = false;
	double fraction = 0, sent_fraction = 0;
	unsigned int reported_bytes = 0;

	std::atomic<Stop> stop { Stop::No };
	// The question that is open and its answer, under the mutex.
	std::mutex mutex;
	std::condition_variable answered;
	int question = 0;
	bool open_question = false;
	std::optional<Answer> given;
};

void Download::send(const char *kind, json event) const
{
	event["type"] = "dc";
	event["kind"] = kind;
	event["id"] = id;
	emit(event);
}

void Download::report(const std::string &text) const
{
	send("error", { { "text", text } });
}

void Download::say(const std::string &text)
{
	sent_fraction = fraction;
	send("progress", { { "text", text }, { "fraction", fraction } });
}

// Sends an event that asks something and waits for the answer: none if there is none,
// because the download is to stop. The Bluetooth connection stays up meanwhile; what the
// dive computer sends unasked is queued by the stream.
std::optional<Answer> Download::ask(json event)
{
	{
		std::lock_guard<std::mutex> lock(mutex);
		event["question"] = ++question;
		open_question = true;
		given.reset();
	}
	const std::string kind = event["kind"];
	send(kind.c_str(), std::move(event));

	std::unique_lock<std::mutex> lock(mutex);
	const auto over = [this] { return !open_question || stop != Stop::No; };
	// By the second, so that the time the app was suspended counts as one of them: both
	// this thread and the JS thread stood still then.
	for (int waited = 0; !over() && waited < ANSWER_TIMEOUT_SEC; waited++)
		answered.wait_for(lock, std::chrono::seconds(1), over);
	if (open_question && stop == Stop::No) {
		stop = Stop::Unanswered;
		lock.unlock();
		report("The app did not answer in time");
		lock.lock();
	}
	open_question = false;
	return stop == Stop::No ? std::move(given) : std::nullopt;
}

void Download::answer(int64_t to, int number, Answer reply)
{
	std::lock_guard<std::mutex> lock(mutex);
	if (to != id || !open_question || number != question)
		return;
	given = std::move(reply);
	open_question = false;
	answered.notify_all();
}

void Download::cancel()
{
	std::lock_guard<std::mutex> lock(mutex);
	stop = Stop::Cancelled;
	answered.notify_all();
}

void Download::log(dc_loglevel_t level, const char *file, unsigned int line, const char *function, const char *message) const
{
	static const char *const names[] = { "NONE", "ERROR", "WARNING", "INFO", "DEBUG", "ALL" };
	const double elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - started).count();
	if (level == DC_LOGLEVEL_ERROR || level == DC_LOGLEVEL_WARNING)
		fprintf(logfile, "[%.6f] %s: %s [in %s:%u (%s)]\n", elapsed, names[level], message, file, line, function);
	else
		fprintf(logfile, "[%.6f] %s: %s\n", elapsed, names[level], message);
}

void Download::on_event(dc_device_t *from, dc_event_type_t type, const void *data)
{
	switch (type) {
	case DC_EVENT_WAITING:
		say("Event: waiting for user action");
		break;
	case DC_EVENT_PROGRESS:
		on_progress(*static_cast<const dc_event_progress_t *>(data));
		break;
	case DC_EVENT_DEVINFO:
		on_devinfo(from, *static_cast<const dc_event_devinfo_t *>(data));
		break;
	case DC_EVENT_CLOCK: {
		const auto &clock = *static_cast<const dc_event_clock_t *>(data);
		const std::string text =
			format("Event: systime=%" PRId64 ", devtime=%u\n", static_cast<int64_t>(clock.systime), clock.devtime);
		say(text);
		if (logfile)
			fputs(text.c_str(), logfile);
		break;
	}
	case DC_EVENT_VENDOR: {
		const auto &vendor_data = *static_cast<const dc_event_vendor_t *>(data);
		if (logfile)
			fprintf(logfile, "Event: vendor=%s\n", to_hex(vendor_data.data, vendor_data.size).c_str());
		break;
	}
	}
}

void Download::on_progress(const dc_event_progress_t &progress)
{
	if (progress.maximum)
		fraction = static_cast<double>(progress.current) / progress.maximum;
	// Less than before is a new transfer. Every 10 kB, because a dive computer that does
	// not say how much is coming would seem to hang otherwise.
	if (progress.current < reported_bytes)
		reported_bytes = progress.current;
	if (progress.current > reported_bytes + 10240) {
		reported_bytes = progress.current;
		say(format("read %ukb", progress.current / 1024));
	} else if (fraction >= sent_fraction + 0.01) {
		// libdivecomputer can report every packet; a percent is plenty.
		sent_fraction = fraction;
		send("progress", { { "fraction", fraction } });
	}
}

void Download::refine(dc_descriptor_t *better)
{
	if (!better)
		return;
	descriptor = better;
	vendor = or_empty(dc_descriptor_get_vendor(better));
	product = or_empty(dc_descriptor_get_product(better));
}

void Download::on_devinfo(dc_device_t *from, const dc_event_devinfo_t &devinfo)
{
	// What was picked is a guess by the Bluetooth name. The device knows its model, and
	// some say more than that: the hardware, or the name it is sold under.
	if (dc_descriptor_get_model(descriptor) != devinfo.model)
		refine(find_model(dc_descriptor_get_type(descriptor), devinfo.model));
	if (devinfo.hw_id != 0)
		refine(dc_descriptor_find_by_hw_id(dc_descriptor_get_type(descriptor), devinfo.hw_id));
	if (devinfo.product_name[0] != '\0')
		refine(dc_descriptor_find_by_product_name(dc_descriptor_get_type(descriptor), devinfo.model, devinfo.product_name));
	say(format("model=%s firmware=%u serial=%u", product.c_str(), devinfo.firmware, devinfo.serial));
	if (logfile) {
		fprintf(logfile, "Event: model=%u (0x%08x), firmware=%u (0x%08x), serial=%u (0x%08x)\n", devinfo.model, devinfo.model,
			devinfo.firmware, devinfo.firmware, devinfo.serial, devinfo.serial);
	}

	const std::optional<Answer> reply = ask({
		{ "kind", "devinfo" },
		{ "vendor", vendor },
		{ "product", product },
		{ "firmware", devinfo.firmware },
		{ "serial", devinfo.serial },
	});
	if (reply && !reply->fingerprint.empty())
		dc_device_set_fingerprint(from, reply->fingerprint.data(), static_cast<unsigned int>(reply->fingerprint.size()));
}

// Whether to go on to the next dive.
bool Download::on_dive(const unsigned char *data, unsigned int size, const unsigned char *fingerprint, unsigned int fsize)
{
	dc_parser_t *parser = nullptr;
	const dc_status_t rc = dc_parser_new(&parser, device, data, size);
	json dive = rc == DC_STATUS_SUCCESS ? dive_json(parser) : json{ { "parserError", status_text(rc) } };
	dc_parser_destroy(parser);
	dive["kind"] = "dive";
	dive["fingerprint"] = fingerprint ? to_hex(fingerprint, fsize) : "";
	const std::optional<Answer> reply = ask(std::move(dive));
	return reply && reply->more;
}

std::string Download::import_from_device(dc_device_t *from)
{
	const unsigned int events = DC_EVENT_WAITING | DC_EVENT_PROGRESS | DC_EVENT_DEVINFO | DC_EVENT_CLOCK | DC_EVENT_VENDOR;
	dc_status_t rc = dc_device_set_events(from, events, event_cb, this);
	if (rc != DC_STATUS_SUCCESS) {
		say(format("Import error: %s", status_text(rc)));
		return "Error registering the event handler.";
	}
	rc = dc_device_set_cancel(from, cancel_cb, this);
	if (rc != DC_STATUS_SUCCESS) {
		say(format("Import error: %s", status_text(rc)));
		return "Error registering the cancellation handler.";
	}
	rc = dc_device_foreach(from, dive_cb, this);
	// A download that stops while it waits for an answer ends like one that stops while
	// it waits for the device, though libdivecomputer takes it for a wanted end.
	if (rc == DC_STATUS_SUCCESS && stop != Stop::No)
		rc = stop == Stop::Cancelled ? DC_STATUS_CANCELLED : DC_STATUS_TIMEOUT;
	if (rc != DC_STATUS_SUCCESS) {
		fraction = 0;
		say(format("Import error: %s", status_text(rc)));
		return "Dive data import error";
	}
	return {};
}

void Download::synchronize_time(dc_device_t *on)
{
	say("Syncing dive computer time ...");
	dc_datetime_t now;
	dc_datetime_localtime(&now, dc_datetime_now());
	switch (dc_device_timesync(on, &now)) {
	case DC_STATUS_SUCCESS:
		say("Time sync complete");
		break;
	case DC_STATUS_UNSUPPORTED:
		say("Time sync not supported by dive computer");
		break;
	default:
		say("Time sync failed");
		break;
	}
}

// Returns why it failed, or nothing.
std::string Download::import()
{
	dc_context_t *context = nullptr;
	if (dc_context_new(&context) != DC_STATUS_SUCCESS)
		return "Unable to create libdivecomputer context";
	if (logfile) {
		dc_context_set_loglevel(context, DC_LOGLEVEL_ALL);
		dc_context_set_logfunc(context, log_cb, this);
		fprintf(logfile, "Subsurface mobile, built with libdivecomputer v%s\n", dc_version(nullptr));
	} else {
		dc_context_set_loglevel(context, DC_LOGLEVEL_ERROR);
	}

	say(format("Connecting to BLE device %s", address.c_str()));
	dc_iostream_t *stream = nullptr;
	std::string error;
	dc_status_t rc = ble::open_stream(&stream, context,
					  { address, vendor, bt_name, logfile, [this] { return stop != Stop::No; },
					    [this](const std::string &text) { report(text); } });
	if (rc != DC_STATUS_SUCCESS) {
		say(format("Import error: %s", status_text(rc)));
		error = format("Unable to open %s %s (%s)", vendor.c_str(), product.c_str(), address.c_str());
	} else {
		say("Connecting ...");
		rc = dc_device_open(&device, context, descriptor, stream);
		if (rc != DC_STATUS_SUCCESS) {
			error = format("Error opening the device %s %s (%s).\nIn most cases, in order to debug this issue, "
				       "it is useful to send the developers the log files. You can copy them to the "
				       "clipboard in the About dialog.",
				       vendor.c_str(), product.c_str(), address.c_str());
		} else {
			connected = true;
			say("Starting import ...");
			error = import_from_device(device);
			say("Import complete");
			if (error.empty() && sync_time)
				synchronize_time(device);
			dc_device_close(device);
			device = nullptr;
		}
		dc_iostream_close(stream);
	}
	dc_context_free(context);
	return error;
}

json Download::run()
{
	if (!log_path.empty())
		logfile = fopen(log_path.c_str(), "w");
	std::string error;
	try {
		error = import();
	} catch (const std::exception &e) {
		error = e.what();
	}
	if (logfile)
		fclose(logfile);
	const char *state = stop == Stop::Cancelled ? "cancelled" : error.empty() ? "finished" : "failed";
	return json{
		{ "type", "dc" },     { "kind", "done" },	  { "id", id },		      { "state", state },
		{ "error", error }, { "fraction", fraction }, { "connected", connected },
	};
}

// The download that runs, or null. Never destroyed, so that the end of the process does
// not pull it from under the thread.
std::mutex &g_mutex = *new std::mutex;
std::shared_ptr<Download> &g_running = *new std::shared_ptr<Download>;

void clear_running()
{
	std::lock_guard<std::mutex> lock(g_mutex);
	g_running.reset();
}

} // namespace

json download_start(const json &args)
{
	std::shared_ptr<Download> download;
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		if (g_running)
			fail("a download is already running");
		download = std::make_shared<Download>(args);
		if (!ble::gatt_driver())
			fail("Bluetooth is not available on this device");
		g_running = download;
	}
	try {
		// Detached: nothing waits for it, and it holds its download.
		std::thread([download] {
			const json done = download->run();
			clear_running();
			emit(done);
		}).detach();
	} catch (const std::exception &) {
		clear_running();
		throw;
	}
	return json::object();
}

json download_answer(const json &args)
{
	// Read here, where a malformed answer is still refused: on the download's thread there
	// is libdivecomputer's C in between, which no exception can pass.
	const int64_t id = args.value("id", int64_t(0));
	const int question = args.value("question", 0);
	Answer answer { get_bool(args, "more"), from_hex(get_string(args, "fingerprint")) };
	std::shared_ptr<Download> download;
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		download = g_running;
	}
	if (download)
		download->answer(id, question, std::move(answer));
	return json::object();
}

json download_cancel(const json &)
{
	std::shared_ptr<Download> download;
	{
		std::lock_guard<std::mutex> lock(g_mutex);
		download = g_running;
	}
	if (download)
		download->cancel();
	return json::object();
}

} // namespace dc
