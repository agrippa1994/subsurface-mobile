// AI-generated (Claude)
// Host adapter for GitSyncBridge: git-bridge <repository> <method> <args-json> prints the
// reply. Only the location of the private repository is redirected.
#import "GitSyncBridge.h"
#import <objc/runtime.h>

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 4) return 2;
    NSString *path = @(argv[1]);
    Method method = class_getClassMethod(GitSyncBridge.class, @selector(repositoryPath));
    method_setImplementation(method, imp_implementationWithBlock(^NSString *(id self) { return path; }));
    puts([GitSyncBridge call:@(argv[2]) argsJson:@(argv[3])].UTF8String);
  }
  return 0;
}
