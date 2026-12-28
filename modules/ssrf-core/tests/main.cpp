// AI-generated (Claude)
//
// Host-side driver for the C++ core. Built only by scripts/build-host.sh
// (never by the podspec), so the app binary never contains it.
//
//   ssrf-smoke <file.ssrf>...      parse each file and print its dive count
//   ssrf-smoke call <method> [json] run one API method and print its JSON reply
//   ssrf-smoke repl                line protocol on stdin, one JSON reply per line

#include "../cpp/bindings/api.h"
#include "../cpp/bindings/dc-detect.h"
#include "../cpp/bindings/methods.h"
#include "fake-dive-computer.h"
#include "selection.h"
#include "core/dive.h"
#include "core/divelist.h"
#include "core/divelog.h"

#include <nlohmann/json.hpp>

#include <cstdio>
#include <cstring>
#include <iostream>
#include <string>

using json = nlohmann::json;

namespace {


int run_parse(int argc, char **argv)
{
	int bad = 0;
	for (int i = 0; i < argc; i++) {
		json reply = json::parse(ssrf::call("loadFromXML", json{ { "path", argv[i] } }.dump()));
		if (!reply["ok"].get<bool>()) {
			fprintf(stderr, "FAIL: %s: %s\n", argv[i], reply["error"].get<std::string>().c_str());
			bad++;
			continue;
		}
		printf("%s: %d dives\n", argv[i], reply["result"]["dives"].get<int>());
	}
	return bad ? 1 : 0;
}

// What the tests ask of the build that the app has no use for.
std::string host_call(const std::string &method, const json &args)
{
	json result;
	if (method == "host.selection") {
		const auto selected = getDiveSelection();
		result = { { "count", amount_selected }, { "id", selected.empty() ? -1 : selected.front()->id } };
	} else if (method == "host.methods") {
		result = json::object();
		for (const ssrf::method &m : ssrf::methods())
			result[m.name] = ssrf::effect_name(m.acts);
	} else if (method == "host.detect") {
		// The dive computer behind a Bluetooth name, which a scan looks up by itself.
		if (const auto found = ssrf::detect_dive_computer(args.at("name")))
			result = { { "vendor", found->vendor }, { "product", found->product } };
	} else if (method == "host.desktopCsv") {
		// The CSV of one dive as upstream writes it, in one unit system for all.
		for (auto &d : divelog.dives)
			d->selected = d->id == args.at("id").get<int>();
		const std::string path = args.at("path");
		const std::string stylesheet = args.at("stylesheet");
		const auto [error, message] = export_dives_xslt(path.c_str(), true, args.at("units").get<int>(),
								stylesheet.c_str(), false);
		if (error)
			return json{ { "ok", false }, { "error", message } }.dump();
	} else {
		return json{ { "ok", false }, { "error", "unknown method " + method } }.dump();
	}
	return json{ { "ok", true }, { "result", result } }.dump();
}

// Long-lived driver for the vitest harness (task 06). The divelog lives in the
// process, so tests that load a file and then query it must share one process;
// spawning a binary per call would also cost more than the tests themselves.
//
// Protocol: one request per line, "<method>\t<args-json>", answered by exactly
// one line carrying the JSON envelope. That framing is safe because nlohmann
// dumps compact, escaping any newline inside a string.
int run_repl()
{
	std::string line;
	while (std::getline(std::cin, line)) {
		if (line.empty())
			continue;
		size_t tab = line.find('\t');
		std::string method = line.substr(0, tab);
		std::string args = tab == std::string::npos ? "{}" : line.substr(tab + 1);
		// sim.* drives the simulated dive computer, host.* looks behind the API.
		std::string reply = method.rfind("sim.", 0) == 0 ? fake_dive_computer_call(method, args) :
				    method.rfind("host.", 0) == 0 ? host_call(method, json::parse(args)) :
								    ssrf::call(method, args);
		// A reply must stay one line; the envelope is compact JSON already,
		// but a core error string could in principle carry a raw newline.
		for (char &c : reply) {
			if (c == '\n' || c == '\r')
				c = ' ';
		}
		std::cout << reply << "\n" << std::flush;
	}
	return 0;
}

} // namespace

int main(int argc, char **argv)
{
	if (argc < 2) {
		fprintf(stderr, "usage: ssrf-smoke <file.ssrf>... | call | repl\n");
		return 1;
	}

	if (!strcmp(argv[1], "call")) {
		if (argc < 4 || (argc - 2) % 2) {
			fprintf(stderr, "usage: ssrf-smoke call <method> <args-json> [<method> <args-json>...]\n");
			return 1;
		}
		// Several calls per invocation, because the divelog lives in the
		// process: loading a file and then querying it needs one process.
		for (int i = 2; i < argc; i += 2)
			printf("%s\n", ssrf::call(argv[i], argv[i + 1]).c_str());
		return 0;
	}

	if (!strcmp(argv[1], "repl")) {
		install_fake_dive_computer();
		return run_repl();
	}


	return run_parse(argc - 1, argv + 1);
}
