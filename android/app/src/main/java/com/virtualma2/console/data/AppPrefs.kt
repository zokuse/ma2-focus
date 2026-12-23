package com.virtualma2.console.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class AppPrefs(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var lastServerUrl: String?
        get() = prefs.getString(KEY_LAST_URL, null)?.takeIf { it.isNotBlank() }
        set(value) = prefs.edit().putString(KEY_LAST_URL, value).apply()

    var autoConnect: Boolean
        get() = prefs.getBoolean(KEY_AUTO_CONNECT, true)
        set(value) = prefs.edit().putBoolean(KEY_AUTO_CONNECT, value).apply()

    var keepScreenAwake: Boolean
        get() = prefs.getBoolean(KEY_KEEP_AWAKE, true)
        set(value) = prefs.edit().putBoolean(KEY_KEEP_AWAKE, value).apply()

    var showMenuButton: Boolean
        get() = prefs.getBoolean(KEY_SHOW_MENU_BUTTON, false)
        set(value) = prefs.edit().putBoolean(KEY_SHOW_MENU_BUTTON, value).apply()

    var hasShownBackHint: Boolean
        get() = prefs.getBoolean(KEY_SHOWN_BACK_HINT, false)
        set(value) = prefs.edit().putBoolean(KEY_SHOWN_BACK_HINT, value).apply()

    var orientationMode: OrientationMode
        get() = OrientationMode.fromPref(prefs.getString(KEY_ORIENTATION, OrientationMode.AUTO.prefValue))
        set(value) = prefs.edit().putString(KEY_ORIENTATION, value.prefValue).apply()

    fun getRecentServers(): List<SavedServer> {
        val raw = prefs.getString(KEY_RECENT_SERVERS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val url = obj.optString("url").takeIf { it.isNotBlank() } ?: continue
                    val label = obj.optString("label").ifBlank { ServerUrlUtils.displayHost(url) }
                    val ts = obj.optLong("ts", 0L)
                    add(SavedServer(url = url, label = label, lastConnectedMs = ts))
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun recordConnectedServer(url: String, label: String? = null) {
        val normalized = ServerUrlUtils.normalize(url) ?: return
        val existing = getRecentServers()
        val resolvedLabel = label?.takeIf { it.isNotBlank() }
            ?: existing.firstOrNull { it.url == normalized }?.label
            ?: ServerUrlUtils.displayHost(normalized)

        val updated = listOf(
            SavedServer(
                url = normalized,
                label = resolvedLabel,
                lastConnectedMs = System.currentTimeMillis(),
            ),
        ) + existing.filterNot { it.url == normalized }

        saveRecentServers(updated.take(MAX_RECENT))
        lastServerUrl = normalized
    }

    fun removeRecentServer(url: String) {
        val updated = getRecentServers().filterNot { it.url == url }
        saveRecentServers(updated)
        if (lastServerUrl == url) {
            lastServerUrl = updated.firstOrNull()?.url
        }
    }

    private fun saveRecentServers(list: List<SavedServer>) {
        val arr = JSONArray()
        for (item in list) {
            arr.put(
                JSONObject().apply {
                    put("url", item.url)
                    put("label", item.label)
                    put("ts", item.lastConnectedMs)
                },
            )
        }
        prefs.edit().putString(KEY_RECENT_SERVERS, arr.toString()).apply()
    }

    companion object {
        private const val PREFS_NAME = "vma2_companion_prefs"
        private const val KEY_LAST_URL = "last_server_url"
        private const val KEY_RECENT_SERVERS = "recent_servers_json"
        private const val KEY_AUTO_CONNECT = "auto_connect"
        private const val KEY_KEEP_AWAKE = "keep_screen_awake"
        private const val KEY_SHOW_MENU_BUTTON = "show_menu_button"
        private const val KEY_SHOWN_BACK_HINT = "shown_back_menu_hint"
        private const val KEY_ORIENTATION = "orientation_mode"
        private const val MAX_RECENT = 6
    }
}
