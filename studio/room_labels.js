// macOS JavaScript for Automation. No browser, external service or developer tools.
ObjC.import("Foundation");
ObjC.import("Vision");

function run(argv) {
  const request = $.VNRecognizeTextRequest.alloc.init;
  request.recognitionLanguages = $(["zh-Hans", "en-US"]);
  request.usesLanguageCorrection = true;
  const url = $.NSURL.fileURLWithPath(argv[0]);
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions(url, $({}));
  const requests = $.NSArray.arrayWithObject(request);
  if (!handler.performRequestsError(requests, Ref())) throw Error("本机文字识别未完成");
  return JSON.stringify(ObjC.unwrap(request.results).map(function (result) {
    const text = result.topCandidates(1).firstObject;
    const box = result.boundingBox;
    // Vision's origin is at bottom left. Return centres relative to top left.
    return {text: ObjC.unwrap(text.string), confidence: text.confidence,
            x: box.origin.x + box.size.width / 2,
            y: 1 - box.origin.y - box.size.height / 2};
  }));
}
