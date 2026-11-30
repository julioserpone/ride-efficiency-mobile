package expo.modules.offermediaprojector

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean

class ExpoOfferMediaProjectorModule : Module() {
  private lateinit var consentLauncher: AppContextActivityResultLauncher<Boolean, ScreenCaptureConsentResult>
  @Volatile
  private var captureServiceRunning = false
  private val consentInProgress = AtomicBoolean(false)
  @Volatile
  private var hasFrameListener = false
  private var receiverRegistered = false

  private val eventReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (intent.action) {
        ProjectionContract.ACTION_FRAME_AVAILABLE -> {
          val uri = intent.getStringExtra(ProjectionContract.EXTRA_FRAME_URI) ?: return
          sendEvent(
            ProjectionContract.EVENT_FRAME_AVAILABLE,
            mapOf(
              "uri" to uri,
              "width" to intent.getIntExtra(ProjectionContract.EXTRA_WIDTH, 0),
              "height" to intent.getIntExtra(ProjectionContract.EXTRA_HEIGHT, 0),
              "capturedAt" to intent.getLongExtra(ProjectionContract.EXTRA_CAPTURED_AT, 0L)
            )
          )
        }

        ProjectionContract.ACTION_CAPTURE_STOPPED -> {
          captureServiceRunning = false
          sendEvent(
            ProjectionContract.EVENT_CAPTURE_STOPPED,
            mapOf("reason" to intent.getStringExtra(ProjectionContract.EXTRA_REASON).orEmpty())
          )
        }

        ProjectionContract.ACTION_CAPTURE_ERROR -> {
          captureServiceRunning = false
          sendEvent(
            ProjectionContract.EVENT_CAPTURE_ERROR,
            mapOf(
              "code" to intent.getStringExtra(ProjectionContract.EXTRA_ERROR_CODE).orEmpty(),
              "message" to intent.getStringExtra(ProjectionContract.EXTRA_ERROR_MESSAGE).orEmpty()
            )
          )
        }
      }
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React application context is unavailable." }

  override fun definition() = ModuleDefinition {
    Name("ExpoOfferMediaProjector")

    Events(
      ProjectionContract.EVENT_FRAME_AVAILABLE,
      ProjectionContract.EVENT_CAPTURE_STOPPED,
      ProjectionContract.EVENT_CAPTURE_ERROR
    )

    OnCreate {
      registerEventReceiver()
    }

    OnDestroy {
      if (captureServiceRunning) {
        context.stopService(Intent(context, OfferProjectionService::class.java))
      }
      if (receiverRegistered) {
        context.unregisterReceiver(eventReceiver)
        receiverRegistered = false
      }
    }

    OnStartObserving(ProjectionContract.EVENT_FRAME_AVAILABLE) {
      hasFrameListener = true
      updateFrameListener(true)
    }

    OnStopObserving(ProjectionContract.EVENT_FRAME_AVAILABLE) {
      hasFrameListener = false
      updateFrameListener(false)
    }

    RegisterActivityContracts {
      consentLauncher = registerForActivityResult(ScreenCaptureConsentContract())
    }

    AsyncFunction("startCapture") Coroutine { ->
      if (captureServiceRunning || !consentInProgress.compareAndSet(false, true)) {
        throw IllegalStateException("Screen capture is already active or awaiting consent.")
      }

      try {
        val activity = appContext.throwingActivity
        val result = consentLauncher.launch(true)

        if (result.resultCode != android.app.Activity.RESULT_OK || result.data == null) {
          return@Coroutine false
        }

        val serviceIntent = OfferProjectionService.createStartIntent(
          activity,
          result.resultCode,
          result.data,
          hasFrameListener
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          ContextCompat.startForegroundService(activity, serviceIntent)
        } else {
          activity.startService(serviceIntent)
        }

        captureServiceRunning = true
        true
      } finally {
        consentInProgress.set(false)
      }
    }

    AsyncFunction("stopCapture") {
      if (captureServiceRunning) {
        context.startService(
          Intent(context, OfferProjectionService::class.java)
            .setAction(ProjectionContract.ACTION_STOP)
        )
      }
    }

    AsyncFunction("deleteFrame") { frameUri: String ->
      val uri = Uri.parse(frameUri)
      if (uri.scheme != "file") {
        throw IllegalArgumentException("Only local frame files can be deleted.")
      }

      val frameFile = File(uri.path ?: throw IllegalArgumentException("Frame URI has no path."))
        .canonicalFile
      val frameDirectory = File(context.cacheDir, ProjectionContract.FRAME_DIRECTORY_NAME)
        .canonicalFile

      if (frameFile.parentFile != frameDirectory) {
        throw IllegalArgumentException("The frame URI is outside the capture cache directory.")
      }

      if (frameFile.exists() && !frameFile.delete()) {
        throw IOException("The temporary capture frame could not be deleted.")
      }
    }
  }

  private fun registerEventReceiver() {
    val filter = IntentFilter().apply {
      addAction(ProjectionContract.ACTION_FRAME_AVAILABLE)
      addAction(ProjectionContract.ACTION_CAPTURE_STOPPED)
      addAction(ProjectionContract.ACTION_CAPTURE_ERROR)
    }

    ContextCompat.registerReceiver(
      context,
      eventReceiver,
      filter,
      ContextCompat.RECEIVER_NOT_EXPORTED
    )
    receiverRegistered = true
  }

  private fun updateFrameListener(isObserving: Boolean) {
    if (!captureServiceRunning) {
      return
    }

    context.startService(
      Intent(context, OfferProjectionService::class.java)
        .setAction(ProjectionContract.ACTION_SET_FRAME_LISTENER)
        .putExtra(ProjectionContract.EXTRA_HAS_FRAME_LISTENER, isObserving)
    )
  }
}

internal data class ScreenCaptureConsentResult(
  val resultCode: Int,
  val data: Intent?
)

internal class ScreenCaptureConsentContract :
  expo.modules.kotlin.activityresult.AppContextActivityResultContract<Boolean, ScreenCaptureConsentResult> {
  override fun createIntent(context: Context, input: Boolean): Intent {
    val manager = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    return manager.createScreenCaptureIntent()
  }

  override fun parseResult(
    input: Boolean,
    resultCode: Int,
    intent: Intent?
  ): ScreenCaptureConsentResult = ScreenCaptureConsentResult(resultCode, intent)
}

internal object ProjectionContract {
  const val ACTION_FRAME_AVAILABLE = "expo.modules.offermediaprojector.FRAME_AVAILABLE"
  const val ACTION_CAPTURE_STOPPED = "expo.modules.offermediaprojector.CAPTURE_STOPPED"
  const val ACTION_CAPTURE_ERROR = "expo.modules.offermediaprojector.CAPTURE_ERROR"
  const val ACTION_SET_FRAME_LISTENER = "expo.modules.offermediaprojector.SET_FRAME_LISTENER"
  const val ACTION_STOP = "expo.modules.offermediaprojector.STOP"
  const val ACTION_START = "expo.modules.offermediaprojector.START"

  const val EVENT_FRAME_AVAILABLE = "frameAvailable"
  const val EVENT_CAPTURE_STOPPED = "captureStopped"
  const val EVENT_CAPTURE_ERROR = "captureError"

  const val EXTRA_RESULT_CODE = "resultCode"
  const val EXTRA_RESULT_DATA = "resultData"
  const val EXTRA_HAS_FRAME_LISTENER = "hasFrameListener"
  const val EXTRA_FRAME_URI = "frameUri"
  const val EXTRA_WIDTH = "width"
  const val EXTRA_HEIGHT = "height"
  const val EXTRA_CAPTURED_AT = "capturedAt"
  const val EXTRA_REASON = "reason"
  const val EXTRA_ERROR_CODE = "errorCode"
  const val EXTRA_ERROR_MESSAGE = "errorMessage"

  const val FRAME_DIRECTORY_NAME = "offer-media-projector"
}
