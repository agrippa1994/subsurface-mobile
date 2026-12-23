// AI-generated (Claude)
#include "git-sync-call.h"

#include "git-sync-core.h"

#include <nlohmann/json.hpp>

#include <exception>
#include <map>

namespace gitsync {

namespace {

using json = nlohmann::json;

json or_null(const std::optional<std::string> &value)
{
	return value ? json(*value) : json();
}

std::string text(const json &args, const char *key)
{
	return args.at(key).get<std::string>();
}

remote remote_of(const json &args)
{
	const json &server = args.at("remote");
	return { text(server, "url"), text(server, "privateKey"), server.value("passphrase", std::string()),
		 server.value("trustedHostKey", std::string()) };
}

commit_request commit_request_of(const json &args)
{
	commit_request request;
	request.file = text(args, "file");
	request.path_in_repo = text(args, "pathInRepo");
	for (const json &change : args.value("additional", json::array())) {
		const json &source = change.at("source");
		request.additional.push_back(
			{ text(change, "pathInRepo"), source.is_null() ? std::string() : source.get<std::string>() });
	}
	request.branch = text(args, "branch");
	request.parents = args.at("parents").get<std::vector<std::string>>();
	request.message = text(args, "message");
	request.author_name = text(args, "authorName");
	request.author_email = text(args, "authorEmail");
	request.skip_if_unchanged = args.value("skipIfUnchanged", false);
	return request;
}

using method = json (*)(const std::string &repository, const json &args);

const std::map<std::string, method> &methods()
{
	static const std::map<std::string, method> table = {
		{ "resetRepository",
		  [](const std::string &repository, const json &) -> json {
			  reset_repository(repository);
			  return nullptr;
		  } },
		// Where every sync and the status start, so the repository is made here.
		{ "heads",
		  [](const std::string &repository, const json &args) -> json {
			  ensure_repository(repository);
			  const std::string branch = text(args, "branch");
			  return { { "local", or_null(local_head(repository, branch)) },
				   { "remote", or_null(remote_head(repository, branch)) } };
		  } },
		{ "fetch",
		  [](const std::string &repository, const json &args) -> json {
			  return or_null(fetch(repository, text(args, "branch"), remote_of(args)));
		  } },
		{ "push",
		  [](const std::string &repository, const json &args) -> json {
			  push(repository, text(args, "branch"), remote_of(args));
			  return nullptr;
		  } },
		{ "commitFile",
		  [](const std::string &repository, const json &args) -> json {
			  const commit_result result = commit_file(repository, commit_request_of(args));
			  return { { "commit", result.id }, { "created", result.created } };
		  } },
		{ "setBranch",
		  [](const std::string &repository, const json &args) -> json {
			  set_branch(repository, text(args, "branch"), text(args, "commit"));
			  return nullptr;
		  } },
		{ "extractFile",
		  [](const std::string &repository, const json &args) -> json {
			  return extract_file(repository, text(args, "commit"), text(args, "pathInRepo"),
					      text(args, "destination"));
		  } },
		{ "aheadBehind",
		  [](const std::string &repository, const json &args) -> json {
			  const auto [ahead, behind] =
				  ahead_behind(repository, text(args, "local"), text(args, "upstream"));
			  return { { "ahead", ahead }, { "behind", behind } };
		  } },
		{ "describeCommit",
		  [](const std::string &repository, const json &args) -> json {
			  const std::string commit = text(args, "commit");
			  const commit_info info = describe_commit(repository, commit);
			  return { { "id", commit }, { "message", info.summary }, { "time", info.time } };
		  } },
	};
	return table;
}

const char *code_name(error_code code)
{
	switch (code) {
	case error_code::failed:
		break;
	case error_code::unknown_host_key:
		return "unknown-host-key";
	case error_code::host_key_mismatch:
		return "host-key-mismatch";
	case error_code::auth_failed:
		return "auth-failed";
	case error_code::push_rejected:
		return "push-rejected";
	}
	return "failed";
}

json failure(const error &problem)
{
	json details = { { "code", code_name(problem.code) }, { "message", problem.message } };
	if (!problem.host.empty())
		details["host"] = problem.host;
	if (!problem.fingerprint.empty())
		details["fingerprint"] = problem.fingerprint;
	return { { "ok", false }, { "error", std::move(details) } };
}

json reply_to(const std::string &repository, const std::string &name, const std::string &args_json)
{
	try {
		const auto found = methods().find(name);
		if (found == methods().end())
			return failure({ error_code::failed, "Unknown git method " + name });
		return { { "ok", true }, { "result", found->second(repository, json::parse(args_json)) } };
	} catch (const error &problem) {
		return failure(problem);
	} catch (const std::exception &problem) {
		return failure({ error_code::failed, problem.what() });
	}
}

} // namespace

std::string call(const std::string &repository, const std::string &method, const std::string &args_json)
{
	// A server's words and a commit's message need not be UTF-8.
	return reply_to(repository, method, args_json).dump(-1, ' ', false, json::error_handler_t::replace);
}

} // namespace gitsync
