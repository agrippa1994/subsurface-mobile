// AI-generated (Claude)
#include "git-sync-core.h"

#include <git2.h>
#include <git2/sys/errors.h>

#include <cstdio>
#include <cstring>
#include <filesystem>
#include <mutex>

namespace gitsync {

namespace {

// Taken by every function of the header, for as long as it runs.
class turn {
public:
	turn() : lock_(mutex())
	{
		static std::once_flag once;
		std::call_once(once, [] { git_libgit2_init(); });
	}

private:
	static std::mutex &mutex()
	{
		static std::mutex mutex;
		return mutex;
	}
	std::lock_guard<std::mutex> lock_;
};

[[noreturn]] void fail(const std::string &message)
{
	throw error{ error_code::failed, message };
}

// libgit2's last error message for a failed call, prefixed with what the app was doing.
error last_git_error(const std::string &what, int code)
{
	const git_error *last = git_error_last();
	std::string detail = last && last->message ? last->message : "error " + std::to_string(code);
	error_code kind = code == GIT_EAUTH	       ? error_code::auth_failed
			  : code == GIT_ENONFASTFORWARD ? error_code::push_rejected
							: error_code::failed;
	return error{ kind, what + ": " + detail };
}

void check(int code, const std::string &what)
{
	if (code < 0)
		throw last_git_error(what, code);
}

std::string oid_string(const git_oid *oid)
{
	char buffer[GIT_OID_MAX_HEXSIZE + 1];
	git_oid_tostr(buffer, sizeof buffer, oid);
	return buffer;
}

git_oid parse_oid(const std::string &value)
{
	git_oid oid;
	check(git_oid_fromstr(&oid, value.c_str()), "Invalid commit id");
	return oid;
}

std::string branch_ref(const std::string &branch)
{
	return "refs/heads/" + branch;
}

std::string tracking_ref(const std::string &branch)
{
	return "refs/remotes/origin/" + branch;
}

// RAII owners for the libgit2 handles a function opens, so every early throw frees them.
template <typename T, void (*Free)(T *)> struct owned {
	T *ptr = nullptr;
	owned() = default;
	owned(const owned &) = delete;
	owned &operator=(const owned &) = delete;
	~owned() { Free(ptr); }
	T **out() { return &ptr; }
	T *get() const { return ptr; }
};
using repo_handle = owned<git_repository, git_repository_free>;
using remote_handle = owned<git_remote, git_remote_free>;
using commit_handle = owned<git_commit, git_commit_free>;
using tree_handle = owned<git_tree, git_tree_free>;
using tree_entry_handle = owned<git_tree_entry, git_tree_entry_free>;
using blob_handle = owned<git_blob, git_blob_free>;
using signature_handle = owned<git_signature, git_signature_free>;
using reference_handle = owned<git_reference, git_reference_free>;

void open_repository(repo_handle &repo, const std::string &path)
{
	check(git_repository_open_bare(repo.out(), path.c_str()), "Could not open the sync repository");
}

// What the libgit2 callbacks of one network operation share. The callbacks run on the
// calling thread, inside git_remote_fetch / git_remote_push.
struct remote_context {
	const remote &server;
	// Whether the key has been offered: libgit2 asks again after a refusal.
	bool key_offered = false;
	// Set by the certificate check when it turns a host key down, so the error can say
	// why instead of libgit2's generic "certificate check failed".
	std::optional<error_code> host_key_problem = {};
	std::string host = {};
	std::string fingerprint = {};
	// First ref the server refused on push, with its reason.
	std::string push_rejection = {};
};

// The fingerprint OpenSSH prints: "SHA256:" and the unpadded base64 digest of the host key
// blob.
std::string fingerprint_of(const unsigned char (&digest)[32])
{
	static const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	std::string out = "SHA256:";
	unsigned int bits = 0;
	int held = 0;
	for (unsigned char byte : digest) {
		bits = bits << 8 | byte;
		for (held += 8; held >= 6; held -= 6)
			out += alphabet[bits >> (held - 6) & 63];
	}
	out += alphabet[bits << (6 - held) & 63]; // 256 bits leave four over.
	return out;
}

int certificate_check(git_cert *cert, int, const char *host, void *payload)
{
	auto *context = static_cast<remote_context *>(payload);
	context->host = host ? host : "";

	if (cert->cert_type != GIT_CERT_HOSTKEY_LIBSSH2) {
		git_error_set_str(GIT_ERROR_SSH, "only SSH remotes are supported");
		return GIT_ECERTIFICATE;
	}
	auto *hostkey = reinterpret_cast<git_cert_hostkey *>(cert);
	unsigned char digest[32];
	if (hostkey->type & GIT_CERT_SSH_SHA256) {
		memcpy(digest, hostkey->hash_sha256, sizeof digest);
	} else if (hostkey->type & GIT_CERT_SSH_RAW) {
		sha256(hostkey->hostkey, hostkey->hostkey_len, digest);
	} else {
		git_error_set_str(GIT_ERROR_SSH, "the server's host key could not be fingerprinted");
		return GIT_ECERTIFICATE;
	}
	context->fingerprint = fingerprint_of(digest);

	const std::string &trusted = context->server.trusted_host_key;
	if (trusted.empty()) {
		context->host_key_problem = error_code::unknown_host_key;
		git_error_set_str(GIT_ERROR_SSH, "the server's host key is not trusted yet");
		return GIT_ECERTIFICATE;
	}
	if (trusted != context->fingerprint) {
		context->host_key_problem = error_code::host_key_mismatch;
		git_error_set_str(GIT_ERROR_SSH, "the server's host key has changed");
		return GIT_ECERTIFICATE;
	}
	return 0;
}

int credentials(git_credential **out, const char *, const char *username_from_url, unsigned int allowed_types,
		void *payload)
{
	auto *context = static_cast<remote_context *>(payload);
	const char *username = username_from_url && *username_from_url ? username_from_url : "git";

	if (allowed_types & GIT_CREDENTIAL_USERNAME)
		return git_credential_username_new(out, username);
	if (allowed_types & GIT_CREDENTIAL_SSH_MEMORY) {
		// One key is all there is, so being asked a second time means it was turned
		// down - and libgit2 would otherwise keep asking.
		if (context->key_offered) {
			git_error_set_str(GIT_ERROR_SSH, "the server did not accept the SSH key");
			return GIT_EAUTH;
		}
		context->key_offered = true;
		const std::string &passphrase = context->server.passphrase;
		// No public key: libssh2 derives it from the private one.
		return git_credential_ssh_key_memory_new(out, username, nullptr, context->server.private_key.c_str(),
							 passphrase.empty() ? nullptr : passphrase.c_str());
	}
	git_error_set_str(GIT_ERROR_SSH, "the server offers no authentication the app supports");
	return GIT_EAUTH;
}

int push_update_reference(const char *refname, const char *status, void *data)
{
	auto *context = static_cast<remote_context *>(data);
	if (status && context->push_rejection.empty())
		context->push_rejection = std::string(refname) + ": " + status;
	return 0;
}

void prepare_callbacks(git_remote_callbacks &callbacks, remote_context &context)
{
	callbacks.credentials = credentials;
	callbacks.certificate_check = certificate_check;
	callbacks.push_update_reference = push_update_reference;
	callbacks.payload = &context;
}

// A network failure, reworded when it was the host key check that ended it.
void check_remote(int code, const std::string &what, const remote_context &context)
{
	if (code >= 0)
		return;
	if (!context.host_key_problem)
		throw last_git_error(what, code);
	const bool unknown = *context.host_key_problem == error_code::unknown_host_key;
	throw error{ *context.host_key_problem,
		     "The host key of " + context.host + (unknown ? " is not trusted yet." : " has changed."),
		     context.host, context.fingerprint };
}

// The "origin" remote, created on first use and re-pointed whenever the URL in the settings
// has changed since.
void lookup_remote(remote_handle &origin, git_repository *repo, const std::string &url)
{
	int code = git_remote_lookup(origin.out(), repo, "origin");
	if (code == GIT_ENOTFOUND) {
		check(git_remote_create(origin.out(), repo, "origin", url.c_str()), "Could not add the remote");
		return;
	}
	check(code, "Could not read the remote");
	if (url == git_remote_url(origin.get()))
		return;
	git_remote_free(origin.ptr);
	origin.ptr = nullptr;
	check(git_remote_set_url(repo, "origin", url.c_str()), "Could not change the remote");
	check(git_remote_lookup(origin.out(), repo, "origin"), "Could not read the remote");
}

std::optional<std::string> resolve_ref(git_repository *repo, const std::string &ref)
{
	git_oid oid;
	int code = git_reference_name_to_id(&oid, repo, ref.c_str());
	if (code == GIT_ENOTFOUND)
		return std::nullopt;
	check(code, "Could not read a branch");
	return oid_string(&oid);
}

std::optional<std::string> head_of(const std::string &repository, const std::string &ref)
{
	const turn mine;
	repo_handle repo;
	open_repository(repo, repository);
	return resolve_ref(repo.get(), ref);
}

void move_branch(git_repository *repo, const std::string &branch, const git_oid &to, const char *why)
{
	const std::string ref = branch_ref(branch);
	reference_handle moved;
	check(git_reference_create(moved.out(), repo, ref.c_str(), &to, 1, why), "Could not move the branch");
	check(git_repository_set_head(repo, ref.c_str()), "Could not set HEAD");
}

git_oid store_file(git_repository *repo, const std::string &path)
{
	std::string content;
	FILE *f = fopen(path.c_str(), "rb");
	if (!f)
		fail("Could not read " + path);
	char buffer[65536];
	size_t n;
	while ((n = fread(buffer, 1, sizeof buffer, f)) > 0)
		content.append(buffer, n);
	const bool complete = !ferror(f);
	fclose(f);
	if (!complete)
		fail("Could not read " + path);

	git_oid blob;
	check(git_blob_create_from_buffer(&blob, repo, content.data(), content.size()), "Could not store " + path);
	return blob;
}

// Atomic: the destination may be the app's working logbook.
void write_file(const std::string &path, const void *data, size_t size)
{
	const std::string temp = path + ".git-sync-tmp";
	FILE *f = fopen(temp.c_str(), "wb");
	bool ok = f != nullptr;
	if (f) {
		ok = fwrite(data, 1, size, f) == size;
		ok = fflush(f) == 0 && ok;
		ok = fclose(f) == 0 && ok;
	}
	if (!ok || rename(temp.c_str(), path.c_str()) != 0) {
		remove(temp.c_str());
		fail("Could not write " + path);
	}
}

} // namespace

void ensure_repository(const std::string &repository)
{
	const turn mine;
	std::error_code ignored;
	if (std::filesystem::exists(repository + "/HEAD", ignored))
		return;
	repo_handle repo;
	check(git_repository_init(repo.out(), repository.c_str(), 1), "Could not create the sync repository");
}

void reset_repository(const std::string &repository)
{
	const turn mine;
	std::error_code problem;
	std::filesystem::remove_all(repository, problem);
	if (problem)
		fail("Could not delete the sync repository: " + problem.message());
}

std::optional<std::string> local_head(const std::string &repository, const std::string &branch)
{
	return head_of(repository, branch_ref(branch));
}

std::optional<std::string> remote_head(const std::string &repository, const std::string &branch)
{
	return head_of(repository, tracking_ref(branch));
}

std::optional<std::string> fetch(const std::string &repository, const std::string &branch, const remote &from)
{
	const turn mine;
	remote_context context{ from };
	repo_handle repo;
	remote_handle origin;
	open_repository(repo, repository);
	lookup_remote(origin, repo.get(), from.url);

	// Just the one branch, force-updated: the tracking ref mirrors the server, whatever it
	// did to its history.
	std::string spec = "+" + branch_ref(branch) + ":" + tracking_ref(branch);
	char *specs[] = { spec.data() };
	git_strarray refspecs = { specs, 1 };

	git_fetch_options options = GIT_FETCH_OPTIONS_INIT;
	prepare_callbacks(options.callbacks, context);
	// Prune, so a branch deleted on the server stops looking present here.
	options.prune = GIT_FETCH_PRUNE;

	check_remote(git_remote_fetch(origin.get(), &refspecs, &options, "fetch"), "Fetch failed", context);
	return resolve_ref(repo.get(), tracking_ref(branch));
}

void push(const std::string &repository, const std::string &branch, const remote &to)
{
	const turn mine;
	remote_context context{ to };
	repo_handle repo;
	remote_handle origin;
	open_repository(repo, repository);
	lookup_remote(origin, repo.get(), to.url);

	// No "+": a push that is not a fast-forward of the server's branch is refused rather
	// than overwriting what another device pushed.
	std::string spec = branch_ref(branch) + ":" + branch_ref(branch);
	char *specs[] = { spec.data() };
	git_strarray refspecs = { specs, 1 };

	git_push_options options = GIT_PUSH_OPTIONS_INIT;
	prepare_callbacks(options.callbacks, context);

	check_remote(git_remote_push(origin.get(), &refspecs, &options), "Push failed", context);
	if (!context.push_rejection.empty())
		throw error{ error_code::push_rejected, "The server refused the push (" + context.push_rejection + ").",
			     {}, {}, context.push_rejection };
}

commit_result commit_file(const std::string &repository, const commit_request &request)
{
	const turn mine;
	const std::vector<std::string> &ids = request.parents;
	if (ids.size() > 2)
		fail("A commit has at most two parents here.");

	repo_handle repo;
	open_repository(repo, repository);
	commit_handle parents[2];
	const git_commit *parent_ptrs[2] = { nullptr, nullptr };
	for (size_t i = 0; i < ids.size(); ++i) {
		git_oid oid = parse_oid(ids[i]);
		check(git_commit_lookup(parents[i].out(), repo.get(), &oid), "Unknown parent commit");
		parent_ptrs[i] = parents[i].get();
	}
	tree_handle base_tree;
	if (parents[0].get())
		check(git_commit_tree(base_tree.out(), parents[0].get()), "Could not read a tree");

	std::vector<git_tree_update> updates;
	updates.reserve(1 + request.additional.size());
	auto change = [&](const std::string &path_in_repo, const std::string &source) {
		git_tree_update update = {};
		update.path = path_in_repo.c_str();
		update.action = source.empty() ? GIT_TREE_UPDATE_REMOVE : GIT_TREE_UPDATE_UPSERT;
		if (!source.empty()) {
			update.id = store_file(repo.get(), source);
			update.filemode = GIT_FILEMODE_BLOB;
		}
		updates.push_back(update);
	};
	if (request.file.empty())
		fail("There is no logbook to commit.");
	change(request.path_in_repo, request.file);
	for (const file_change &extra : request.additional)
		change(extra.path_in_repo, extra.source);

	git_oid tree_id;
	tree_handle tree;
	check(git_tree_create_updated(&tree_id, repo.get(), base_tree.get(), updates.size(), updates.data()),
	      "Could not build the tree");
	check(git_tree_lookup(tree.out(), repo.get(), &tree_id), "Could not read the tree");

	if (request.skip_if_unchanged && ids.size() == 1 && git_oid_equal(&tree_id, git_tree_id(base_tree.get())))
		return { ids[0], false };

	signature_handle signature;
	check(git_signature_now(signature.out(), request.author_name.c_str(), request.author_email.c_str()),
	      "Invalid author");
	git_oid commit_id;
	check(git_commit_create(&commit_id, repo.get(), nullptr, signature.get(), signature.get(), "UTF-8",
				request.message.c_str(), tree.get(), ids.size(), parent_ptrs),
	      "Could not commit the logbook");
	move_branch(repo.get(), request.branch, commit_id, "commit");
	return { oid_string(&commit_id), true };
}

void set_branch(const std::string &repository, const std::string &branch, const std::string &commit)
{
	const turn mine;
	repo_handle repo;
	open_repository(repo, repository);
	move_branch(repo.get(), branch, parse_oid(commit), "fast-forward");
}

bool extract_file(const std::string &repository, const std::string &commit, const std::string &path_in_repo,
		  const std::string &destination)
{
	const turn mine;
	repo_handle repo;
	open_repository(repo, repository);
	git_oid oid = parse_oid(commit);
	commit_handle found;
	tree_handle tree;
	check(git_commit_lookup(found.out(), repo.get(), &oid), "Unknown commit");
	check(git_commit_tree(tree.out(), found.get()), "Could not read a tree");
	tree_entry_handle entry;
	int code = git_tree_entry_bypath(entry.out(), tree.get(), path_in_repo.c_str());
	if (code == GIT_ENOTFOUND)
		return false;
	check(code, "Could not find the logbook");
	if (git_tree_entry_type(entry.get()) != GIT_OBJECT_BLOB)
		return false;
	blob_handle blob;
	check(git_blob_lookup(blob.out(), repo.get(), git_tree_entry_id(entry.get())), "Could not read the logbook");
	write_file(destination, git_blob_rawcontent(blob.get()), static_cast<size_t>(git_blob_rawsize(blob.get())));
	return true;
}

std::pair<size_t, size_t> ahead_behind(const std::string &repository, const std::string &local,
				       const std::string &upstream)
{
	const turn mine;
	repo_handle repo;
	open_repository(repo, repository);
	git_oid local_id = parse_oid(local);
	git_oid upstream_id = parse_oid(upstream);
	size_t ahead = 0, behind = 0;
	check(git_graph_ahead_behind(&ahead, &behind, repo.get(), &local_id, &upstream_id),
	      "Could not compare branches");
	return { ahead, behind };
}

commit_info describe_commit(const std::string &repository, const std::string &commit)
{
	const turn mine;
	repo_handle repo;
	open_repository(repo, repository);
	git_oid oid = parse_oid(commit);
	commit_handle found;
	check(git_commit_lookup(found.out(), repo.get(), &oid), "Unknown commit");
	const char *summary = git_commit_summary(found.get());
	return { summary ? summary : "", static_cast<int64_t>(git_commit_time(found.get())) };
}

} // namespace gitsync
