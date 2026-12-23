package com.virtualma2.console.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.isVisible
import androidx.core.view.updatePadding
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.virtualma2.console.R
import com.virtualma2.console.data.AppPrefs
import com.virtualma2.console.data.ServerDiscovery
import com.virtualma2.console.data.ServerProbeResult
import com.virtualma2.console.data.ServerUrlUtils
import com.virtualma2.console.databinding.ActivityConsoleBinding
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.math.abs

class ConsoleActivity : AppCompatActivity() {
    private lateinit var binding: ActivityConsoleBinding
    private lateinit var prefs: AppPrefs
    private lateinit var serverUrl: String
    private var serverHost: String? = null

    private var webView: WebView? = null
    private var reconnectJob: Job? = null
    private var activeDialog: AlertDialog? = null
    private var isShowingErrorOverlay = false
    private var pageLoadSucceeded = false
    private var lastLoadedAtMs = 0L

    private var connectivityManager: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private val activeNetworks = mutableSetOf<Network>()
    private var hasDraggedMenuButton = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val rawUrl = intent.getStringExtra(EXTRA_SERVER_URL)
        val normalized = rawUrl?.let { ServerUrlUtils.normalize(it) }
        if (normalized == null) {
            startActivity(ConnectActivity.createIntent(this, skipAutoConnect = true))
            finish()
            return
        }

        serverUrl = normalized
        serverHost = ServerUrlUtils.extractHost(serverUrl)
        prefs = AppPrefs(this)

        binding = ActivityConsoleBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applyDevicePreferences()
        applyCutoutInsets()
        setupControls()
        setupBackGuard()
        registerNetworkMonitor()

        createAndLoadWebView()

        if (!prefs.showMenuButton && !prefs.hasShownBackHint) {
            prefs.hasShownBackHint = true
            Toast.makeText(this, R.string.toast_back_menu_hint, Toast.LENGTH_LONG).show()
        }
    }

    override fun onResume() {
        super.onResume()
        applyDevicePreferences()
        webView?.onResume()
        webView?.resumeTimers()
    }

    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            enterImmersiveMode()
        }
    }

    override fun onDestroy() {
        activeDialog?.dismiss()
        activeDialog = null
        reconnectJob?.cancel()
        reconnectJob = null
        unregisterNetworkMonitor()
        destroyWebView()
        super.onDestroy()
    }

    private fun applyDevicePreferences() {
        requestedOrientation = prefs.orientationMode.screenOrientation
        if (prefs.keepScreenAwake) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        binding.floatingMenuButton.isVisible = prefs.showMenuButton
        enterImmersiveMode()
    }

    private fun enterImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    private fun applyCutoutInsets() {
        // index.html uses viewport-fit=cover + CSS env(safe-area-inset-*); only add minimal fallback
        // cutout padding on left/right natively. Apply ime.bottom so Android 15 edge-to-edge shrinks
        // the WebView cleanly above the soft keyboard (e.g. Store popup inputs).
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { _, insets ->
            val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            binding.webViewContainer.updatePadding(
                left = cutout.left,
                top = 0,
                right = cutout.right,
                bottom = ime.bottom,
            )
            insets
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupControls() {
        binding.textReconnectTarget.text = ServerUrlUtils.displayHost(serverUrl)

        binding.buttonRetryNow.setOnClickListener {
            binding.textReconnectStatus.text = getString(R.string.reconnect_checking)
            triggerReconnectProbe(immediate = true)
        }

        binding.buttonReconnectSwitchServer.setOnClickListener {
            switchServer()
        }

        // Draggable quick-menu pill so operators can tuck it away from faders.
        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop.toFloat()
        var downRawX = 0f
        var downRawY = 0f
        var startX = 0f
        var startY = 0f
        var moved = false

        binding.root.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            if (hasDraggedMenuButton) {
                clampFloatingMenuPosition()
            }
        }

        binding.floatingMenuButton.setOnTouchListener { view, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startX = view.x
                    startY = view.y
                    moved = false
                    true
                }

                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downRawX
                    val dy = event.rawY - downRawY
                    if (abs(dx) > touchSlop || abs(dy) > touchSlop) moved = true
                    if (moved) {
                        hasDraggedMenuButton = true
                        val parent = view.parent as View
                        val maxX = (parent.width - view.width).coerceAtLeast(0).toFloat()
                        val maxY = (parent.height - view.height).coerceAtLeast(0).toFloat()
                        view.x = (startX + dx).coerceIn(0f, maxX)
                        view.y = (startY + dy).coerceIn(0f, maxY)
                    }
                    true
                }

                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        view.performClick()
                        showQuickMenu()
                    }
                    moved = false
                    true
                }

                MotionEvent.ACTION_CANCEL -> {
                    moved = false
                    true
                }

                else -> false
            }
        }
    }

    private fun clampFloatingMenuPosition() {
        val pill = binding.floatingMenuButton
        val parent = pill.parent as? View ?: return
        if (parent.width <= 0 || parent.height <= 0) return
        val maxX = (parent.width - pill.width).coerceAtLeast(0).toFloat()
        val maxY = (parent.height - pill.height).coerceAtLeast(0).toFloat()
        pill.x = pill.x.coerceIn(0f, maxX)
        pill.y = pill.y.coerceIn(0f, maxY)
    }

    private fun setupBackGuard() {
        // Prevent accidental back-swipes near faders from exiting mid-show.
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    showQuickMenu()
                }
            },
        )
    }

    private fun showQuickMenu() {
        if (isFinishing || isDestroyed) return
        activeDialog?.dismiss()
        val options = arrayOf(
            getString(R.string.menu_reload),
            getString(R.string.menu_settings),
            getString(R.string.menu_switch_server),
            getString(R.string.menu_exit),
        )
        val menuDialog = MaterialAlertDialogBuilder(this, R.style.ThemeOverlay_VirtualMA2_Dialog)
            .setTitle(getString(R.string.menu_title_format, ServerUrlUtils.displayHost(serverUrl)))
            .setItems(options) { _, which ->
                when (which) {
                    0 -> reloadConsole()
                    1 -> {
                        activeDialog?.dismiss()
                        val settingsDialog = SettingsDialog.show(this, prefs) { applyDevicePreferences() }
                        settingsDialog.setOnDismissListener {
                            if (activeDialog === settingsDialog) activeDialog = null
                        }
                        activeDialog = settingsDialog
                    }
                    2 -> switchServer()
                    3 -> finishAffinity()
                }
            }
            .setNegativeButton(R.string.action_close, null)
            .create()
        menuDialog.setOnDismissListener {
            if (activeDialog === menuDialog) activeDialog = null
        }
        activeDialog = menuDialog
        menuDialog.show()
    }

    private fun switchServer() {
        reconnectJob?.cancel()
        startActivity(ConnectActivity.createIntent(this, skipAutoConnect = true))
        finish()
    }

    private fun reloadConsole() {
        hideErrorOverlay()
        setStatusDot(R.drawable.bg_dot_warning)
        binding.loadingOverlay.isVisible = true
        val view = webView
        if (view == null) {
            createAndLoadWebView()
        } else {
            view.loadUrl(serverUrl)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createAndLoadWebView() {
        destroyWebView()

        val view = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0F0F0F"))
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                useWideViewPort = true
                // Match Chrome/Safari mobile 1:1 CSS pixel scaling instead of zooming out.
                loadWithOverviewMode = false
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                textZoom = 100
                mediaPlaybackRequiresUserGesture = true
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                allowFileAccess = false
                allowContentAccess = false
            }

            CookieManager.getInstance().setAcceptCookie(true)
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
            addJavascriptInterface(HapticBridge(this), "MA2Haptics")

            webChromeClient = WebChromeClient()
            webViewClient = buildWebViewClient()
        }

        webView = view
        binding.webViewContainer.addView(view)

        setStatusDot(R.drawable.bg_dot_warning)
        binding.loadingOverlay.isVisible = true
        pageLoadSucceeded = false
        lastLoadedAtMs = System.currentTimeMillis()
        view.loadUrl(serverUrl)
    }

    private fun buildWebViewClient(): WebViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(
            view: WebView?,
            request: WebResourceRequest?,
        ): Boolean {
            val uri = request?.url ?: return true
            val scheme = uri.scheme?.lowercase() ?: return true
            if (scheme != "http" && scheme != "https") return true

            val targetHost = uri.host?.lowercase()
            return if (serverHost != null && targetHost == serverHost) {
                false
            } else {
                openExternalUri(uri)
                true
            }
        }

        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
            super.onPageStarted(view, url, favicon)
            pageLoadSucceeded = false
            setStatusDot(R.drawable.bg_dot_warning)
        }

        override fun onPageFinished(view: WebView?, url: String?) {
            super.onPageFinished(view, url)
            if (!isShowingErrorOverlay) {
                pageLoadSucceeded = true
                binding.loadingOverlay.isVisible = false
                setStatusDot(R.drawable.bg_dot_online)
            }
        }

        override fun onReceivedError(
            view: WebView?,
            request: WebResourceRequest?,
            error: WebResourceError?,
        ) {
            super.onReceivedError(view, request, error)
            if (request?.isForMainFrame == true) {
                val rawDesc = error?.description?.toString().orEmpty()
                // Ignore canceled navigations triggered by fast reloads.
                if (rawDesc.equals("net::ERR_ABORTED", ignoreCase = true)) return
                val desc = rawDesc.takeIf { it.isNotBlank() }
                    ?: getString(R.string.reconnect_default_reason)
                showErrorOverlay(desc)
            }
        }

        override fun onReceivedHttpError(
            view: WebView?,
            request: WebResourceRequest?,
            errorResponse: WebResourceResponse?,
        ) {
            super.onReceivedHttpError(view, request, errorResponse)
            val statusCode = errorResponse?.statusCode ?: 0
            if (request?.isForMainFrame == true && statusCode >= 500) {
                showErrorOverlay("Server error (HTTP $statusCode)")
            }
        }

        override fun onRenderProcessGone(
            view: WebView?,
            detail: RenderProcessGoneDetail?,
        ): Boolean {
            // Recover automatically if Android reclaims the WebView renderer process.
            if (view == webView) {
                Toast.makeText(
                    this@ConsoleActivity,
                    R.string.toast_renderer_recovered,
                    Toast.LENGTH_SHORT,
                ).show()
                binding.root.post {
                    if (!isFinishing && !isDestroyed) {
                        createAndLoadWebView()
                    }
                }
            }
            return true
        }
    }

    private fun openExternalUri(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            Toast.makeText(this, R.string.error_no_browser, Toast.LENGTH_SHORT).show()
        }
    }

    private fun showErrorOverlay(reason: String) {
        isShowingErrorOverlay = true
        pageLoadSucceeded = false
        binding.loadingOverlay.isVisible = false
        binding.reconnectOverlay.isVisible = true
        binding.textReconnectStatus.text = reason
        setStatusDot(R.drawable.bg_dot_danger)
        startReconnectLoop()
    }

    private fun hideErrorOverlay() {
        isShowingErrorOverlay = false
        reconnectJob?.cancel()
        binding.reconnectOverlay.isVisible = false
    }

    private fun startReconnectLoop() {
        if (reconnectJob?.isActive == true) return
        reconnectJob = lifecycleScope.launch {
            while (isActive && isShowingErrorOverlay) {
                when (val probe = ServerDiscovery.probeServer(serverUrl)) {
                    is ServerProbeResult.Online -> {
                        binding.textReconnectStatus.text = getString(R.string.reconnect_restored)
                        isShowingErrorOverlay = false
                        reconnectJob = null
                        binding.reconnectOverlay.isVisible = false
                        reloadConsole()
                        return@launch
                    }

                    is ServerProbeResult.AuthRequired -> {
                        binding.textReconnectStatus.text = probe.message
                    }

                    is ServerProbeResult.Offline -> {
                        binding.textReconnectStatus.text =
                            getString(R.string.reconnect_waiting, probe.reason)
                    }
                }
                delay(RECONNECT_INTERVAL_MS)
            }
        }
    }

    private fun triggerReconnectProbe(immediate: Boolean) {
        if (immediate) {
            reconnectJob?.cancel()
        }
        startReconnectLoop()
    }

    private fun setStatusDot(drawableRes: Int) {
        binding.menuStatusDot.setBackgroundResource(drawableRes)
    }

    private fun registerNetworkMonitor() {
        val cm = getSystemService(CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        connectivityManager = cm
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    activeNetworks.add(network)
                    if (isShowingErrorOverlay) {
                        triggerReconnectProbe(immediate = true)
                    } else if (!pageLoadSucceeded && System.currentTimeMillis() - lastLoadedAtMs > 4000L) {
                        reloadConsole()
                    }
                }
            }

            override fun onLost(network: Network) {
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    activeNetworks.remove(network)
                    if (activeNetworks.isEmpty()) {
                        setStatusDot(R.drawable.bg_dot_danger)
                    }
                }
            }
        }
        networkCallback = callback
        try {
            // Monitor Wi-Fi and Ethernet without requiring internet so offline FOH routers work.
            val req = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
                .build()
            cm.registerNetworkCallback(req, callback)
        } catch (_: Exception) {
            // ignore if system restricts callback registration
        }
    }

    private fun unregisterNetworkMonitor() {
        val cm = connectivityManager
        val cb = networkCallback
        if (cm != null && cb != null) {
            try {
                cm.unregisterNetworkCallback(cb)
            } catch (_: Exception) {
                // ignore
            }
        }
        networkCallback = null
        activeNetworks.clear()
    }

    private fun destroyWebView() {
        val existing = webView ?: return
        webView = null
        binding.webViewContainer.removeView(existing)
        existing.stopLoading()
        existing.removeJavascriptInterface("MA2Haptics")
        existing.webChromeClient = null
        existing.webViewClient = WebViewClient()
        existing.removeAllViews()
        existing.destroy()
    }

    private inner class HapticBridge(private val targetView: View) {
        private var lastTickAtMs = 0L
        private val vibrator: Vibrator? by lazy {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    (getSystemService(VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    getSystemService(VIBRATOR_SERVICE) as? Vibrator
                }
            } catch (_: Exception) {
                null
            }
        }

        @JavascriptInterface
        fun tick() {
            val now = SystemClock.elapsedRealtime()
            if (now - lastTickAtMs < 35L) return
            lastTickAtMs = now
            // Fire hardware vibrator directly (works even when MIUI/XOS mutes CLOCK_TICK on WebView)
            if (!vibrateOneShot(durationMs = 15L, amplitude = 200)) {
                targetView.post {
                    if (!isFinishing && !isDestroyed) {
                        targetView.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    }
                }
            }
        }

        @JavascriptInterface
        fun tap() {
            if (!vibrateOneShot(durationMs = 24L, amplitude = 255)) {
                targetView.post {
                    if (!isFinishing && !isDestroyed) {
                        targetView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                    }
                }
            }
        }

        private fun vibrateOneShot(durationMs: Long, amplitude: Int): Boolean {
            return try {
                val v = vibrator ?: return false
                if (!v.hasVibrator()) return false
                val amp = if (v.hasAmplitudeControl()) amplitude else VibrationEffect.DEFAULT_AMPLITUDE
                v.vibrate(VibrationEffect.createOneShot(durationMs, amp))
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    companion object {
        const val EXTRA_SERVER_URL = "extra_server_url"
        private const val RECONNECT_INTERVAL_MS = 2000L
    }
}
