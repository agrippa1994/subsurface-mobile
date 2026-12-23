// AI-generated (Claude)
// Git for the logbook sync, over libgit2: the same code on iOS and Android, behind
// ios/GitSyncBridge.mm and android/src/main/cpp/git-sync-jni.cpp.
//
// Deliberately small: the sync logic (what to commit, when to merge, what to push) lives
// in TypeScript (src/lib/git/sync.ts). Each function here is one git primitive on the
// app's private repository, which is bare - the logbook is committed straight from the
// app's own file, nothing is ever checked out.
//
// Every function blocks, and is called off the JS thread. They take their turn, since two
// syncs touching one repository at once would race on its refs. All throw gitsync::error.
#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace gitsync {

// The values cross into Swift and Kotlin.
enum class error_code {
	failed = 1,
	// The server's host key is not the one the app was told to trust, or none was.
	// `host` and `fingerprint` (OpenSSH "SHA256:...") say what the server presented.
	unknown_host_key = 2,
	host_key_mismatch = 3,
	auth_failed = 4,
	// The server refused the update, normally because it moved on since the fetch.
	// `reason` has its words.
	push_rejected = 5,
};

struct error {
	error_code code;
	std::string message;
	std::string host = {};
	std::string fingerprint = {};
	std::string reason = {};
};

// Credentials and host trust for one network operation.
//
// `trusted_host_key` is the OpenSSH-style SHA256 fingerprint of the server's host key, or
// empty when the app has not trusted one yet: every connection then fails with
// unknown_host_key, reporting what the server presented, so the user can decide.
struct remote {
	std::string url;
	std::string private_key;
	std::string passphrase;
	std::string trusted_host_key;
};

struct file_change {
	std::string path_in_repo;
	std::string source; // Empty: the file goes.
};

struct commit_request {
	std::string file;
	std::string path_in_repo;
	std::vector<file_change> additional;
	std::string branch;
	std::vector<std::string> parents; // At most two.
	std::string message;
	std::string author_name;
	std::string author_email;
	bool skip_if_unchanged = false;
};

struct commit_result {
	std::string id;
	bool created;
};

struct commit_info {
	std::string summary;
	int64_t time; // Unix seconds.
};

// `repository` is the path of the bare repository, in every function.

// Creates it if there is none yet.
void ensure_repository(const std::string &repository);
// Deletes it. The logbook itself is untouched.
void reset_repository(const std::string &repository);

// Commit id of refs/heads/<branch>, or none if the branch has no commits.
std::optional<std::string> local_head(const std::string &repository, const std::string &branch);
// Commit id of its remote-tracking ref as of the last fetch or push, or none.
std::optional<std::string> remote_head(const std::string &repository, const std::string &branch);

// Fetches <branch>. The server's commit id, or none when it has no such branch (an empty
// repository, say).
std::optional<std::string> fetch(const std::string &repository, const std::string &branch, const remote &from);
// Pushes refs/heads/<branch>, fast-forward only.
void push(const std::string &repository, const std::string &branch, const remote &to);

// Commits the contents of `file` as `path_in_repo`, and the additional files, on top of the
// first parent's tree (every other file there is kept), and points refs/heads/<branch> at
// it. With `skip_if_unchanged` and a single parent whose tree already holds this exact
// content, nothing is committed and the parent is returned.
commit_result commit_file(const std::string &repository, const commit_request &request);

// Points refs/heads/<branch> at `commit` (a fast-forward to a fetched commit).
void set_branch(const std::string &repository, const std::string &branch, const std::string &commit);

// Writes `path_in_repo` as of `commit` to `destination`. False when it has no such file.
bool extract_file(const std::string &repository, const std::string &commit, const std::string &path_in_repo,
		  const std::string &destination);

// How many commits `local` has that `upstream` lacks, and the other way round.
std::pair<size_t, size_t> ahead_behind(const std::string &repository, const std::string &local,
				       const std::string &upstream);

commit_info describe_commit(const std::string &repository, const std::string &commit);

// Defined by each platform's bridge, out of what the system has.
void sha256(const void *data, size_t size, unsigned char digest[32]);

} // namespace gitsync
