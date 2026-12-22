// AI-generated (Claude)
// Objective-C facade over the pure C++ core in ../cpp.
//
// This header must stay free of C++ so it can be imported from Swift through
// the module's bridging header. All C++ types live in the .mm implementation.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface SsrfCoreBridge : NSObject

// The whole core API: `method` names the call, `argsJson` carries its
// arguments, and the reply is the JSON envelope described in cpp/api.h.
// Deliberately one entry point - see cpp/API.md.
+ (NSString *)call:(NSString *)method argsJson:(NSString *)argsJson;

// Sets where the core's pushed events (download progress, scan results) go.
// `sink` is called from background threads, with one JSON object each time.
+ (void)setEventSink:(void (^)(NSString *json))sink;

@end

NS_ASSUME_NONNULL_END
