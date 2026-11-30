import ExpoModulesCore
import Vision

public class ExpoOfferOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoOfferOcr")

    AsyncFunction("recognize") { (frameUri: String) throws -> [String: Any] in
      guard let url = URL(string: frameUri), url.isFileURL else {
        throw NSError(
          domain: "ExpoOfferOcr",
          code: 1,
          userInfo: [NSLocalizedDescriptionKey: "Only local image files can be recognized."]
        )
      }

      guard FileManager.default.fileExists(atPath: url.path) else {
        throw NSError(
          domain: "ExpoOfferOcr",
          code: 2,
          userInfo: [NSLocalizedDescriptionKey: "The image file does not exist."]
        )
      }

      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.recognitionLanguages = ["es-ES", "en-US"]
      request.usesLanguageCorrection = true

      let handler = VNImageRequestHandler(url: url, options: [:])
      try handler.perform([request])

      let observations = (request.results ?? []).sorted { first, second in
        if abs(first.boundingBox.midY - second.boundingBox.midY) > 0.015 {
          return first.boundingBox.midY > second.boundingBox.midY
        }
        return first.boundingBox.minX < second.boundingBox.minX
      }
      let lines: [[String: Any]] = observations.compactMap { observation in
        guard let candidate = observation.topCandidates(1).first else {
          return nil
        }

        let box = observation.boundingBox
        return [
          "text": candidate.string,
          "confidence": Double(candidate.confidence),
          "bounds": [
            "left": box.minX,
            "top": 1 - box.maxY,
            "width": box.width,
            "height": box.height
          ]
        ]
      }

      return [
        "text": lines.compactMap { $0["text"] as? String }.joined(separator: "\n"),
        "lines": lines,
        "engine": "vision"
      ]
    }
  }
}
