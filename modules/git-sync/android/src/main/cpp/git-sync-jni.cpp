// AI-generated (Claude)
// JNI on one side, cpp/git-sync-core.h on the other. Nothing is decided here.
//
// Failures are thrown as expo.modules.gitsync.GitSyncException, carrying the same codes
// and details the iOS bridge puts in its NSError, so GitSyncModule.kt can build the
// identical envelope.

#include "git-sync-core.h"

#include <jni.h>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/sha.h>

#include <exception>
#include <string>
#include <vector>

void gitsync::sha256(const void *data, size_t size, unsigned char digest[32])
{
	SHA256(static_cast<const unsigned char *>(data), size, digest);
}

namespace {

jstring to_java(JNIEnv *env, const std::string &value)
{
	return env->NewStringUTF(value.c_str());
}

jstring to_java(JNIEnv *env, const std::optional<std::string> &value)
{
	return value ? to_java(env, *value) : nullptr;
}

jobjectArray to_java(JNIEnv *env, const std::vector<std::string> &values)
{
	jobjectArray out = env->NewObjectArray(static_cast<jsize>(values.size()), env->FindClass("java/lang/String"),
					       nullptr);
	for (size_t i = 0; i < values.size(); ++i)
		env->SetObjectArrayElement(out, static_cast<jsize>(i), to_java(env, values[i]));
	return out;
}

std::string to_cpp(JNIEnv *env, jstring value)
{
	if (value == nullptr)
		return {};
	const char *chars = env->GetStringUTFChars(value, nullptr);
	std::string out(chars);
	env->ReleaseStringUTFChars(value, chars);
	return out;
}

std::vector<std::string> to_cpp(JNIEnv *env, jobjectArray values)
{
	std::vector<std::string> out;
	for (jsize i = 0; i < env->GetArrayLength(values); ++i) {
		auto value = static_cast<jstring>(env->GetObjectArrayElement(values, i));
		out.push_back(to_cpp(env, value));
		env->DeleteLocalRef(value);
	}
	return out;
}

void throw_java(JNIEnv *env, const gitsync::error &error)
{
	jclass cls = env->FindClass("expo/modules/gitsync/GitSyncException");
	jmethodID ctor = env->GetMethodID(
		cls, "<init>", "(ILjava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V");
	auto detail = [env](const std::string &s) -> jstring { return s.empty() ? nullptr : to_java(env, s); };
	env->Throw(static_cast<jthrowable>(env->NewObject(cls, ctor, static_cast<jint>(error.code),
							  to_java(env, error.message), detail(error.host),
							  detail(error.fingerprint), detail(error.reason))));
}

// Runs `body`. What it throws becomes a Java exception, and the answer is then null or 0.
template <typename Body> auto guarded(JNIEnv *env, Body body) -> decltype(body())
{
	try {
		return body();
	} catch (const gitsync::error &error) {
		throw_java(env, error);
	} catch (const std::exception &error) {
		throw_java(env, { gitsync::error_code::failed, error.what() });
	}
	return decltype(body())();
}

} // namespace

// A static native method of GitSyncModule.
#define BRIDGE(result, name) extern "C" JNIEXPORT result JNICALL Java_expo_modules_gitsync_GitSyncModule_##name

BRIDGE(void, nativeEnsureRepository)(JNIEnv *env, jclass, jstring path)
{
	guarded(env, [&] { gitsync::ensure_repository(to_cpp(env, path)); });
}

BRIDGE(void, nativeResetRepository)(JNIEnv *env, jclass, jstring path)
{
	guarded(env, [&] { gitsync::reset_repository(to_cpp(env, path)); });
}

BRIDGE(jstring, nativeLocalHead)(JNIEnv *env, jclass, jstring path, jstring branch)
{
	return guarded(env, [&] { return to_java(env, gitsync::local_head(to_cpp(env, path), to_cpp(env, branch))); });
}

BRIDGE(jstring, nativeRemoteHead)(JNIEnv *env, jclass, jstring path, jstring branch)
{
	return guarded(env, [&] { return to_java(env, gitsync::remote_head(to_cpp(env, path), to_cpp(env, branch))); });
}

BRIDGE(jstring, nativeFetch)(JNIEnv *env, jclass, jstring path, jstring branch, jstring url, jstring key,
			     jstring passphrase, jstring trusted)
{
	return guarded(env, [&] {
		const gitsync::remote from{ to_cpp(env, url), to_cpp(env, key), to_cpp(env, passphrase),
					    to_cpp(env, trusted) };
		return to_java(env, gitsync::fetch(to_cpp(env, path), to_cpp(env, branch), from));
	});
}

BRIDGE(void, nativePush)(JNIEnv *env, jclass, jstring path, jstring branch, jstring url, jstring key,
			 jstring passphrase, jstring trusted)
{
	guarded(env, [&] {
		const gitsync::remote to{ to_cpp(env, url), to_cpp(env, key), to_cpp(env, passphrase),
					  to_cpp(env, trusted) };
		gitsync::push(to_cpp(env, path), to_cpp(env, branch), to);
	});
}

// `additional`: path in the repository, source, and so on. [commit id, "true" | "false" (created)]
BRIDGE(jobjectArray, nativeCommitFile)(JNIEnv *env, jclass, jstring path, jstring file, jstring path_in_repo,
				       jstring branch, jobjectArray parents, jstring message, jstring author_name,
				       jstring author_email, jboolean skip_if_unchanged, jobjectArray additional)
{
	return guarded(env, [&] {
		gitsync::commit_request request;
		request.file = to_cpp(env, file);
		request.path_in_repo = to_cpp(env, path_in_repo);
		const std::vector<std::string> extra = to_cpp(env, additional);
		for (size_t i = 0; i + 1 < extra.size(); i += 2)
			request.additional.push_back({ extra[i], extra[i + 1] });
		request.branch = to_cpp(env, branch);
		request.parents = to_cpp(env, parents);
		request.message = to_cpp(env, message);
		request.author_name = to_cpp(env, author_name);
		request.author_email = to_cpp(env, author_email);
		request.skip_if_unchanged = skip_if_unchanged;
		const gitsync::commit_result result = gitsync::commit_file(to_cpp(env, path), request);
		return to_java(env, std::vector<std::string>{ result.id, result.created ? "true" : "false" });
	});
}

BRIDGE(void, nativeSetBranch)(JNIEnv *env, jclass, jstring path, jstring branch, jstring commit)
{
	guarded(env, [&] { gitsync::set_branch(to_cpp(env, path), to_cpp(env, branch), to_cpp(env, commit)); });
}

BRIDGE(jboolean, nativeExtractFile)(JNIEnv *env, jclass, jstring path, jstring commit, jstring path_in_repo,
				    jstring destination)
{
	return guarded(env, [&]() -> jboolean {
		return gitsync::extract_file(to_cpp(env, path), to_cpp(env, commit), to_cpp(env, path_in_repo),
					     to_cpp(env, destination));
	});
}

// [ahead, behind]
BRIDGE(jlongArray, nativeAheadBehind)(JNIEnv *env, jclass, jstring path, jstring local, jstring upstream)
{
	return guarded(env, [&] {
		const auto [ahead, behind] =
			gitsync::ahead_behind(to_cpp(env, path), to_cpp(env, local), to_cpp(env, upstream));
		const jlong values[2] = { static_cast<jlong>(ahead), static_cast<jlong>(behind) };
		jlongArray out = env->NewLongArray(2);
		env->SetLongArrayRegion(out, 0, 2, values);
		return out;
	});
}

// [summary, unix time]
BRIDGE(jobjectArray, nativeDescribeCommit)(JNIEnv *env, jclass, jstring path, jstring commit)
{
	return guarded(env, [&] {
		const gitsync::commit_info info = gitsync::describe_commit(to_cpp(env, path), to_cpp(env, commit));
		return to_java(env, std::vector<std::string>{ info.summary, std::to_string(info.time) });
	});
}

// A fresh Ed25519 key: [seed (32 bytes), public key (32 bytes)]. libcrypto is already
// linked for libssh2, and Android's own Ed25519 needs API 33. On iOS CryptoKit makes it.
BRIDGE(jobjectArray, nativeGenerateEd25519)(JNIEnv *env, jclass)
{
	return guarded(env, [&] {
		EVP_PKEY *key = nullptr;
		EVP_PKEY_CTX *ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_ED25519, nullptr);
		bool ok = ctx != nullptr && EVP_PKEY_keygen_init(ctx) == 1 && EVP_PKEY_keygen(ctx, &key) == 1;
		EVP_PKEY_CTX_free(ctx);
		unsigned char seed[32], pub[32];
		size_t seed_len = sizeof seed, pub_len = sizeof pub;
		ok = ok && EVP_PKEY_get_raw_private_key(key, seed, &seed_len) == 1 &&
		     EVP_PKEY_get_raw_public_key(key, pub, &pub_len) == 1 && seed_len == 32 && pub_len == 32;
		EVP_PKEY_free(key);
		if (!ok)
			throw gitsync::error{ gitsync::error_code::failed, "Could not generate an SSH key" };

		jobjectArray out = env->NewObjectArray(2, env->FindClass("[B"), nullptr);
		jbyteArray s = env->NewByteArray(32);
		env->SetByteArrayRegion(s, 0, 32, reinterpret_cast<const jbyte *>(seed));
		jbyteArray p = env->NewByteArray(32);
		env->SetByteArrayRegion(p, 0, 32, reinterpret_cast<const jbyte *>(pub));
		env->SetObjectArrayElement(out, 0, s);
		env->SetObjectArrayElement(out, 1, p);
		OPENSSL_cleanse(seed, sizeof seed);
		return out;
	});
}
