// AI-generated (Claude)
// Objective-C facade over the C++ of the dive computer download in ../dc.
//
// This header must stay free of C++ so it can be imported from Swift through
// the module's bridging header. All C++ types live in the .mm implementation.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface SsrfCoreBridge : NSObject

// Everything goes through this one entry point: `method` names the call, `argsJson`
// carries its arguments, and the reply is the JSON envelope described in dc/call.h.
+ (NSString *)call:(NSString *)method argsJson:(NSString *)argsJson;

// Sets where the events of a download and of a scan go, see dc/call.h.
// `sink` is called from background threads, with one JSON object each time.
+ (void)setEventSink:(void (^)(NSString *json))sink;

@end

NS_ASSUME_NONNULL_END
