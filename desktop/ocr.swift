import Foundation
import Vision
import ImageIO

// A single image enters via stdin. Only recognized text leaves stdout.
let data = FileHandle.standardInput.readDataToEndOfFile()
guard data.count <= 16 * 1024 * 1024,
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      let type = CGImageSourceGetType(source) as String?,
      ["public.png", "public.jpeg", "public.heic", "public.heif", "org.webmproject.webp"].contains(type),
      let attributes = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString:Any],
      let width = attributes[kCGImagePropertyPixelWidth] as? Int,
      let height = attributes[kCGImagePropertyPixelHeight] as? Int,
      width > 0, height > 0, width <= 24000000 / height else { exit(2) }

let options: [CFString:Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                              kCGImageSourceCreateThumbnailWithTransform: true,
                              kCGImageSourceThumbnailMaxPixelSize: 4096]
guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { exit(2) }
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "en-US"]
request.usesLanguageCorrection = false
do {
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let text = lines.joined(separator: "\n")
    FileHandle.standardOutput.write(Data(text.utf8))
} catch {
    exit(3)
}
