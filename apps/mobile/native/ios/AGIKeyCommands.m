#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// Objective-C bridge declaration for the AGIKeyCommands Swift module.
@interface RCT_EXTERN_MODULE(AGIKeyCommands, RCTEventEmitter)

RCT_EXTERN_METHOD(update:(NSDictionary *)state)

@end
