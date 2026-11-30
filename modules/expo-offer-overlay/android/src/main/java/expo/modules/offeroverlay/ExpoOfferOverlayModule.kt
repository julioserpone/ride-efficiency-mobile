package expo.modules.offeroverlay

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.abs

private const val EVENT_OVERLAY_ACTION = "overlayAction"
private const val ACTION_TOGGLE_CAPTURE = "toggleCapture"
private const val ACTION_MANUAL_CAPTURE = "manualCapture"
private const val ACTION_OPEN_VERDICT = "openVerdict"
private const val ACTION_HIDE_OVERLAY = "hideOverlay"

class ExpoOfferOverlayModule : Module() {
  private var overlayView: LinearLayout? = null
  private var actionMenu: LinearLayout? = null
  private var captureAction: TextView? = null
  private var floatingButton: TextView? = null
  private var windowManager: WindowManager? = null
  private var windowLayoutParams: WindowManager.LayoutParams? = null
  private var menuExpanded = false
  private var captureState = "idle"

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React application context is unavailable." }

  override fun definition() = ModuleDefinition {
    Name("ExpoOfferOverlay")
    Events(EVENT_OVERLAY_ACTION)

    OnDestroy {
      Handler(Looper.getMainLooper()).post { removeOverlay() }
    }

    AsyncFunction("getPermissionStatus") {
      Settings.canDrawOverlays(context)
    }

    AsyncFunction("requestPermission") {
      if (!Settings.canDrawOverlays(context)) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${context.packageName}")
        )
        appContext.throwingActivity.startActivity(intent)
      }
    }

    AsyncFunction("showOverlay") Coroutine { ->
      withContext(Dispatchers.Main.immediate) {
        addOverlay()
      }
    }

    AsyncFunction("hideOverlay") Coroutine { ->
      withContext(Dispatchers.Main.immediate) {
        removeOverlay()
      }
    }

    AsyncFunction("setCaptureState") Coroutine { state: String ->
      require(state in CAPTURE_STATES) { "Unsupported offer capture state: $state" }
      withContext(Dispatchers.Main.immediate) {
        captureState = state
        refreshCaptureControls()
      }
    }
  }

  private fun addOverlay() {
    if (overlayView != null) {
      return
    }
    if (!Settings.canDrawOverlays(context)) {
      throw SecurityException("Overlay permission is required before showing the offer controls.")
    }

    val manager = context.getSystemService(WindowManager::class.java)
    val view = createOverlayView()
    val bounds = screenBounds(manager)
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayWindowType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        WindowManager.LayoutParams.FLAG_SECURE,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = (bounds.width() - dp(64)).coerceAtLeast(0)
      y = (bounds.height() / 2).coerceAtLeast(0)
    }

    manager.addView(view, params)
    windowManager = manager
    windowLayoutParams = params
    overlayView = view
  }

  private fun removeOverlay() {
    val view = overlayView ?: return
    windowManager?.removeView(view)
    overlayView = null
    actionMenu = null
    captureAction = null
    floatingButton = null
    windowManager = null
    windowLayoutParams = null
    menuExpanded = false
  }

  private fun createOverlayView(): LinearLayout {
    val container = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.END
    }
    val menu = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.END
      visibility = View.GONE
    }
    actionMenu = menu
    captureAction = addMenuAction(menu, captureActionLabel(), ACTION_TOGGLE_CAPTURE)
    addMenuAction(menu, "Capturar oferta", ACTION_MANUAL_CAPTURE)
    addMenuAction(menu, "Veredicto", ACTION_OPEN_VERDICT)
    addMenuAction(menu, "Ocultar controles", ACTION_HIDE_OVERLAY)
    container.addView(menu)

    val button = TextView(context).apply {
      text = "R"
      textSize = 20f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      contentDescription = "Menú flotante de captura de ofertas"
      background = circleBackground()
      elevation = dp(8).toFloat()
      setTextColor(Color.WHITE)
      layoutParams = LinearLayout.LayoutParams(dp(56), dp(56)).apply {
        topMargin = dp(8)
      }
      setOnTouchListener { _, event -> handleButtonTouch(event) }
    }
    floatingButton = button
    container.addView(button)
    refreshCaptureControls()
    return container
  }

  private fun addMenuAction(menu: LinearLayout, label: String, action: String): TextView =
    TextView(context).apply {
      text = label
      textSize = 14f
      gravity = Gravity.CENTER_VERTICAL
      setTextColor(Color.WHITE)
      setPadding(dp(16), 0, dp(16), 0)
      background = roundedBackground(Color.rgb(38, 42, 54))
      elevation = dp(4).toFloat()
      contentDescription = label
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        dp(44)
      ).apply {
        bottomMargin = dp(8)
      }
      setOnClickListener {
        actionMenu?.visibility = View.GONE
        menuExpanded = false
        if (action == ACTION_HIDE_OVERLAY) {
          removeOverlay()
        }
        sendEvent(EVENT_OVERLAY_ACTION, mapOf("action" to action))
      }
      menu.addView(this)
      this
    }

  private fun handleButtonTouch(event: MotionEvent): Boolean {
    val params = windowLayoutParams ?: return false
    val view = overlayView ?: return false
    val manager = windowManager ?: return false
    val touchSlop = dp(6)

    when (event.action) {
      MotionEvent.ACTION_DOWN -> {
        dragStartX = event.rawX
        dragStartY = event.rawY
        windowStartX = params.x
        windowStartY = params.y
        moved = false
        return true
      }

      MotionEvent.ACTION_MOVE -> {
        val deltaX = (event.rawX - dragStartX).toInt()
        val deltaY = (event.rawY - dragStartY).toInt()
        if (abs(deltaX) > touchSlop || abs(deltaY) > touchSlop) {
          moved = true
        }
        if (moved) {
          val bounds = screenBounds(manager)
          params.x = (windowStartX + deltaX).coerceIn(0, (bounds.width() - view.width).coerceAtLeast(0))
          params.y = (windowStartY + deltaY).coerceIn(0, (bounds.height() - view.height).coerceAtLeast(0))
          manager.updateViewLayout(view, params)
        }
        return true
      }

      MotionEvent.ACTION_UP -> {
        if (!moved) {
          menuExpanded = !menuExpanded
          actionMenu?.visibility = if (menuExpanded) View.VISIBLE else View.GONE
          manager.updateViewLayout(view, params)
        }
        return true
      }

      MotionEvent.ACTION_CANCEL -> return true
    }
    return false
  }

  private fun refreshCaptureControls() {
    captureAction?.text = captureActionLabel()
    floatingButton?.background = circleBackground(
      if (captureState == "active") Color.rgb(27, 128, 83) else Color.rgb(76, 80, 190)
    )
  }

  private fun captureActionLabel(): String = when (captureState) {
    "active" -> "Pausar captura"
    "paused" -> "Reanudar captura"
    "consent_required" -> "Revisar permiso"
    else -> "Iniciar captura"
  }

  private fun circleBackground(color: Int = Color.rgb(76, 80, 190)) =
    GradientDrawable().apply {
      shape = GradientDrawable.OVAL
      setColor(color)
    }

  private fun roundedBackground(color: Int) =
    GradientDrawable().apply {
      cornerRadius = dp(12).toFloat()
      setColor(color)
    }

  private fun screenBounds(manager: WindowManager): Rect {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      return manager.currentWindowMetrics.bounds
    }

    @Suppress("DEPRECATION")
    val metrics = DisplayMetrics().also {
      @Suppress("DEPRECATION")
      manager.defaultDisplay.getRealMetrics(it)
    }
    return Rect(0, 0, metrics.widthPixels, metrics.heightPixels)
  }

  private fun overlayWindowType(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

  private fun dp(value: Int): Int =
    (value * context.resources.displayMetrics.density).toInt()

  private var dragStartX = 0f
  private var dragStartY = 0f
  private var windowStartX = 0
  private var windowStartY = 0
  private var moved = false

  private companion object {
    val CAPTURE_STATES = setOf("idle", "active", "paused", "consent_required")
  }
}
