import Foundation
import Darwin

struct DiscoveredServer: Identifiable, Equatable {
    var id: String { url }
    let name: String
    let url: String
    let httpPort: Int
    let appVersion: String
    let authRequired: Bool
}

enum ServerProbeResult: Equatable {
    case online(latencyMs: Int)
    case authRequired(message: String)
    case offline(reason: String)
}

enum ServerURLUtils {
    static let defaultPort = 3000

    static func normalize(_ raw: String) -> String? {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if !trimmed.contains("://") {
            trimmed = "http://\(trimmed)"
        }
        guard var components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = components.host,
              !host.isEmpty else {
            return nil
        }

        components.scheme = scheme
        if components.port == nil && scheme == "http" {
            components.port = defaultPort
        }
        components.path = ""
        components.query = nil
        components.fragment = nil
        return components.string
    }

    static func displayHost(_ urlString: String) -> String {
        guard let url = URL(string: urlString), let host = url.host else { return urlString }
        if let port = url.port {
            return "\(host):\(port)"
        }
        return host
    }

    static func extractHost(_ urlString: String) -> String? {
        URL(string: urlString)?.host?.lowercased()
    }
}

enum ServerDiscovery {
    static let discoveryPort: UInt16 = 30001
    private static let discoveryProbe = "VMA2_DISCOVER_V1"
    private static let serviceID = "virtual-grandma2"

    /// Checks whether a running MA2 Focus Server responds on GET <baseURL>/api/telnet.
    static func probeServer(_ baseURL: String, timeout: TimeInterval = 2.5) async -> ServerProbeResult {
        guard let normalized = ServerURLUtils.normalize(baseURL),
              let url = URL(string: "\(normalized)/api/telnet") else {
            return .offline(reason: "Invalid server address")
        }

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        let start = Date()
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let latencyMs = max(1, Int(Date().timeIntervalSince(start) * 1000))
            guard let http = response as? HTTPURLResponse else {
                return .offline(reason: "Unexpected response")
            }
            if (200...299).contains(http.statusCode) {
                if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                   obj["state"] != nil {
                    return .online(latencyMs: latencyMs)
                }
                return .offline(reason: "Unexpected response from server")
            }
            if http.statusCode == 401 {
                return .authRequired(message: "API token is enabled on this PC server (VMA2_API_TOKEN).")
            }
            return .offline(reason: "Server returned HTTP \(http.statusCode)")
        } catch {
            return .offline(reason: error.localizedDescription)
        }
    }

    /// Broadcasts UDP VMA2_DISCOVER_V1 probe on port 30001 and collects server replies.
    static func discoverServers(duration: TimeInterval = 1.8) async -> [DiscoveredServer] {
        await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let servers = scanUDP(duration: duration)
                continuation.resume(returning: servers)
            }
        }
    }

    private static func scanUDP(duration: TimeInterval) -> [DiscoveredServer] {
        var found: [String: DiscoveredServer] = [:]

        let fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
        guard fd >= 0 else { return [] }
        defer { close(fd) }

        var yes: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &yes, socklen_t(MemoryLayout<Int32>.size))

        var tv = timeval(tv_sec: 0, tv_usec: 300_000)
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))

        var bindAddr = sockaddr_in()
        bindAddr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        bindAddr.sin_family = sa_family_t(AF_INET)
        bindAddr.sin_port = 0
        bindAddr.sin_addr = in_addr(s_addr: INADDR_ANY)
        _ = withUnsafePointer(to: &bindAddr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }

        let targets = collectBroadcastAddresses()
        let probeData = Data(discoveryProbe.utf8)
        sendProbes(fd: fd, payload: probeData, targets: targets)

        let start = Date()
        var resent = false
        var buffer = [UInt8](repeating: 0, count: 2048)

        while Date().timeIntervalSince(start) < duration {
            if !resent && Date().timeIntervalSince(start) >= 0.35 {
                sendProbes(fd: fd, payload: probeData, targets: targets)
                resent = true
            }

            var senderAddr = sockaddr_in()
            var senderLen = socklen_t(MemoryLayout<sockaddr_in>.size)
            let bytesRead = withUnsafeMutablePointer(to: &senderAddr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    recvfrom(fd, &buffer, buffer.count, 0, $0, &senderLen)
                }
            }
            guard bytesRead > 0 else { continue }

            let data = Data(buffer[0..<bytesRead])
            var ipBuf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
            inet_ntop(AF_INET, &senderAddr.sin_addr, &ipBuf, socklen_t(INET_ADDRSTRLEN))
            let senderIP = String(cString: ipBuf)

            if let server = parsePacket(data, senderIP: senderIP), found[server.url] == nil {
                found[server.url] = server
            }
        }

        return found.values.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    private static func sendProbes(fd: Int32, payload: Data, targets: [in_addr]) {
        payload.withUnsafeBytes { rawBuf in
            guard let ptr = rawBuf.baseAddress else { return }
            for target in targets {
                var addr = sockaddr_in()
                addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
                addr.sin_family = sa_family_t(AF_INET)
                addr.sin_port = discoveryPort.bigEndian
                addr.sin_addr = target
                _ = withUnsafePointer(to: &addr) {
                    $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                        sendto(fd, ptr, payload.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                    }
                }
            }
        }
    }

    private static func collectBroadcastAddresses() -> [in_addr] {
        var result: [UInt32: in_addr] = [:]
        var globalBcast = in_addr()
        if inet_pton(AF_INET, "255.255.255.255", &globalBcast) == 1 {
            result[globalBcast.s_addr] = globalBcast
        }

        var ifaddrPtr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddrPtr) == 0, let first = ifaddrPtr else {
            return Array(result.values)
        }
        defer { freeifaddrs(ifaddrPtr) }

        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let current = ptr {
            let flags = Int32(current.pointee.ifa_flags)
            let isUp = (flags & IFF_UP) != 0
            let isLoopback = (flags & IFF_LOOPBACK) != 0
            let hasBroadcast = (flags & IFF_BROADCAST) != 0
            if isUp && !isLoopback && hasBroadcast,
               let dst = current.pointee.ifa_dstaddr,
               dst.pointee.sa_family == sa_family_t(AF_INET) {
                let sin = dst.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee }
                result[sin.sin_addr.s_addr] = sin.sin_addr
            }
            ptr = current.pointee.ifa_next
        }
        return Array(result.values)
    }

    private static func parsePacket(_ data: Data, senderIP: String) -> DiscoveredServer? {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let service = json["service"] as? String,
              service == serviceID,
              let httpPort = json["httpPort"] as? Int,
              (1...65535).contains(httpPort) else {
            return nil
        }

        let name = (json["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let appVersion = (json["appVersion"] as? String) ?? ""
        let authRequired = (json["authRequired"] as? Bool) ?? false
        let url = "http://\(senderIP):\(httpPort)"

        return DiscoveredServer(
            name: (name?.isEmpty == false) ? name! : senderIP,
            url: url,
            httpPort: httpPort,
            appVersion: appVersion,
            authRequired: authRequired
        )
    }
}
