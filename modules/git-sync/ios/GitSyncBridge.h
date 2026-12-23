// AI-generated (Claude)
// Objective-C facade over the git client (cpp/git-sync-call.h), for GitSyncModule.swift.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface GitSyncBridge : NSObject

/// Where the app's repository lives: Application Support, out of the Documents
/// directory the Files app shows.
+ (NSString *)repositoryPath;

/// Runs one git method and returns its reply, both as JSON. Blocks, over the network too.
+ (NSString *)call:(NSString *)method argsJson:(NSString *)argsJson;

@end

NS_ASSUME_NONNULL_END
