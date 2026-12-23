// AI-generated (Claude)
// The git client as the app calls it: a method by name, its arguments and its answer as
// JSON. ios/GitSyncBridge.mm and android/src/main/cpp/git-sync-jni.cpp pass strings through
// and add only what the platform has to give: where the repository is, and SHA-256.
//
// A method is a row of the table in git-sync-call.cpp and a function in src/index.ts.
#pragma once

#include <string>

namespace gitsync {

// Blocks, so it is called off the JS thread. The reply is
//   { "ok": true, "result": ... }
//   { "ok": false, "error": { "code", "message", "host"?, "fingerprint"? } }
// rather than an exception: an untrusted host key has to reach the screen with its
// fingerprint attached. The codes are those of GitSyncErrorCode in src/index.ts.
std::string call(const std::string &repository, const std::string &method, const std::string &args_json);

} // namespace gitsync
