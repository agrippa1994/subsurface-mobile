// AI-generated (Claude)
//
// The native side of the download as a process, for the tests: tests/harness/dc-host.ts
// drives it. Built only by scripts/build-dc-host.sh, so the app never contains it.
//
//   dc-host <requests> <replies>
//
// Both are FIFOs. A request is a line "<method>\t<args-json>", and each is answered by one
// line. The events go to standard output, one a line, from whichever thread sends them.
// Apart from the replies, so that a test can wait for a reply without reading events. The
// compact JSON escapes any newline inside a string, which is what makes lines safe.
//
// sim.* drives the simulated dive computer, everything else is dc::call().

#include "../call.h"
#include "fake-dive-computer.h"

#include <cstdio>
#include <cstdlib>
#include <mutex>
#include <string>

namespace {

void print_event(const std::string &json)
{
	static std::mutex &mutex = *new std::mutex;
	const std::lock_guard<std::mutex> lock(mutex);
	fwrite(json.data(), 1, json.size(), stdout);
	fputc('\n', stdout);
	fflush(stdout);
}

} // namespace

int main(int argc, char **argv)
{
	if (argc != 3) {
		fprintf(stderr, "usage: dc-host <requests> <replies>\n");
		return 1;
	}
	// Not streams: libc++'s reads until its buffer is full, and a request is less than that.
	FILE *requests = fopen(argv[1], "r");
	FILE *replies = fopen(argv[2], "w");
	if (!requests || !replies) {
		fprintf(stderr, "dc-host: cannot open the pipes\n");
		return 1;
	}
	dc::set_event_sink(print_event);
	install_fake_dive_computer();

	char *buffer = nullptr;
	size_t capacity = 0;
	ssize_t length;
	while ((length = getline(&buffer, &capacity, requests)) > 0) {
		const std::string line(buffer, buffer[length - 1] == '\n' ? length - 1 : length);
		const size_t tab = line.find('\t');
		const std::string method = line.substr(0, tab);
		const std::string args = tab == std::string::npos ? "{}" : line.substr(tab + 1);
		const std::string reply = method.rfind("sim.", 0) == 0 ? fake_dive_computer_call(method, args) :
									 dc::call(method, args);
		fprintf(replies, "%s\n", reply.c_str());
		fflush(replies);
	}
	free(buffer);
	return 0;
}
