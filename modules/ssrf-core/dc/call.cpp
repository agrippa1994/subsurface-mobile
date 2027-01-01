// AI-generated (Claude)
#include "call.h"

#include "detect.h"
#include "download.h"
#include "scan.h"
#include "support.h"

#include <atomic>

namespace dc {

namespace {

std::atomic<event_sink> g_sink { nullptr };

json detect(const json &args)
{
	const auto found = detect_dive_computer(get_string(args, "name"));
	return found ? json{ { "vendor", found->vendor }, { "product", found->product } } : json(nullptr);
}

const struct {
	const char *name;
	json (*run)(const json &args);
} METHODS[] = {
	{ "listComputers", list_computers },
	{ "detect", detect },
	{ "scanStart", scan_start },
	{ "scanStop", scan_stop },
	{ "scanStatus", scan_status },
	{ "downloadStart", download_start },
	{ "downloadAnswer", download_answer },
	{ "downloadCancel", download_cancel },
};

json run(const std::string &name, const json &args)
{
	if (!args.is_object())
		fail("arguments must be a JSON object");
	for (const auto &method : METHODS) {
		if (name == method.name)
			return method.run(args);
	}
	fail("unknown method '" + name + "'");
}

} // namespace

void set_event_sink(event_sink sink)
{
	g_sink = sink;
}

void emit(const json &event)
{
	if (const event_sink sink = g_sink)
		sink(dump(event));
}

std::string call(const std::string &method, const std::string &args_json)
{
	try {
		return dump(json{ { "ok", true }, { "result", run(method, json::parse(args_json)) } });
	} catch (const std::exception &e) {
		return dump(json{ { "ok", false }, { "error", e.what() } });
	}
}

} // namespace dc
