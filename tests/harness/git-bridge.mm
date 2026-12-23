// AI-generated (Claude)
// Host adapter for GitSyncBridge. Redirect only the private repository location.
#import "GitSyncBridge.h"
#import <objc/runtime.h>

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 4) return 2;
    NSString *path = @(argv[1]);
    Method method = class_getClassMethod(GitSyncBridge.class, @selector(repositoryPath));
    method_setImplementation(method, imp_implementationWithBlock(^NSString *(id self) { return path; }));
    NSString *op = @(argv[2]);
    NSError *error = nil;
    NSArray *a = [NSJSONSerialization JSONObjectWithData:[@(argv[3]) dataUsingEncoding:NSUTF8StringEncoding]
                                                 options:0 error:&error];
    if (!a || ![GitSyncBridge ensureRepository:&error]) { NSLog(@"%@",error); return 1; }
    id result = nil;
    if ([op isEqual:@"heads"]) {
      result = @{@"local":[GitSyncBridge localHeadOfBranch:a[0] error:&error] ?: NSNull.null,
                 @"remote":[GitSyncBridge remoteHeadOfBranch:a[0] error:&error] ?: NSNull.null};
    } else if ([op isEqual:@"fetch"] || [op isEqual:@"push"]) {
      GitSyncRemote *remote = [GitSyncRemote new];
      remote.url = a[1][@"url"];
      remote.privateKey = @"";
      if ([op isEqual:@"fetch"]) result = [GitSyncBridge fetchBranch:a[0] remote:remote error:&error];
      else result = @([GitSyncBridge pushBranch:a[0] remote:remote error:&error]);
    } else if ([op isEqual:@"commitFile"]) {
      NSDictionary *d = a[0];
      result = [GitSyncBridge commitFile:d[@"file"] asPath:d[@"pathInRepo"] additional:d[@"additional"]
                                  branch:d[@"branch"] parents:d[@"parents"] message:d[@"message"]
                              authorName:d[@"authorName"] authorEmail:d[@"authorEmail"]
                         skipIfUnchanged:[d[@"skipIfUnchanged"] boolValue] error:&error];
    } else if ([op isEqual:@"extractFile"]) {
      result = [GitSyncBridge extractPath:a[1] fromCommit:a[0] toFile:a[2] error:&error];
    } else if ([op isEqual:@"setBranch"]) {
      result = @([GitSyncBridge setBranch:a[0] toCommit:a[1] error:&error]);
    } else if ([op isEqual:@"aheadBehind"]) {
      result = [GitSyncBridge aheadBehindLocal:a[0] upstream:a[1] error:&error];
    }
    if (error || !result) { NSLog(@"%@ %@",op,error); return 1; }
    NSData *data = [NSJSONSerialization dataWithJSONObject:result options:NSJSONWritingFragmentsAllowed error:&error];
    fwrite(data.bytes,1,data.length,stdout);
  }
  return 0;
}
