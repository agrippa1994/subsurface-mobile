// AI-generated (Claude)
// Undo and redo for the logbook.
//
// Wraps the dispatch in api.cpp rather than each mutation: a method this file does
// not know is taken to change the log, so a new mutation has undo from its first
// line. See history.cpp for how, and docs/tasks/PROGRESS-archive.md for why.
#pragma once

#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "marshal.h"

namespace ssrf {

using history_dispatch = std::function<json(const std::string &method, const json &args)>;

// Runs `method`, through `dispatch` or as one of the history's own methods
// (undo, redo, historyState, clearHistory), and records any change it makes to
// the log. Rethrows whatever `dispatch` threw, having recorded what it had changed
// by then.
json history_run(const std::string &method, const json &args, const history_dispatch &dispatch);

// The text a save has to write, in parts, when the history holds it; empty when the log
// has to be serialized. After an undo or redo that is the exact text of the restored
// state, until the log next changes, so that an undo gives back the very file.
std::vector<std::shared_ptr<const std::string>> history_log_text();

// The history's state if the call just made changed it, for the reply's envelope:
// every path that changes the log then updates the screens without saying so.
std::optional<json> history_take_change();

} // namespace ssrf
