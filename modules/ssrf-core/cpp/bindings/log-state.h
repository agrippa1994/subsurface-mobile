// AI-generated (Claude)
// A state of the logbook, as text: the XML the log would be saved as, and the ids of its
// dives, which the file does not keep. Taking the state of the log, and putting one back.
//
// The XML is the only description of the log that is complete by construction: whatever
// the file keeps, a state keeps. It is a list of chunks, cut at each dive, site and trip,
// and two states share every chunk that came out the same. So a state costs what sets it
// apart from the others.
//
// Dive and trip ids are not in the file: a parse hands out new ones, and screens and
// cached queries hold the old. So a state also remembers each dive's ids, and putting it
// back puts them back. A dive that comes back is the same dive to everything holding its
// id, its open screen included. No new dive can take such an id, since the core's ids only
// count up (dive_getUniqID).
#pragma once

#include "edit-step.h"

#include "core/units.h"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace ssrf {

using chunk = std::shared_ptr<const std::string>;

struct dive_ids {
	int id;
	int trip_id;
	size_t chunk; // Which of the state's chunks is the dive, all of it and nothing else.
};

// when and number, which the file does keep, tell the dives of a state apart. Dives
// agreeing on both are told apart by order only, which at worst swaps their ids:
// for two dives that are the same to the file, nobody can tell.
using dive_key = std::pair<timestamp_t, int>;

struct log_state {
	std::vector<chunk> chunks;
	std::vector<std::pair<dive_key, dive_ids>> ids;
	// What the core's global fingerprint table held. It is written into the file but is no
	// part of the log: a download adds to it on its own thread, and a parse does, whether
	// or not anything comes of either.
	uint64_t fingerprints = 0;

	// Whether a save would still write this, if the log has not changed since.
	bool holds() const;
};

// The log as it would be saved.
log_state capture_log();
// The same, taking the text of every dive but `changed` from `before`, a state the log was
// in when no other dive differed.
log_state capture_log(const log_state &before, const dive_set &changed);

struct restored_log {
	// What the log saves as now. What the core works out when it parses can come out
	// slightly differently from what it saved (a mean depth, say, on a file it did not
	// write), so this may be a rounding away from the state asked for.
	log_state state;
	// False if a dive did not get its id back, which would be a bug: every id is then to
	// be treated as new.
	bool ids_kept;
};

// Replaces the log with `goal`. `now` is the state it is in, if that is known: only what
// differs is parsed then, and the log goes back to it should that fail.
restored_log restore_log(const log_state &goal, const log_state *now);

// Holds a state against what the log saves as. On in the host build, where all the tests
// go through here (scripts/build-host.sh); an app build does without.
void verify(const log_state &state, const char *what);

// What all the states take together, and letting go of the chunks none holds any more.
size_t chunk_bytes();
void drop_unused_chunks();

} // namespace ssrf
