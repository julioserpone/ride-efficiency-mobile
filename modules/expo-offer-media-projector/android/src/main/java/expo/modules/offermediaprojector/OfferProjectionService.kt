package expo.modules.offermediaprojector

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.SystemClock
import android.util.DisplayMetrics
import android.util.Log
import android.view.WindowManager
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

private const val NOTIFICATION_CHANNEL_ID = "offer_screen_capture"
private const val NOTIFICATION_ID = 8403
private const val FRAME_INTERVAL_MS = 1_000L
private const val FRAME_JPEG_QUALITY = 80
private const val TAG = "OfferProjectionService"

class OfferProjectionService : Service() {
  @Volatile
  private var hasFrameListener = false

  private var lastFrameAt = 0L
  private var isStopping = false
  private var mediaProjection: MediaProjection? = null
  private var virtualDisplay: VirtualDisplay? = null
  private var imageReader: ImageReader? = null
  private var captureThread: HandlerThread? = null
  private var captureHandler: Handler? = null

  private val projectionCallback = object : MediaProjection.Callback() {
    override fun onStop() {
      finishCapture("consent_required", stopProjection = false)
    }

    override fun onCapturedContentResize(width: Int, height: Int) {
      resizeCapture(width, height)
    }
  }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ProjectionContract.ACTION_START -> startCapture(intent)
      ProjectionContract.ACTION_STOP -> finishCapture("stopped", stopProjection = true)
      ProjectionContract.ACTION_SET_FRAME_LISTENER -> {
        hasFrameListener = intent.getBooleanExtra(ProjectionContract.EXTRA_HAS_FRAME_LISTENER, false)
      }
    }

    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    if (!isStopping) {
      isStopping = true
      releaseCaptureResources(stopProjection = true)
      stopForeground(STOP_FOREGROUND_REMOVE)
    }
    super.onDestroy()
  }

  private fun startCapture(intent: Intent) {
    if (mediaProjection != null || isStopping) {
      sendCaptureError("capture_already_active", "A screen capture session is already active.")
      return
    }

    hasFrameListener = intent.getBooleanExtra(ProjectionContract.EXTRA_HAS_FRAME_LISTENER, false)

    try {
      startForegroundCaptureNotification()
      val resultCode = intent.getIntExtra(ProjectionContract.EXTRA_RESULT_CODE, 0)
      val resultData = intent.getProjectionResultData()
        ?: throw IllegalArgumentException("The system did not return screen capture consent data.")
      val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      val projection = manager.getMediaProjection(resultCode, resultData)
        ?: throw IllegalStateException("Android did not create a media projection.")
      mediaProjection = projection

      captureThread = HandlerThread("OfferProjectionFrames").apply { start() }
      captureHandler = Handler(requireNotNull(captureThread).looper)
      projection.registerCallback(projectionCallback, captureHandler)

      val (width, height) = screenSize()
      val reader = createImageReader(width, height)
      imageReader = reader

      virtualDisplay = projection.createVirtualDisplay(
        "RideEfficiencyOfferCapture",
        width,
        height,
        resources.configuration.densityDpi,
        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
        reader.surface,
        null,
        captureHandler
      ) ?: throw IllegalStateException("Android could not create the screen capture display.")
    } catch (error: Exception) {
      Log.e(TAG, "Unable to start screen capture.", error)
      sendCaptureError("projection_start_failed", "Android no pudo iniciar la captura de pantalla.")
      finishCapture("error", stopProjection = true)
    }
  }

  private fun createImageReader(width: Int, height: Int): ImageReader {
    val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
    reader.setOnImageAvailableListener({ source -> captureLatestImage(source) }, captureHandler)
    return reader
  }

  private fun captureLatestImage(reader: ImageReader) {
    val image = try {
      reader.acquireLatestImage()
    } catch (error: IllegalStateException) {
      Log.w(TAG, "Skipped a frame because the image buffer was unavailable.", error)
      return
    } ?: return

    try {
      if (!hasFrameListener) {
        return
      }

      val elapsed = SystemClock.elapsedRealtime()
      if (elapsed - lastFrameAt < FRAME_INTERVAL_MS) {
        return
      }

      lastFrameAt = elapsed
      saveAndEmitFrame(image)
    } catch (error: Exception) {
      Log.e(TAG, "Unable to process a screen capture frame.", error)
      sendCaptureError("frame_processing_failed", "No se pudo procesar un fotograma capturado.")
      finishCapture("error", stopProjection = true)
    } finally {
      image.close()
    }
  }

  private fun saveAndEmitFrame(image: Image) {
    val plane = image.planes.firstOrNull()
      ?: throw IllegalStateException("The screen capture frame has no pixel plane.")
    val paddedWidth = image.width + (plane.rowStride - image.width * plane.pixelStride) / plane.pixelStride
    val paddedBitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)

    try {
      plane.buffer.rewind()
      paddedBitmap.copyPixelsFromBuffer(plane.buffer)
      val frameBitmap = if (paddedWidth == image.width) {
        paddedBitmap
      } else {
        Bitmap.createBitmap(paddedBitmap, 0, 0, image.width, image.height)
      }

      try {
        val frameDirectory = File(cacheDir, ProjectionContract.FRAME_DIRECTORY_NAME)
        if (!frameDirectory.exists() && !frameDirectory.mkdirs()) {
          throw IOException("The temporary capture directory could not be created.")
        }

        val frameFile = File.createTempFile("frame_", ".jpg", frameDirectory)
        try {
          FileOutputStream(frameFile).use { output ->
            if (!frameBitmap.compress(Bitmap.CompressFormat.JPEG, FRAME_JPEG_QUALITY, output)) {
              throw IOException("The captured frame could not be encoded.")
            }
          }

          sendBroadcast(
            Intent(ProjectionContract.ACTION_FRAME_AVAILABLE)
              .setPackage(packageName)
              .putExtra(ProjectionContract.EXTRA_FRAME_URI, Uri.fromFile(frameFile).toString())
              .putExtra(ProjectionContract.EXTRA_WIDTH, image.width)
              .putExtra(ProjectionContract.EXTRA_HEIGHT, image.height)
              .putExtra(ProjectionContract.EXTRA_CAPTURED_AT, System.currentTimeMillis())
          )
        } catch (error: Exception) {
          frameFile.delete()
          throw error
        }
      } finally {
        if (paddedBitmap !== frameBitmap) {
          frameBitmap.recycle()
        }
      }
    } finally {
      paddedBitmap.recycle()
    }
  }

  private fun resizeCapture(width: Int, height: Int) {
    if (width < 1 || height < 1 || isStopping) {
      return
    }

    val display = virtualDisplay ?: return
    val nextReader = createImageReader(width, height)
    val oldReader = imageReader
    imageReader = nextReader
    display.resize(width, height, resources.configuration.densityDpi)
    display.setSurface(nextReader.surface)
    oldReader?.setOnImageAvailableListener(null, null)
    oldReader?.close()
  }

  private fun screenSize(): Pair<Int, Int> {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val bounds = getSystemService(WindowManager::class.java).maximumWindowMetrics.bounds
      return bounds.width() to bounds.height()
    }

    @Suppress("DEPRECATION")
    val metrics = DisplayMetrics().also {
      @Suppress("DEPRECATION")
      getSystemService(WindowManager::class.java).defaultDisplay.getRealMetrics(it)
    }
    return metrics.widthPixels to metrics.heightPixels
  }

  private fun startForegroundCaptureNotification() {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, NOTIFICATION_CHANNEL_ID)
    } else {
      Notification.Builder(this)
    }

    val notification = builder
      .setSmallIcon(android.R.drawable.ic_menu_view)
      .setContentTitle("Captura de ofertas activa")
      .setContentText("La captura está activa para detectar ofertas.")
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }

    val channel = NotificationChannel(
      NOTIFICATION_CHANNEL_ID,
      "Captura de ofertas",
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      description = "Notificación persistente mientras se detectan ofertas."
    }

    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  private fun finishCapture(reason: String, stopProjection: Boolean) {
    if (isStopping) {
      return
    }

    isStopping = true
    releaseCaptureResources(stopProjection)
    sendBroadcast(
      Intent(ProjectionContract.ACTION_CAPTURE_STOPPED)
        .setPackage(packageName)
        .putExtra(ProjectionContract.EXTRA_REASON, reason)
    )
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun releaseCaptureResources(stopProjection: Boolean) {
    captureHandler?.removeCallbacksAndMessages(null)
    imageReader?.setOnImageAvailableListener(null, null)
    virtualDisplay?.release()
    imageReader?.close()

    val projection = mediaProjection
    if (projection != null) {
      projection.unregisterCallback(projectionCallback)
      if (stopProjection) {
        projection.stop()
      }
    }

    mediaProjection = null
    virtualDisplay = null
    imageReader = null
    captureThread?.quitSafely()
    captureThread = null
    captureHandler = null
  }

  private fun sendCaptureError(code: String, message: String) {
    sendBroadcast(
      Intent(ProjectionContract.ACTION_CAPTURE_ERROR)
        .setPackage(packageName)
        .putExtra(ProjectionContract.EXTRA_ERROR_CODE, code)
        .putExtra(ProjectionContract.EXTRA_ERROR_MESSAGE, message)
    )
  }

  private fun Intent.getProjectionResultData(): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      getParcelableExtra(ProjectionContract.EXTRA_RESULT_DATA, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      getParcelableExtra(ProjectionContract.EXTRA_RESULT_DATA)
    }

  companion object {
    fun createStartIntent(
      context: Context,
      resultCode: Int,
      resultData: Intent,
      hasFrameListener: Boolean
    ): Intent = Intent(context, OfferProjectionService::class.java)
      .setAction(ProjectionContract.ACTION_START)
      .putExtra(ProjectionContract.EXTRA_RESULT_CODE, resultCode)
      .putExtra(ProjectionContract.EXTRA_RESULT_DATA, resultData)
      .putExtra(ProjectionContract.EXTRA_HAS_FRAME_LISTENER, hasFrameListener)
  }
}
