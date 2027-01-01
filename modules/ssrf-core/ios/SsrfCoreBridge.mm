// AI-generated (Claude)
#import "SsrfCoreBridge.h"

#import "SsrfGattDriver.h"

#include "dc/call.h"

// The sink is process-wide; a plain function pointer in C++, a block up here.
static void (^g_event_sink)(NSString *json);

static void forward_event(const std::string &json)
{
  void (^sink)(NSString *) = g_event_sink;
  if (sink) {
    sink([NSString stringWithUTF8String:json.c_str()]);
  }
}

@implementation SsrfCoreBridge

+ (void)setEventSink:(void (^)(NSString *json))sink
{
  [SsrfGattDriver install];
  g_event_sink = [sink copy];
  dc::set_event_sink(forward_event);
}

+ (NSString *)call:(NSString *)method argsJson:(NSString *)argsJson
{
  std::string reply = dc::call(method.UTF8String, argsJson.UTF8String);
  // Always valid UTF-8 (dc::dump replaces what is not), so this cannot return nil.
  return [NSString stringWithUTF8String:reply.c_str()];
}

@end
