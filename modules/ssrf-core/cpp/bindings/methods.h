// AI-generated (Claude)
// What a method of the core API is, said once: its name, what it does to the logbook, the
// function that runs it, and what the undo history has to know about it. The table itself
// is in api.cpp. A new method is one row there, and nothing else in C++.
#pragma once

#include "marshal.h"

#include <optional>
#include <string>
#include <unordered_set>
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

using dive_set = std::unordered_set<int>;

struct method {
	const char *name;
	effect acts;
	json (*run)(const json &args);

	// For an edit, both asked before it is made, and both optional.
	//
	// The ids of the dives there are whose text in the file it can change. Dives it adds
	// or deletes are not among them, nor is what else it may change in the file. Without
	// this no dive is taken to be as it was, which costs a serialization of the log. An
	// answer that leaves a dive out loses that dive's change from the history; the host
	// build compares (verify() in history.cpp).
	dive_set (*touches)(const json &args) = nullptr;
	// The plain facts of the change, for its undo to be named by. Without this it is
	// recorded all the same, and gets a general label.
	void (*tell)(json &description, const json &args) = nullptr;
};

// In the order the API documentation has them (cpp/API.md).
const std::vector<method> &methods();
const char *effect_name(effect acts);

} // namespace ssrf
