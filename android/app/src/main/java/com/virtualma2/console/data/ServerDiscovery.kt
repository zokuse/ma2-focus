package com.virtualma2.console.data

import android.content.Context
import android.net.wifi.WifiManager
import com.virtualma2.console.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.ConnectException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException

object ServerDiscovery {
    const val DISCOVERY_PORT = 30001
    private const val DISCOVERY_PROBE = "VMA2_DISCOVER_V1"
    private const val SERVICE_ID = "virtual-grandma2"
    private const val SCAN_DURATION_MS = 1800L
    private const val RESEND_PROBE_DELAY_MS = 350L
    private const val SOCKET_TIMEOUT_MS = 300
    private const val HTTP_TIMEOUT_MS = 2500

    /**
     * Broadcasts a UDP probe on the active LAN / Wi-Fi subnet and collects
     * replies from running Virtual grandMA2 desktop servers.
     */
    suspend fun discoverServers(
        context: Context,
        durationMs: Long = SCAN_DURATION_MS,
    ): List<DiscoveredServer> = withContext(Dispatchers.IO) {
        val results = LinkedHashMap<String, DiscoveredServer>()
        val wifiManager =
            context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val multicastLock = wifiManager?.createMulticastLock("vma2_lan_discovery")?.apply {
            setReferenceCounted(false)
        }

        try {
            try {
                multicastLock?.acquire()
            } catch (_: SecurityException) {
                // Continue even if multicast lock cannot be acquired
            }

            DatagramSocket().use { socket ->
                socket.broadcast = true
                socket.soTimeout = SOCKET_TIMEOUT_MS

                val probeBytes = DISCOVERY_PROBE.toByteArray(Charsets.UTF_8)
                val targets = collectBroadcastAddresses()
                sendProbes(socket, probeBytes, targets)

                val now = System.currentTimeMillis()
                val resendAt = now + RESEND_PROBE_DELAY_MS
                val deadline = now + durationMs
                var resentProbe = false
                val buffer = ByteArray(2048)

                while (System.currentTimeMillis() < deadline) {
                    if (!resentProbe && System.currentTimeMillis() >= resendAt) {
                        sendProbes(socket, probeBytes, targets)
                        resentProbe = true
                    }
                    val packet = DatagramPacket(buffer, buffer.size)
                    try {
                        socket.receive(packet)
                    } catch (_: SocketTimeoutException) {
                        continue
                    } catch (_: Exception) {
                        break
                    }

                    val body = String(packet.data, 0, packet.length, Charsets.UTF_8)
                    val senderIp = packet.address?.hostAddress ?: continue
                    val discovered = parseDiscoveryPacket(body, senderIp) ?: continue
                    results.putIfAbsent(discovered.url, discovered)
                }
            }
        } catch (_: Exception) {
            // Return whatever was discovered before the error
        } finally {
            try {
                if (multicastLock?.isHeld == true) {
                    multicastLock.release()
                }
            } catch (_: Exception) {
                // ignore
            }
        }

        results.values.sortedBy { it.name.lowercase() }
    }

    /**
     * Checks whether a Virtual grandMA2 server responds on GET <baseUrl>/api/telnet.
     */
    suspend fun probeServer(baseUrl: String): ServerProbeResult = withContext(Dispatchers.IO) {
        val normalized = ServerUrlUtils.normalize(baseUrl)
            ?: return@withContext ServerProbeResult.Offline("Invalid server address")

        val startMs = System.currentTimeMillis()
        var connection: HttpURLConnection? = null
        try {
            val url = URL("$normalized/api/telnet")
            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = HTTP_TIMEOUT_MS
                readTimeout = HTTP_TIMEOUT_MS
                useCaches = false
                setRequestProperty("Accept", "application/json")
            }

            val code = connection.responseCode
            val latencyMs = (System.currentTimeMillis() - startMs).coerceAtLeast(1L)

            when {
                code in 200..299 -> {
                    val body = connection.inputStream.bufferedReader().use { it.readText() }
                    val json = JSONObject(body)
                    if (json.has("state")) {
                        ServerProbeResult.Online(latencyMs)
                    } else {
                        ServerProbeResult.Offline("Unexpected response from server")
                    }
                }

                code == 401 -> {
                    val msg = "API token is enabled on this PC server (VMA2_API_TOKEN)."
                    ServerProbeResult.AuthRequired(msg)
                }

                else -> ServerProbeResult.Offline("Server returned HTTP $code")
            }
        } catch (_: SocketTimeoutException) {
            ServerProbeResult.Offline("Connection timed out")
        } catch (_: ConnectException) {
            ServerProbeResult.Offline("Connection refused")
        } catch (_: NoRouteToHostException) {
            ServerProbeResult.Offline("No route to host")
        } catch (_: UnknownHostException) {
            ServerProbeResult.Offline("Host not found")
        } catch (e: Exception) {
            ServerProbeResult.Offline(e.message?.take(80) ?: "Unable to reach server")
        } finally {
            connection?.disconnect()
        }
    }

    private fun parseDiscoveryPacket(raw: String, senderIp: String): DiscoveredServer? {
        return try {
            val json = JSONObject(raw)
            if (json.optString("service") != SERVICE_ID) return null
            val httpPort = json.optInt("httpPort", 0)
            if (httpPort !in 1..65535) return null

            val name = json.optString("name").ifBlank { senderIp }
            val appVersion = json.optString("appVersion").ifBlank { BuildConfig.VERSION_NAME }
            val authRequired = json.optBoolean("authRequired", false)
            val cleanIp = senderIp.removePrefix("::ffff:")
            val hostPart = if (cleanIp.contains(":") && !cleanIp.startsWith("[")) "[$cleanIp]" else cleanIp
            val url = "http://$hostPart:$httpPort"

            DiscoveredServer(
                name = name,
                url = url,
                httpPort = httpPort,
                appVersion = appVersion,
                authRequired = authRequired,
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun sendProbes(
        socket: DatagramSocket,
        probeBytes: ByteArray,
        targets: List<InetAddress>,
    ) {
        for (target in targets) {
            try {
                socket.send(
                    DatagramPacket(probeBytes, probeBytes.size, target, DISCOVERY_PORT),
                )
            } catch (_: Exception) {
                // Ignore unreachable interface targets
            }
        }
    }

    private fun collectBroadcastAddresses(): List<InetAddress> {
        val list = LinkedHashSet<InetAddress>()
        try {
            list.add(InetAddress.getByName("255.255.255.255"))
        } catch (_: Exception) {
            // ignore
        }

        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces != null && interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                if (iface.isLoopback || !iface.isUp) continue
                for (ifaceAddr in iface.interfaceAddresses) {
                    if (ifaceAddr.address is Inet4Address) {
                        ifaceAddr.broadcast?.let { list.add(it) }
                    }
                }
            }
        } catch (_: Exception) {
            // ignore
        }

        return list.toList()
    }
}
