package expo.modules.offerocr

import android.graphics.Rect
import android.net.Uri
import com.google.android.gms.tasks.Task
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class ExpoOfferOcrModule : Module() {
  private var recognizer: TextRecognizer? = null

  override fun definition() = ModuleDefinition {
    Name("ExpoOfferOcr")

    OnCreate {
      recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    }

    OnDestroy {
      recognizer?.close()
      recognizer = null
    }

    AsyncFunction("recognize") Coroutine { frameUri: String ->
      val uri = Uri.parse(frameUri)
      if (uri.scheme != "file") {
        throw IllegalArgumentException("Only local image files can be recognized.")
      }

      val context = requireNotNull(appContext.reactContext) {
        "React application context is unavailable."
      }
      val image = InputImage.fromFilePath(context, uri)
      val result = requireNotNull(recognizer) {
        "The on-device text recognizer is unavailable."
      }.process(image).awaitResult()
      val lines = result.textBlocks
        .flatMap { it.lines }
        .sortedWith(
          compareBy(
            { it.boundingBox?.top ?: Int.MAX_VALUE },
            { it.boundingBox?.left ?: Int.MAX_VALUE }
          )
        )
        .map { line ->
          val bounds = line.boundingBox
          mapOf(
            "text" to line.text,
            "confidence" to line.confidence.toDouble(),
            "bounds" to bounds?.let { normalizeBounds(it, image.width, image.height) }
          )
        }

      mapOf(
        "text" to result.text,
        "lines" to lines,
        "engine" to "ml_kit_text_v2"
      )
    }
  }

  private fun normalizeBounds(bounds: Rect, width: Int, height: Int): Map<String, Double> =
    mapOf(
      "left" to (bounds.left.toDouble() / width).coerceIn(0.0, 1.0),
      "top" to (bounds.top.toDouble() / height).coerceIn(0.0, 1.0),
      "width" to (bounds.width().toDouble() / width).coerceIn(0.0, 1.0),
      "height" to (bounds.height().toDouble() / height).coerceIn(0.0, 1.0)
    )
}

private suspend fun Task<Text>.awaitResult(): Text =
  suspendCancellableCoroutine { continuation ->
    addOnSuccessListener { result ->
      if (continuation.isActive) {
        continuation.resume(result)
      }
    }
    addOnFailureListener { error ->
      if (continuation.isActive) {
        continuation.resumeWithException(error)
      }
    }
    addOnCanceledListener {
      if (continuation.isActive) {
        continuation.cancel(CancellationException("On-device text recognition was cancelled."))
      }
    }
  }
