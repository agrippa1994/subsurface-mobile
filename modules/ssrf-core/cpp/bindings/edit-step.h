// AI-generated (Claude)
// What an edit tells the undo history of itself, in the place where it makes the change:
// which dives it changes, and the facts its undo is named by.
//
// An edit that keeps no track of its dives is recorded all the same: the history then
// serializes the whole log to see what became of it.
#pragma once

#include "marshal.h"

#include <optional>
#include <unordered_set>

struct dive;

namespace ssrf {

using dive_set = std::unordered_set<int>;

struct edit_step {
	// The ids of the dives whose text in the file this edit changes, once it keeps track
	// of them. Dives it adds or deletes are not among them, nor is what else it changes in
	// the file. A dive left out loses its change from the history; the host build compares
	// (verify() in log-state.cpp).
	std::optional<dive_set> changed;
	// The plain facts of the change. src/models/logbook-history.ts has the wording. `kind`
	// is the name of the method unless it says otherwise.
	json facts = json::object();

	void changes_no_dive();
	// This one, and no other that is not named too.
	void changes(const struct dive &d);
	// Names the undo after this dive. To be called before the change, for the dive to be
	// named as the diver knows it.
	void is_about(const struct dive &d);
};

} // namespace ssrf
