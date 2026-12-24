// AI-generated (Claude)
// Undo and redo for the logbook, as states of the log (log-state.h) rather than inverse
// commands, so that they work for every mutation there is and every one still to come.
// Upstream's undo (commands/) is an inverse per operation, on Qt, and is not in this build.
//
// A change serializes the dives it says it changed, and the sites, trips and settings
// around them; a change that keeps no track of its dives serializes the log. So does the
// first one after a load, unless there was time to do it before (primeHistory). The save
// that follows writes the state kept here, and serializes nothing.

#include "history.h"

#include "api-errors.h"
#include "args.h"
#include "log-state.h"

#include "core/divelog.h"

#include <cstddef>
#include <exception>
#include <utility>

namespace ssrf {

namespace {

// The newest changes are what a diver reaches for, and 50 is more than any phone
// session undoes.
constexpr size_t MAX_ENTRIES = 50;
// What the states may hold in all before the oldest entries go. At least one entry
// always stays, so that a logbook above this can still undo its last change.
constexpr size_t MAX_BYTES = 64 * 1024 * 1024;

struct entry {
	json description;
	log_state before;
	log_state after;
};

// entries[0, position) can be undone, newest last; entries[position, end) redone.
std::vector<entry> entries;
size_t position = 0;
// The log as it stands, once a change has asked for it. Reads do not change what is
// saved (tests/undo-redo.test.ts holds them to that), so it stays right until the
// next change, but for the fingerprints (log_state::holds).
std::optional<log_state> current;
// The state last restored, until the log next changes. A save after an undo must write
// the file that was there before the change, not one a rounding away from it, which is
// what `current` then may be (restored_log::state).
std::optional<log_state> restored;

int next_serial = 1;
int revision = 0;
const char *last_action = "none";
bool changed = false;

void forget_everything()
{
	entries.clear();
	position = 0;
	current.reset();
	restored.reset();
	drop_unused_chunks();
}

void trim()
{
	drop_unused_chunks();
	while (entries.size() > MAX_ENTRIES || (entries.size() > 1 && chunk_bytes() > MAX_BYTES)) {
		entries.erase(entries.begin());
		position -= 1;
		drop_unused_chunks();
	}
}

json state_json()
{
	return json{
		{ "canUndo", position > 0 },
		{ "canRedo", position < entries.size() },
		{ "undo", position > 0 ? entries[position - 1].description : json(nullptr) },
		{ "redo", position < entries.size() ? entries[position].description : json(nullptr) },
		{ "undoDepth", static_cast<int>(position) },
		{ "redoDepth", static_cast<int>(entries.size() - position) },
		{ "bytes", static_cast<int64_t>(chunk_bytes()) },
		{ "revision", revision },
		{ "lastAction", last_action },
	};
}

void note(const char *action)
{
	last_action = action;
	revision += 1;
	changed = true;
}

json step(bool back)
{
	if (back ? position == 0 : position == entries.size())
		throw api_error(back ? "there is nothing to undo" : "there is nothing to redo");
	const entry &target = entries[back ? position - 1 : position];
	const log_state &goal = back ? target.before : target.after;
	restored_log log = restore_log(goal, current ? &*current : nullptr);
	restored = goal;
	// Not the goal: the next change is compared with what this log saves as, or
	// that rounding would count as part of it, and a change of nothing as a change.
	current = std::move(log.state);
	position += back ? -1 : 1;
	note(back ? "undo" : "redo");
	return json{ { "entry", target.description }, { "idsKept", log.ids_kept }, { "state", state_json() } };
}

// Runs an edit, and records it if the log came out different.
json record(const method &m, const json &args)
{
	const std::string kind = get_string(args, "historyKind");
	restored.reset();
	if (!current)
		current = capture_log();
	json description = {
		{ "kind", m.name },
		{ "divesBefore", static_cast<int>(divelog.dives.size()) },
		{ "tripsBefore", static_cast<int>(divelog.trips.size()) },
	};

	edit_step step;
	json result;
	std::exception_ptr failure;
	try {
		result = m.edit(args, step);
	} catch (...) {
		failure = std::current_exception();
		// It may have done anything before that.
		step.changed.reset();
	}

	// Compared even after a failure: a mutation that threw half way has still changed
	// the log, and its undo is the way back. An edit that changes nothing, or a call
	// that failed cleanly, leaves no entry.
	log_state after = step.changed ? capture_log(*current, *step.changed) : capture_log();
	if (after.chunks != current->chunks) {
		description.update(step.facts);
		if (!kind.empty())
			description["kind"] = kind;
		description["divesAfter"] = static_cast<int>(divelog.dives.size());
		description["tripsAfter"] = static_cast<int>(divelog.trips.size());
		description["serial"] = next_serial++;
		entries.erase(entries.begin() + static_cast<std::ptrdiff_t>(position), entries.end());
		entries.push_back(entry{ std::move(description), std::move(*current), after });
		position = entries.size();
		note("change");
	}
	current = std::move(after);
	trim();

	if (failure)
		std::rethrow_exception(failure);
	return result;
}

} // namespace

json history_state(const json &)
{
	return state_json();
}

json history_undo(const json &)
{
	return step(true);
}

json history_redo(const json &)
{
	return step(false);
}

json history_clear(const json &)
{
	forget_everything();
	note("clear");
	return state_json();
}

// Ahead of the first change, for that not to have to wait for it.
json history_prime(const json &)
{
	if (!current)
		current = capture_log();
	return json::object();
}

json history_run(const method &m, const json &args)
{
	switch (m.acts) {
	case effect::edits:
		return record(m, args);
	case effect::replaces:
		history_clear(args);
		return m.run(args);
	case effect::exchanges: {
		json result = m.run(args);
		history_clear(args);
		return result;
	}
	case effect::reads:
	case effect::steps:
		break;
	}
	return m.run(args);
}

std::vector<std::shared_ptr<const std::string>> history_log_text()
{
	if (restored)
		return restored->chunks;
	if (!current || !current->holds())
		return {};
	verify(*current, "the kept state");
	return current->chunks;
}

std::optional<json> history_take_change()
{
	if (!changed)
		return std::nullopt;
	changed = false;
	return state_json();
}

} // namespace ssrf
