package carscreen.core

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Base64
import kotlin.concurrent.thread

private class MemoryStore : TokenStore {
    private var saved = emptySet<String>()
    override fun load() = saved
    override fun save(hashes: Set<String>) { saved = hashes }
}

/** Splits an Annex B file written by `x264 --aud` into access units. */
fun accessUnits(stream: ByteArray): List<ByteArray> {
    val starts = (0 until stream.size - 4).filter {
        stream[it].toInt() == 0 && stream[it + 1].toInt() == 0 && stream[it + 2].toInt() == 0 &&
            stream[it + 3].toInt() == 1 && (stream[it + 4].toInt() and 31) == 9
    }
    return starts.mapIndexed { i, s -> stream.copyOfRange(s, starts.getOrElse(i + 1) { stream.size }) }
}

/** Arguments: clip.h264, port, and optionally a PEM bundle for https. Messages from the page go to stdout. */
fun main(args: Array<String>) {
    val frames = accessUnits(File(args[0]).readBytes())
    val pairing = Pairing(MemoryStore())
    var wantKey = true
    var parked = false
    var app = "com.waze"
    lateinit var server: CarServer
    fun state() = JSONObject().put("t", "state").put("parked", parked).put("mode", "apps").put("app", app)
        .put("canMirror", true).put("blocked", !parked && app == "com.google.android.youtube")
    val backend = object : CarBackend {
        override fun icon(appId: String): ByteArray = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk2PL/PwAFJAKmzl9zXQAAAABJRU5ErkJggg=="
        )
        override fun onOpen(client: WsClient) {
            val list = JSONArray()
            listOf("com.waze" to "Waze", "com.spotify.music" to "Spotify", "com.google.android.youtube" to "YouTube").forEach {
                list.put(JSONObject().put("id", it.first).put("name", it.second).put("quick", true).put("driving", "youtube" !in it.first))
            }
            client.sendText(JSONObject().put("t", "apps").put("list", list).toString())
            client.sendText(state().toString())
            wantKey = true
        }
        override fun onMessage(client: WsClient, message: JSONObject) {
            println("page $message")
            if (message.getString("t") == "launch") app = message.getString("id")
            if (message.getString("t") == "navigator") app = "com.waze"
            server.broadcast(state())
        }
        override fun onClose(client: WsClient) = println("closed")
        override fun requestKeyFrame() { wantKey = true }
    }
    val tls = args.getOrNull(2)?.let { TlsBundle.parse(File(it).readText()).sslContext() }
    server = CarServer(args[1].toInt(), tls, pairing, backend) { println("log $it") }
    server.start()
    println("pin ${pairing.pin}")
    thread(isDaemon = true) {
        while (true) {
            when (readlnOrNull() ?: break) { "park" -> parked = true; "drive" -> parked = false }
            server.broadcast(state())
        }
    }
    var n = 0
    while (true) {
        val frame = frames[n % frames.size]
        val key = H264.codecString(frame) != null
        server.broadcastVideo(frame, key, n * 33_333L)
        n++
        Thread.sleep(33)
    }
}
