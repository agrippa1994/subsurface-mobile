// AI-generated (Claude)
// Undo and redo for the logbook.
//
// Wraps the methods of the API rather than each mutation: what a method does to the log
// is said in the table (methods.h), and one that says "edits" has undo from its first
// line. See history.cpp for how, and docs/tasks/PROGRESS-archive.md for why.
#pragma once

#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "methods.h"

namespace ssrf {

// Runs a method and records any change it makes to the log. Rethrows whatever it threw,
// having recorded what it had changed by then.
json history_run(const method &m, const json &args);

// The history's own methods.
json history_state(const json &args);
json history_undo(const json &args);
json history_redo(const json &args);
json history_clear(const json &args);
json history_prime(const json &args);

// The text a save has to write, in parts, when the history holds it; empty when the log
// has to be serialized. After an undo or redo that is the exact text of the restored
// state, until the log next changes, so that an undo gives back the very file.
std::vector<std::shared_ptr<const std::string>> history_log_text();

// The history's state if the call just made changed it, for the reply's envelope:
// every path that changes the log then updates the screens without saying so.
std::optional<json> history_take_change();

} // namespace ssrf
