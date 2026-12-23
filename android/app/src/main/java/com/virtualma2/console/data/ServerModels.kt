package com.virtualma2.console.data

import android.content.pm.ActivityInfo
import java.net.URI

enum class OrientationMode(val prefValue: String, val label: String, val screenOrientation: Int) {
    AUTO("auto", "Auto (Rotate)", ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED),
    LANDSCAPE("landscape", "Landscape", ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE),
    PORTRAIT("portrait", "Portrait", ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);

    companion object {
        fun fromPref(value: String?): OrientationMode =
            entries.firstOrNull { it.prefValue == value } ?: AUTO
    }
}

data class DiscoveredServer(
    val name: String,
    val url: String,
    val httpPort: Int,
    val appVersion: String,
    val authRequired: Boolean,
)

data class SavedServer(
    val url: String,
    val label: String,
    val lastConnectedMs: Long,
)

sealed class ServerProbeResult {
    data class Online(val latencyMs: Long) : ServerProbeResult()
    data class AuthRequired(val message: String) : ServerProbeResult()
    data class Offline(val reason: String) : ServerProbeResult()
}

object ServerUrlUtils {
    const val DEFAULT_HTTP_PORT = 3000

    /**
     * Normalizes user input such as "192.168.1.50", "192.168.1.50:3000", or
     * "http://192.168.1.50:3000/" into a canonical base URL with no trailing slash.
     * Returns null if invalid or uses an unsupported scheme.
     */
    fun normalize(rawInput: String): String? {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) return null

        val withScheme = if (trimmed.contains("://")) trimmed else "http://$trimmed"
        val uri = try {
            URI(withScheme)
        } catch (_: Exception) {
            return null
        }

        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null

        val host = uri.host?.takeIf { it.isNotBlank() } ?: return null
        val port = when {
            uri.port in 1..65535 -> uri.port
            scheme == "https" -> 443
            uri.port == -1 && !trimmed.contains("://") -> DEFAULT_HTTP_PORT
            else -> 80
        }

        val defaultPort = if (scheme == "https") 443 else 80
        val hostPart = if (host.contains(":") && !host.startsWith("[")) "[$host]" else host
        val portPart = if (port == defaultPort) "" else ":$port"
        return "$scheme://$hostPart$portPart"
    }

    fun extractHost(url: String): String? = try {
        URI(url).host?.lowercase()
    } catch (_: Exception) {
        null
    }

    fun displayHost(url: String): String =
        url.removePrefix("http://").removePrefix("https://").trimEnd('/')
}
