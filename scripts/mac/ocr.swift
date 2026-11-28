// swift scripts/mac/ocr.swift <image.png>
// Prints JSON: every line of text macOS's Vision reads in the image, with its
// box in image pixels (origin top left). On macOS the apps' web views can't
// be driven through DevTools and don't show their contents to the
// accessibility API, so what to click and mark is found by reading the screen.
import AppKit
import Foundation
import Vision

let path = CommandLine.arguments[1]
guard let image = NSImage(contentsOfFile: path),
      let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  FileHandle.standardError.write("can't read \(path)\n".data(using: .utf8)!)
  exit(1)
}
let W = Double(cg.width), H = Double(cg.height)
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "en-US"]
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: cg).perform([request])
var out: [[String: Any]] = []
for obs in request.results ?? [] {
  guard let top = obs.topCandidates(1).first else { continue }
  let b = obs.boundingBox
  out.append(["text": top.string, "x": b.minX * W, "y": (1 - b.maxY) * H, "width": b.width * W, "height": b.height * H])
}
let data = try JSONSerialization.data(withJSONObject: out, options: [])
print(String(data: data, encoding: .utf8)!)
