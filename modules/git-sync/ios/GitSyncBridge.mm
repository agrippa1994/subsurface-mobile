// AI-generated (Claude)
// NSString and NSError on one side, cpp/git-sync-core.h on the other. Nothing is decided here.
#import "GitSyncBridge.h"

#include "git-sync-core.h"

#include <CommonCrypto/CommonDigest.h>

#include <exception>

NSErrorDomain const GitSyncErrorDomain = @"GitSync";

@implementation GitSyncRemote
@end

void gitsync::sha256(const void *data, size_t size, unsigned char digest[32])
{
  CC_SHA256(data, (CC_LONG)size, digest);
}

static std::string cpp(NSString *string)
{
  return string != nil ? std::string(string.UTF8String) : std::string();
}

static NSString *objc(const std::string &string)
{
  return @(string.c_str());
}

static NSString *objc(const std::optional<std::string> &string)
{
  return string ? objc(*string) : nil;
}

static gitsync::remote cpp(GitSyncRemote *remote)
{
  return { cpp(remote.url), cpp(remote.privateKey), cpp(remote.passphrase), cpp(remote.trustedHostKey) };
}

static NSError *makeError(const gitsync::error &error)
{
  NSMutableDictionary *info = [NSMutableDictionary dictionary];
  info[NSLocalizedDescriptionKey] = objc(error.message);
  if (!error.host.empty()) {
    info[@"host"] = objc(error.host);
  }
  if (!error.fingerprint.empty()) {
    info[@"fingerprint"] = objc(error.fingerprint);
  }
  if (!error.reason.empty()) {
    info[@"reason"] = objc(error.reason);
  }
  return [NSError errorWithDomain:GitSyncErrorDomain code:(NSInteger)error.code userInfo:info];
}

// Runs `body`. What it throws goes into *error, and the answer is then nil or NO.
template <typename Body>
static auto guarded(NSError *__autoreleasing *error, Body body) -> decltype(body())
{
  try {
    return body();
  } catch (const gitsync::error &failure) {
    if (error != NULL) {
      *error = makeError(failure);
    }
  } catch (const std::exception &failure) {
    if (error != NULL) {
      *error = makeError({ gitsync::error_code::failed, failure.what() });
    }
  }
  return {};
}

@implementation GitSyncBridge

+ (NSString *)repositoryPath
{
  NSURL *support = [[NSFileManager defaultManager] URLsForDirectory:NSApplicationSupportDirectory
                                                          inDomains:NSUserDomainMask].firstObject;
  return [support URLByAppendingPathComponent:@"git-sync/logbook.git"].path;
}

+ (BOOL)resetRepository:(NSError **)error
{
  return guarded(error, [&]() -> BOOL {
    gitsync::reset_repository(cpp([self repositoryPath]));
    return YES;
  });
}

+ (BOOL)ensureRepository:(NSError **)error
{
  return guarded(error, [&]() -> BOOL {
    gitsync::ensure_repository(cpp([self repositoryPath]));
    return YES;
  });
}

+ (NSString *)localHeadOfBranch:(NSString *)branch error:(NSError **)error
{
  return guarded(error, [&]() -> NSString * {
    return objc(gitsync::local_head(cpp([self repositoryPath]), cpp(branch)));
  });
}

+ (NSString *)remoteHeadOfBranch:(NSString *)branch error:(NSError **)error
{
  return guarded(error, [&]() -> NSString * {
    return objc(gitsync::remote_head(cpp([self repositoryPath]), cpp(branch)));
  });
}

+ (id)fetchBranch:(NSString *)branch remote:(GitSyncRemote *)remote error:(NSError **)error
{
  return guarded(error, [&]() -> id {
    NSString *head = objc(gitsync::fetch(cpp([self repositoryPath]), cpp(branch), cpp(remote)));
    return head ?: (id)[NSNull null];
  });
}

+ (BOOL)pushBranch:(NSString *)branch remote:(GitSyncRemote *)remote error:(NSError **)error
{
  return guarded(error, [&]() -> BOOL {
    gitsync::push(cpp([self repositoryPath]), cpp(branch), cpp(remote));
    return YES;
  });
}

+ (NSDictionary *)commitFile:(NSString *)file
                      asPath:(NSString *)pathInRepo
                  additional:(NSArray<NSString *> *)additional
                      branch:(NSString *)branch
                     parents:(NSArray<NSString *> *)parents
                     message:(NSString *)message
                  authorName:(NSString *)authorName
                 authorEmail:(NSString *)authorEmail
             skipIfUnchanged:(BOOL)skipIfUnchanged
                       error:(NSError **)error
{
  return guarded(error, [&]() -> NSDictionary * {
    gitsync::commit_request request;
    request.file = cpp(file);
    request.path_in_repo = cpp(pathInRepo);
    for (NSUInteger i = 0; i + 1 < additional.count; i += 2) {
      request.additional.push_back({ cpp(additional[i]), cpp(additional[i + 1]) });
    }
    request.branch = cpp(branch);
    for (NSString *parent in parents) {
      request.parents.push_back(cpp(parent));
    }
    request.message = cpp(message);
    request.author_name = cpp(authorName);
    request.author_email = cpp(authorEmail);
    request.skip_if_unchanged = skipIfUnchanged;
    const gitsync::commit_result result = gitsync::commit_file(cpp([self repositoryPath]), request);
    return @{ @"commit" : objc(result.id), @"created" : @(result.created) };
  });
}

+ (BOOL)setBranch:(NSString *)branch toCommit:(NSString *)commit error:(NSError **)error
{
  return guarded(error, [&]() -> BOOL {
    gitsync::set_branch(cpp([self repositoryPath]), cpp(branch), cpp(commit));
    return YES;
  });
}

+ (NSNumber *)extractPath:(NSString *)pathInRepo
               fromCommit:(NSString *)commit
                   toFile:(NSString *)destination
                    error:(NSError **)error
{
  return guarded(error, [&]() -> NSNumber * {
    return @(gitsync::extract_file(cpp([self repositoryPath]), cpp(commit), cpp(pathInRepo), cpp(destination)));
  });
}

+ (NSDictionary *)aheadBehindLocal:(NSString *)local upstream:(NSString *)upstream error:(NSError **)error
{
  return guarded(error, [&]() -> NSDictionary * {
    const auto [ahead, behind] = gitsync::ahead_behind(cpp([self repositoryPath]), cpp(local), cpp(upstream));
    return @{ @"ahead" : @(ahead), @"behind" : @(behind) };
  });
}

+ (NSDictionary *)describeCommit:(NSString *)commit error:(NSError **)error
{
  return guarded(error, [&]() -> NSDictionary * {
    const gitsync::commit_info info = gitsync::describe_commit(cpp([self repositoryPath]), cpp(commit));
    return @{ @"id" : commit, @"message" : objc(info.summary), @"time" : @(info.time) };
  });
}

@end
