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
let W = cg.width, H = cg.height

/** The lines in one part of the image, in whole-image pixels. */
func lines(_ r: CGRect) throws -> [[String: Any]] {
  let part = cg.cropping(to: r)!
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.recognitionLanguages = ["zh-Hans", "en-US"]
  request.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: part).perform([request])
  return (request.results ?? []).compactMap { obs in
    guard let top = obs.topCandidates(1).first else { return nil }
    let b = obs.boundingBox
    return ["text": top.string, "x": Double(r.minX + b.minX * r.width), "y": Double(r.minY + (1 - b.maxY) * r.height),
            "width": Double(b.width * r.width), "height": Double(b.height * r.height)]
  }
}

// The whole image, then overlapping tiles: on a big screen Vision skips short
// labels on small buttons that it reads in a smaller picture. A tile's line
// is kept when the whole-image pass has nothing at its place.
var out = try lines(CGRect(x: 0, y: 0, width: W, height: H))
let tw = W / 3 + 120, th = H / 3 + 120
for ty in stride(from: 0, to: H, by: H / 3) {
  for tx in stride(from: 0, to: W, by: W / 3) {
    let r = CGRect(x: tx, y: ty, width: min(tw, W - tx), height: min(th, H - ty))
    if r.width < 40 || r.height < 40 { continue }
    for l in try lines(r) {
      let cx = (l["x"] as! Double) + (l["width"] as! Double) / 2, cy = (l["y"] as! Double) + (l["height"] as! Double) / 2
      let taken = out.contains { o in
        let x = o["x"] as! Double, y = o["y"] as! Double
        return cx >= x - 4 && cx <= x + (o["width"] as! Double) + 4 && cy >= y - 4 && cy <= y + (o["height"] as! Double) + 4
      }
      if !taken { out.append(l) }
    }
  }
}
let data = try JSONSerialization.data(withJSONObject: out, options: [])
print(String(data: data, encoding: .utf8)!)
