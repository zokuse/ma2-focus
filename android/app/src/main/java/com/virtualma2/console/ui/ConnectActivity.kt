package com.virtualma2.console.ui

import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.core.view.updatePadding
import androidx.lifecycle.lifecycleScope
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.virtualma2.console.BuildConfig
import com.virtualma2.console.R
import com.virtualma2.console.data.AppPrefs
import com.virtualma2.console.data.DiscoveredServer
import com.virtualma2.console.data.SavedServer
import com.virtualma2.console.data.ServerDiscovery
import com.virtualma2.console.data.ServerProbeResult
import com.virtualma2.console.data.ServerUrlUtils
import com.virtualma2.console.databinding.ActivityConnectBinding
import com.virtualma2.console.databinding.ItemServerBinding
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

class ConnectActivity : AppCompatActivity() {
    private lateinit var binding: ActivityConnectBinding
    private lateinit var prefs: AppPrefs
    private var scanJob: Job? = null
    private var connectJob: Job? = null
    private var activeDialog: AlertDialog? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        binding = ActivityConnectBinding.inflate(layoutInflater)
        setContentView(binding.root)
        prefs = AppPrefs(this)

        applySystemBarInsets()
        setupUi()

        val skipAutoConnect = intent.getBooleanExtra(EXTRA_SKIP_AUTO_CONNECT, false)
        val lastUrl = prefs.lastServerUrl
        if (!skipAutoConnect && prefs.autoConnect && lastUrl != null) {
            attemptAutoConnect(lastUrl)
        } else {
            showConnectScreen()
            renderRecentServers()
            startDiscoveryScan()
        }
    }

    override fun onResume() {
        super.onResume()
        requestedOrientation = prefs.orientationMode.screenOrientation
    }

    override fun onDestroy() {
        activeDialog?.dismiss()
        activeDialog = null
        scanJob?.cancel()
        connectJob?.cancel()
        super.onDestroy()
    }

    private fun applySystemBarInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            view.updatePadding(
                left = bars.left,
                top = bars.top,
                right = bars.right,
                bottom = bars.bottom,
            )
            insets
        }
    }

    private fun setupUi() {
        binding.textVersionBadge.text = "v${BuildConfig.VERSION_NAME}"
        prefs.lastServerUrl?.let { last ->
            binding.inputServerUrl.setText(ServerUrlUtils.displayHost(last))
        }

        binding.buttonSettings.setOnClickListener {
            activeDialog?.dismiss()
            val dialog = SettingsDialog.show(this, prefs) {
                requestedOrientation = prefs.orientationMode.screenOrientation
            }
            dialog.setOnDismissListener {
                if (activeDialog === dialog) activeDialog = null
            }
            activeDialog = dialog
        }

        binding.buttonScan.setOnClickListener {
            startDiscoveryScan()
        }

        binding.buttonConnect.setOnClickListener {
            hideKeyboard()
            val raw = binding.inputServerUrl.text?.toString().orEmpty()
            connectToServer(raw, label = null)
        }

        binding.inputServerUrl.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE) {
                hideKeyboard()
                connectToServer(binding.inputServerUrl.text?.toString().orEmpty(), label = null)
                true
            } else {
                false
            }
        }

        binding.buttonCancelAutoConnect.setOnClickListener {
            connectJob?.cancel()
            showConnectScreen()
            renderRecentServers()
            startDiscoveryScan()
        }
    }

    private fun attemptAutoConnect(url: String) {
        binding.autoConnectOverlay.isVisible = true
        binding.textAutoConnectTarget.text = ServerUrlUtils.displayHost(url)
        binding.contentScroll.isVisible = false

        connectJob?.cancel()
        connectJob = lifecycleScope.launch {
            when (val result = ServerDiscovery.probeServer(url)) {
                is ServerProbeResult.Online -> {
                    prefs.recordConnectedServer(url)
                    openConsole(url)
                }

                is ServerProbeResult.AuthRequired -> {
                    showConnectScreen()
                    renderRecentServers()
                    showStatusBanner(result.message, isError = true)
                    startDiscoveryScan()
                }

                is ServerProbeResult.Offline -> {
                    showConnectScreen()
                    renderRecentServers()
                    showStatusBanner(
                        getString(R.string.status_last_server_offline, ServerUrlUtils.displayHost(url)),
                        isError = false,
                    )
                    startDiscoveryScan()
                }
            }
        }
    }

    private fun showConnectScreen() {
        binding.autoConnectOverlay.isVisible = false
        binding.contentScroll.isVisible = true
    }

    private fun startDiscoveryScan() {
        scanJob?.cancel()
        binding.progressScan.isVisible = true
        binding.buttonScan.isEnabled = false
        binding.textScanStatus.text = getString(R.string.discovery_scanning)

        scanJob = lifecycleScope.launch {
            val found = ServerDiscovery.discoverServers(this@ConnectActivity)
            binding.progressScan.isVisible = false
            binding.buttonScan.isEnabled = true

            if (found.isEmpty()) {
                binding.textScanStatus.text = getString(R.string.discovery_empty)
                binding.containerDiscovered.removeAllViews()
                binding.textDiscoveryEmptyHint.isVisible = true
            } else {
                binding.textScanStatus.text = resources.getQuantityString(
                    R.plurals.discovery_found_count,
                    found.size,
                    found.size,
                )
                binding.textDiscoveryEmptyHint.isVisible = false
                renderDiscoveredServers(found)
            }
        }
    }

    private fun renderDiscoveredServers(servers: List<DiscoveredServer>) {
        binding.containerDiscovered.removeAllViews()
        val inflater = LayoutInflater.from(this)

        for (server in servers) {
            val item = ItemServerBinding.inflate(inflater, binding.containerDiscovered, false)
            item.textServerName.text = server.name
            item.textServerUrl.text = ServerUrlUtils.displayHost(server.url)
            item.textServerBadge.text = if (server.authRequired) {
                getString(R.string.badge_token)
            } else {
                getString(R.string.badge_online)
            }
            item.textServerBadge.setTextColor(
                ContextCompat.getColor(
                    this,
                    if (server.authRequired) R.color.ma2_warning else R.color.ma2_success,
                ),
            )
            item.viewStatusDot.setBackgroundResource(
                if (server.authRequired) R.drawable.bg_dot_warning else R.drawable.bg_dot_online,
            )
            item.root.setOnClickListener {
                binding.inputServerUrl.setText(ServerUrlUtils.displayHost(server.url))
                connectToServer(server.url, label = server.name)
            }
            binding.containerDiscovered.addView(item.root)
        }
    }

    private fun renderRecentServers() {
        val recent = prefs.getRecentServers()
        binding.sectionRecent.isVisible = recent.isNotEmpty()
        binding.containerRecent.removeAllViews()
        val inflater = LayoutInflater.from(this)

        for (server in recent) {
            val item = ItemServerBinding.inflate(inflater, binding.containerRecent, false)
            item.textServerName.text = server.label
            item.textServerUrl.text = ServerUrlUtils.displayHost(server.url)
            item.textServerBadge.text = getString(R.string.badge_saved)
            item.textServerBadge.setTextColor(ContextCompat.getColor(this, R.color.ma2_text_muted))
            item.viewStatusDot.setBackgroundResource(R.drawable.bg_dot_muted)

            item.root.setOnClickListener {
                binding.inputServerUrl.setText(ServerUrlUtils.displayHost(server.url))
                connectToServer(server.url, label = server.label)
            }
            item.root.setOnLongClickListener {
                confirmRemoveRecent(server)
                true
            }
            binding.containerRecent.addView(item.root)
        }
    }

    private fun confirmRemoveRecent(server: SavedServer) {
        if (isFinishing || isDestroyed) return
        activeDialog?.dismiss()
        val dialog = MaterialAlertDialogBuilder(this, R.style.ThemeOverlay_VirtualMA2_Dialog)
            .setTitle(R.string.remove_recent_title)
            .setMessage(getString(R.string.remove_recent_message, server.label))
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_remove) { _, _ ->
                prefs.removeRecentServer(server.url)
                renderRecentServers()
            }
            .create()
        dialog.setOnDismissListener {
            if (activeDialog === dialog) activeDialog = null
        }
        activeDialog = dialog
        dialog.show()
    }

    private fun connectToServer(rawInput: String, label: String?) {
        val normalized = ServerUrlUtils.normalize(rawInput)
        if (normalized == null) {
            showStatusBanner(getString(R.string.error_invalid_url), isError = true)
            return
        }

        setConnectLoading(true)
        hideStatusBanner()

        connectJob?.cancel()
        connectJob = lifecycleScope.launch {
            when (val result = ServerDiscovery.probeServer(normalized)) {
                is ServerProbeResult.Online -> {
                    prefs.recordConnectedServer(normalized, label = label)
                    openConsole(normalized)
                }

                is ServerProbeResult.AuthRequired -> {
                    setConnectLoading(false)
                    showStatusBanner(result.message, isError = true)
                }

                is ServerProbeResult.Offline -> {
                    setConnectLoading(false)
                    showStatusBanner(
                        getString(R.string.error_server_unreachable, ServerUrlUtils.displayHost(normalized)),
                        isError = true,
                    )
                }
            }
        }
    }

    private fun openConsole(serverUrl: String) {
        val intent = Intent(this, ConsoleActivity::class.java).apply {
            putExtra(ConsoleActivity.EXTRA_SERVER_URL, serverUrl)
        }
        startActivity(intent)
        finish()
    }

    private fun setConnectLoading(loading: Boolean) {
        binding.buttonConnect.isEnabled = !loading
        binding.buttonConnect.text = getString(
            if (loading) R.string.action_connecting else R.string.action_connect,
        )
        binding.progressConnect.isVisible = loading
    }

    private fun showStatusBanner(message: String, isError: Boolean) {
        binding.textStatusBanner.isVisible = true
        binding.textStatusBanner.text = message
        binding.textStatusBanner.setTextColor(
            ContextCompat.getColor(this, if (isError) R.color.ma2_danger else R.color.ma2_accent_soft),
        )
        binding.textStatusBanner.setBackgroundResource(
            if (isError) R.drawable.bg_banner_error else R.drawable.bg_banner_info,
        )
    }

    private fun hideStatusBanner() {
        binding.textStatusBanner.isVisible = false
    }

    private fun hideKeyboard() {
        val imm = getSystemService(INPUT_METHOD_SERVICE) as? InputMethodManager
        currentFocus?.let { imm?.hideSoftInputFromWindow(it.windowToken, 0) }
    }

    companion object {
        const val EXTRA_SKIP_AUTO_CONNECT = "extra_skip_auto_connect"

        fun createIntent(context: android.content.Context, skipAutoConnect: Boolean): Intent =
            Intent(context, ConnectActivity::class.java).apply {
                putExtra(EXTRA_SKIP_AUTO_CONNECT, skipAutoConnect)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            }
    }
}
