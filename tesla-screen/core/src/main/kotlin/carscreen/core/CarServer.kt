package carscreen.core

import org.json.JSONException
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.ByteBuffer
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Semaphore
import javax.net.ssl.SSLContext
import kotlin.concurrent.thread

/** What the phone does for the page. Calls come from connection threads. */
interface CarBackend {
    fun icon(appId: String): ByteArray?
    fun onOpen(client: WsClient)
    fun onMessage(client: WsClient, message: JSONObject)
    fun onClose(client: WsClient)
    fun requestKeyFrame()
}

/**
 * Serves the page, the pairing call, app icons and the stream socket on one port.
 * [tls] is null only for tests and the desktop demo: the car's browser decodes video on https pages only.
 */
class CarServer(
    private val port: Int,
    private val tls: SSLContext?,
    private val pairing: Pairing,
    private val backend: CarBackend,
    /** When set, connections to any other address of the phone (home Wi-Fi, mobile network) are refused. */
    private val onlyAddress: String? = null,
    private val log: (String) -> Unit = {},
) {
    private val clients = CopyOnWriteArraySet<WsClient>()
    private val slots = Semaphore(MAX_CONNECTIONS)
    private var socket: ServerSocket? = null
    private val sinceKey = ArrayList<ByteArray>()

    val localPort: Int get() = socket?.localPort ?: -1
    val clientCount: Int get() = clients.size

    fun start() {
        val server = tls?.serverSocketFactory?.createServerSocket() ?: ServerSocket()
        server.reuseAddress = true
        server.bind(InetSocketAddress(port))
        socket = server
        thread(name = "car-accept", isDaemon = true) {
            while (!server.isClosed) {
                val connection = try { server.accept() } catch (_: IOException) { continue }
                val foreign = onlyAddress != null && connection.localAddress.hostAddress != onlyAddress
                if (foreign || !slots.tryAcquire()) {
                    runCatching { connection.close() }
                    continue
                }
                thread(name = "car-connection", isDaemon = true) {
                    try {
                        serve(connection)
                    } catch (e: IOException) {
                        log("connection: ${e.message}")
                    } finally {
                        runCatching { connection.close() }
                        slots.release()
                    }
                }
            }
        }
    }

    fun stop() {
        runCatching { socket?.close() }
        clients.forEach { it.close() }
    }

    fun broadcast(message: JSONObject) {
        val text = message.toString()
        clients.forEach { it.sendText(text) }
    }

    /** [frame] is one H.264 access unit; key frames must carry SPS and PPS. */
    fun broadcastVideo(frame: ByteArray, key: Boolean, ptsUs: Long) {
        var needKey = false
        synchronized(sinceKey) {
            if (key) sinceKey.clear()
            val packet = packet(frame, if (key) KEY else 0, ptsUs)
            if (key || sinceKey.isNotEmpty()) {
                if (sinceKey.size < MAX_REPLAY) sinceKey += packet
                else { sinceKey.clear(); needKey = true }
            }
            clients.forEach { if (!it.sendVideo(packet, key)) needKey = true }
        }
        if (needKey) backend.requestKeyFrame()
    }

    /** Brings one browser up to the current picture. */
    fun replay(client: WsClient) {
        val frames = synchronized(sinceKey) {
            // The flag tells the page not to treat the burst as lag.
            sinceKey.map { old -> old.copyOf().also { it[0] = (it[0].toInt() or REPLAY).toByte() } }
                .also(client::sendReplay)
        }
        if (frames.isEmpty()) backend.requestKeyFrame()
    }

    /** Forgets the picture, for when the source is replaced or must not be shown. */
    fun clearVideo() = synchronized(sinceKey) { sinceKey.clear() }

    private fun packet(frame: ByteArray, flags: Int, ptsUs: Long): ByteArray =
        ByteBuffer.allocate(9 + frame.size).put(flags.toByte()).putLong(ptsUs).put(frame).array()

    private class Request(val method: String, val path: String, val headers: Map<String, String>) {
        val cookie: String? = headers["cookie"]?.split(';')?.map { it.trim() }
            ?.firstOrNull { it.startsWith("$COOKIE=") }?.substringAfter('=')
    }

    private fun serve(connection: Socket) {
        connection.soTimeout = HTTP_TIMEOUT_MS
        connection.tcpNoDelay = true
        val input = BufferedInputStream(connection.getInputStream())
        val out = BufferedOutputStream(connection.getOutputStream(), 64 * 1024)
        while (true) {
            val request = readRequest(input) ?: return
            val paired = pairing.isPaired(request.cookie)
            val path = request.path.substringBefore('?')
            when {
                request.method == "GET" && path == "/ws" -> {
                    if (!paired) return respond(out, 401)
                    return socketSession(connection, input, out, request)
                }
                request.method == "POST" && path == "/pair" -> pair(input, out, request)
                request.method != "GET" -> return respond(out, 405)
                path == "/" -> respond(out, 200, "text/html; charset=utf-8", page)
                path == "/me" -> respond(out, if (paired) 204 else 401)
                path.startsWith("/icon/") && paired -> {
                    val icon = backend.icon(path.removePrefix("/icon/"))
                    if (icon == null) respond(out, 404)
                    else respond(out, 200, "image/png", icon, "Cache-Control: private, max-age=86400")
                }
                else -> respond(out, 404)
            }
        }
    }

    private fun pair(input: InputStream, out: OutputStream, request: Request) {
        val length = request.headers["content-length"]?.toIntOrNull() ?: 0
        if (length !in 1..MAX_PIN_BODY || !sameOrigin(request)) return respond(out, 400)
        val body = ByteArray(length)
        var read = 0
        while (read < length) {
            val n = input.read(body, read, length - read)
            if (n < 0) return
            read += n
        }
        val token = pairing.pair(String(body).trim()) ?: return respond(out, 403)
        val secure = if (tls != null) "; Secure" else ""
        respond(out, 204, extra = "Set-Cookie: $COOKIE=$token; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict$secure")
    }

    private fun socketSession(connection: Socket, input: InputStream, out: OutputStream, request: Request) {
        val key = request.headers["sec-websocket-key"]
        if (key == null || !sameOrigin(request)) return respond(out, 400)
        out.write(
            ("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: ${Ws.acceptKey(key)}\r\n\r\n").toByteArray()
        )
        out.flush()
        connection.soTimeout = WS_TIMEOUT_MS
        val client = WsClient(connection, out)
        thread(name = "car-writer", isDaemon = true) { client.writeLoop() }
        clients += client
        try {
            backend.onOpen(client)
            while (true) {
                val message = Ws.read(input) { control ->
                    if (control.opcode == Ws.PING) client.control(Ws.PONG, control.data)
                    if (control.opcode == Ws.CLOSE) throw IOException("closed by the page")
                }
                if (message.opcode != Ws.TEXT) continue
                try {
                    backend.onMessage(client, JSONObject(String(message.data)))
                } catch (e: JSONException) {
                    log("bad message: ${e.message}")
                }
            }
        } finally {
            clients -= client
            client.close()
            backend.onClose(client)
        }
    }

    /** Another site open in the same browser must not reach the phone with the cookie of this page. */
    private fun sameOrigin(request: Request): Boolean {
        val origin = request.headers["origin"] ?: return false
        return origin.substringAfter("://") == request.headers["host"]
    }

    private fun readRequest(input: InputStream): Request? {
        val head = StringBuilder()
        while (!head.endsWith("\r\n\r\n")) {
            val c = input.read()
            if (c < 0) return null
            head.append(c.toChar())
            if (head.length > MAX_HEAD) throw IOException("request head is too long")
        }
        val lines = head.split("\r\n")
        val parts = lines.first().split(' ')
        if (parts.size != 3) throw IOException("bad request line")
        val headers = lines.drop(1).filter { ':' in it }
            .associate { it.substringBefore(':').trim().lowercase() to it.substringAfter(':').trim() }
        return Request(parts[0], parts[1], headers)
    }

    private fun respond(
        out: OutputStream, status: Int, type: String? = null, body: ByteArray = ByteArray(0), extra: String? = null,
    ) {
        val head = StringBuilder("HTTP/1.1 $status ${REASONS[status] ?: "Status"}\r\n")
        if (type != null) head.append("Content-Type: $type\r\n")
        if (status != 204) head.append("Content-Length: ${body.size}\r\n")
        if (extra != null) head.append(extra).append("\r\n")
        if (extra?.startsWith("Cache-Control") != true) head.append("Cache-Control: no-store\r\n")
        head.append("X-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\n\r\n")
        out.write(head.toString().toByteArray())
        out.write(body)
        out.flush()
    }

    private val page: ByteArray by lazy {
        CarServer::class.java.getResourceAsStream("/web/index.html")!!.use { it.readBytes() }
    }

    private companion object {
        const val KEY = 1
        const val REPLAY = 2
        const val MAX_REPLAY = 600
        const val COOKIE = "car"
        const val MAX_CONNECTIONS = 24
        const val MAX_HEAD = 16 * 1024
        const val MAX_PIN_BODY = 32
        const val HTTP_TIMEOUT_MS = 20_000
        const val WS_TIMEOUT_MS = 30_000 // the browser answers a ping every 10 s
        val REASONS = mapOf(
            200 to "OK", 204 to "No Content", 400 to "Bad Request", 401 to "Unauthorized",
            403 to "Forbidden", 404 to "Not Found", 405 to "Method Not Allowed",
        )
    }
}
