// AI-generated (Claude)
// JNI facade over the git client (cpp/git-sync-call.h), the Android counterpart of
// ios/GitSyncBridge.mm. Called from GitSyncModule.kt.

#include "git-sync-call.h"
#include "git-sync-core.h"

#include <jni.h>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/sha.h>

#include <string>

void gitsync::sha256(const void *data, size_t size, unsigned char digest[32])
{
	SHA256(static_cast<const unsigned char *>(data), size, digest);
}

namespace {

// Text crosses as the bytes of its UTF-8: the strings of JNI are in an encoding of its own.
std::string to_cpp(JNIEnv *env, jbyteArray bytes)
{
	std::string out(static_cast<size_t>(env->GetArrayLength(bytes)), '\0');
	env->GetByteArrayRegion(bytes, 0, static_cast<jsize>(out.size()), reinterpret_cast<jbyte *>(out.data()));
	return out;
}

jbyteArray to_java(JNIEnv *env, const void *data, size_t size)
{
	jbyteArray out = env->NewByteArray(static_cast<jsize>(size));
	if (out != nullptr)
		env->SetByteArrayRegion(out, 0, static_cast<jsize>(size), static_cast<const jbyte *>(data));
	return out;
}

} // namespace

extern "C" JNIEXPORT jbyteArray JNICALL Java_expo_modules_gitsync_GitSyncModule_nativeCall(
	JNIEnv *env, jclass, jbyteArray repository, jbyteArray method, jbyteArray args_json)
{
	const std::string reply = gitsync::call(to_cpp(env, repository), to_cpp(env, method), to_cpp(env, args_json));
	return to_java(env, reply.data(), reply.size());
}

// A fresh Ed25519 key: the 32 bytes of the seed, then those of the public key. Null if none
// could be made. libcrypto is already linked for libssh2, and Android's own Ed25519 needs
// API 33. On iOS CryptoKit makes it.
extern "C" JNIEXPORT jbyteArray JNICALL Java_expo_modules_gitsync_GitSyncModule_nativeGenerateEd25519(JNIEnv *env,
												      jclass)
{
	EVP_PKEY *key = nullptr;
	EVP_PKEY_CTX *ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_ED25519, nullptr);
	bool ok = ctx != nullptr && EVP_PKEY_keygen_init(ctx) == 1 && EVP_PKEY_keygen(ctx, &key) == 1;
	EVP_PKEY_CTX_free(ctx);
	unsigned char pair[64];
	size_t seed_size = 32, public_size = 32;
	ok = ok && EVP_PKEY_get_raw_private_key(key, pair, &seed_size) == 1 &&
	     EVP_PKEY_get_raw_public_key(key, pair + 32, &public_size) == 1 && seed_size == 32 && public_size == 32;
	EVP_PKEY_free(key);
	jbyteArray out = ok ? to_java(env, pair, sizeof pair) : nullptr;
	OPENSSL_cleanse(pair, sizeof pair);
	return out;
}
