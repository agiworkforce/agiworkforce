#import <React/RCTBridgeModule.h>

// Objective-C bridge declaration for the AGIWindowControls Swift module.
@interface RCT_EXTERN_MODULE(AGIWindowControls, NSObject)

RCT_EXTERN_METHOD(getInsets:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

@end
