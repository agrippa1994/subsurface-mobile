// AI-generated (Claude)
#import "GitSyncBridge.h"

#include "git-sync-call.h"
#include "git-sync-core.h"

#include <CommonCrypto/CommonDigest.h>

void gitsync::sha256(const void *data, size_t size, unsigned char digest[32])
{
  CC_SHA256(data, (CC_LONG)size, digest);
}

@implementation GitSyncBridge

+ (NSString *)repositoryPath
{
  NSURL *support = [[NSFileManager defaultManager] URLsForDirectory:NSApplicationSupportDirectory
                                                          inDomains:NSUserDomainMask].firstObject;
  return [support URLByAppendingPathComponent:@"git-sync/logbook.git"].path;
}

+ (NSString *)call:(NSString *)method argsJson:(NSString *)argsJson
{
  const std::string reply =
      gitsync::call([self repositoryPath].UTF8String, method.UTF8String, argsJson.UTF8String);
  // Never nil: the reply is valid UTF-8, whatever a server said.
  return [NSString stringWithUTF8String:reply.c_str()];
}

@end
