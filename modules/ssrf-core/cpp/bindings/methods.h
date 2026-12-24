// AI-generated (Claude)
// What a method of the core API is, said once: its name, what it does to the logbook, and
// the function that runs it. The table itself is in api.cpp. A new method is one row
// there, and nothing else in C++.
#pragma once

#include "edit-step.h"
#include "marshal.h"

#include <vector>

namespace ssrf {

enum class effect {
	// Leaves the log, and what a save would write, as they are.
	reads,
	// Changes the log. Becomes a step of the undo history if the log came out different.
	edits,
	// Puts another log in place of this one, whose history goes, also if that fails.
	replaces,
	// The same, but a failure leaves this log and its history as they were.
	exchanges,
	// Acts on the history, and does its own bookkeeping (history.cpp).
	steps,
};

struct method {
	const char *name;
	effect acts;
	json (*run)(const json &args) = nullptr;
	// An edit has this in place of `run`, for it to say what it changes (edit-step.h).
	json (*edit)(const json &args, edit_step &step) = nullptr;

	method(const char *name, effect acts, json (*run)(const json &)) :
		name(name), acts(acts), run(run)
	{
	}
	method(const char *name, json (*edit)(const json &, edit_step &)) :
		name(name), acts(effect::edits), edit(edit)
	{
	}
};

// In the order the API documentation has them (cpp/API.md).
const std::vector<method> &methods();
const char *effect_name(effect acts);

} // namespace ssrf
