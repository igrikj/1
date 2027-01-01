package carscreen.core

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.WebSocket
import java.nio.ByteBuffer
import java.util.concurrent.CompletionStage
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.test.*

class CoreTest {
    private class Store : TokenStore {
        var saved = emptySet<String>()
        override fun load() = saved
        override fun save(hashes: Set<String>) { saved = hashes }
    }

    // ---- rules about driving ----

    @Test fun startsAsDriving() = assertFalse(DriveState().parked)

    @Test fun redLightIsNotParking() {
        val s = DriveState()
        s.onSpeed(14f, 0); s.onSpeed(0f, 1_000); s.onSpeed(0f, 60_000)
        assertFalse(s.parked)
        s.onSpeed(5f, 61_000); s.onSpeed(0f, 62_000); s.onSpeed(0f, 100_000)
        assertFalse(s.parked, "the stop must be counted from the last movement")
    }

    @Test fun parksAfterLongStopAndEndsAtOnce() {
        val s = DriveState()
        s.onSpeed(0f, 0)
        assertTrue(s.onSpeed(0.3f, DriveState.PARK_AFTER_MS))
        assertTrue(s.parked)
        assertTrue(s.onSpeed(3f, DriveState.PARK_AFTER_MS + 1000))
        assertFalse(s.parked)
    }

    @Test fun onlyMapsAndSoundWhileDriving() {
        fun allowed(p: String, maps: Boolean = false, audio: Boolean = false) =
            DriveRule.allowedWhileDriving(DriveRule.kindOf(p, maps, audio))
        assertTrue(allowed("com.waze")); assertTrue(allowed("com.google.android.apps.youtube.music"))
        assertTrue(allowed("some.navigator", maps = true))
        assertFalse(allowed("com.google.android.youtube")); assertFalse(allowed("com.android.chrome"))
        assertFalse(allowed("unknown.app"))
    }

    // ---- what is on the display ----

    private val stacks = """
        RootTask id=12 bounds=[0,0][1600,1200] displayId=7 userId=0
         configuration={1.0 mWindowingMode=fullscreen mActivityType=standard}
          taskId=12: com.waze/com.waze.FreeMapAppActivity bounds=[0,0][1600,1200] userId=0 visible=true topActivity=ComponentInfo{com.waze/com.waze.MainActivity}

        RootTask id=11 bounds=[0,0][1600,1200] displayId=7 userId=0
          taskId=11: com.google.android.youtube/.Home bounds=[0,0][1600,1200] userId=0 visible=false topActivity=ComponentInfo{com.google.android.youtube/x.Y}

        RootTask id=1 bounds=[0,0][1080,2400] displayId=0 userId=0
          taskId=2: com.launcher/com.launcher.Home bounds=[0,0][1080,2400] userId=0 visible=true topActivity=ComponentInfo{com.launcher/com.launcher.Home}
    """.trimIndent()

    @Test fun findsVisibleApps() {
        assertEquals(setOf("com.waze"), StackList.visiblePackages(stacks, 7))
        assertEquals(setOf("com.launcher"), StackList.visiblePackages(stacks, 0))
        assertEquals(emptySet(), StackList.visiblePackages(stacks, 3))
        assertNull(StackList.visiblePackages("Error: unknown command", 7))
    }

    // ---- touch ----

    @Test fun twoFingers() {
        val t = TouchTracker()
        assertEquals(TouchTracker.Action.DOWN, t.down(5, .1f, .1f)!!.action)
        val second = t.down(9, .2f, .2f)!!
        assertEquals(TouchTracker.Action.POINTER_DOWN, second.action); assertEquals(1, second.index)
        assertEquals(.5f, t.move(5, .5f, .5f)!!.fingers[0].x)
        val lifted = t.up(5)!!
        assertEquals(TouchTracker.Action.POINTER_UP, lifted.action); assertEquals(0, lifted.index)
        assertEquals(2, lifted.fingers.size)
        assertEquals(TouchTracker.Action.UP, t.up(9)!!.action)
        assertNull(t.move(9, 0f, 0f)); assertNull(t.cancel())
    }

    // ---- pairing ----

    @Test fun pairingLocksAfterFiveMistakes() {
        var time = 0L
        val store = Store()
        val p = Pairing(store) { time }
        val first = p.pin
        val wrong = if (first == "000000") "000001" else "000000"
        repeat(5) { assertNull(p.pair(wrong)) }
        assertNull(p.pair(p.pin), "locked")
        time = 60_001
        val token = assertNotNull(p.pair(p.pin))
        assertTrue(p.isPaired(token)); assertFalse(p.isPaired("x")); assertFalse(p.isPaired(null))
        assertFalse(store.saved.contains(token), "only hashes are stored")
        assertTrue(Pairing(store).isPaired(token), "survives a restart")
        p.forgetAll(); assertFalse(p.isPaired(token))
    }

    @Test fun codeWorksOnce() {
        val p = Pairing(Store()); val pin = p.pin
        assertNotNull(p.pair(pin))
        if (p.pin != pin) assertNull(p.pair(pin))
    }

    // ---- server ----

    private class Backend : CarBackend {
        val messages = LinkedBlockingQueue<JSONObject>()
        val opened = LinkedBlockingQueue<WsClient>()
        var keyRequests = 0
        override fun icon(appId: String) = if (appId == "a.b") byteArrayOf(1, 2) else null
        override fun onOpen(client: WsClient) { opened += client }
        override fun onMessage(client: WsClient, message: JSONObject) { messages += message }
        override fun onClose(client: WsClient) {}
        override fun requestKeyFrame() { keyRequests++ }
    }

    private val backend = Backend()
    private val pairing = Pairing(Store())
    private val server = CarServer(0, null, pairing, backend).also { it.start() }
    private val base get() = "http://localhost:${server.localPort}"

    @AfterTest fun stop() = server.stop()

    private fun request(path: String, cookie: String? = null, post: String? = null, origin: String? = base): HttpURLConnection {
        System.setProperty("sun.net.http.allowRestrictedHeaders", "true")
        val c = URI(base + path).toURL().openConnection() as HttpURLConnection
        cookie?.let { c.setRequestProperty("Cookie", "car=$it") }
        origin?.let { c.setRequestProperty("Origin", it) }
        if (post != null) { c.doOutput = true; c.outputStream.use { it.write(post.toByteArray()) } }
        return c
    }

    @Test fun nothingWithoutPairing() {
        assertEquals(200, request("/").responseCode)
        assertEquals(401, request("/me").responseCode)
        assertEquals(404, request("/icon/a.b").responseCode)
        assertEquals(401, request("/ws").responseCode)
        assertEquals(403, request("/pair", post = "nope").responseCode)
        assertEquals(400, request("/pair", post = pairing.pin, origin = "http://evil.example").responseCode)
    }

    private fun token() = request("/pair", post = pairing.pin).let {
        assertEquals(204, it.responseCode)
        val cookie = it.getHeaderField("Set-Cookie")
        assertTrue("HttpOnly" in cookie && "SameSite=Strict" in cookie)
        cookie.substringAfter("car=").substringBefore(';')
    }

    private class Listener : WebSocket.Listener {
        val binary = LinkedBlockingQueue<ByteArray>()
        override fun onBinary(ws: WebSocket, data: ByteBuffer, last: Boolean): CompletionStage<*>? {
            binary += ByteArray(data.remaining()).also(data::get); ws.request(1); return null
        }
    }

    private fun open(token: String, origin: String = base, listener: WebSocket.Listener = Listener()): WebSocket =
        HttpClient.newHttpClient().newWebSocketBuilder().header("Cookie", "car=$token").header("Origin", origin)
            .buildAsync(URI("ws://localhost:${server.localPort}/ws"), listener).get(5, TimeUnit.SECONDS)

    @Test fun streamsBothWays() {
        val token = token()
        assertEquals(204, request("/me", token).responseCode)
        assertContentEquals(byteArrayOf(1, 2), request("/icon/a.b", token).inputStream.readBytes())
        val listener = Listener()
        val ws = open(token, listener = listener)
        ws.sendText("""{"t":"down","id":1}""", true).get()
        assertEquals("down", backend.messages.poll(5, TimeUnit.SECONDS)!!.getString("t"))
        ws.sendText("not json", true).get()
        ws.sendText("""{"t":"x","pad":"${"y".repeat(300)}"}""", true).get()
        assertEquals("x", backend.messages.poll(5, TimeUnit.SECONDS)!!.getString("t"))
        server.broadcastVideo(ByteArray(10), key = false, ptsUs = 1) // no key frame yet: must be skipped
        server.broadcastVideo(ByteArray(70_000) { it.toByte() }, key = true, ptsUs = 2)
        val got = ArrayList<Byte>()
        while (got.size < 70_009) got += assertNotNull(listener.binary.poll(5, TimeUnit.SECONDS)).toList()
        assertEquals(1, got[0]); assertEquals(2, got[8]); assertEquals(5, got[9 + 5])
    }

    @Test fun otherSitesCannotUseTheCookie() {
        val token = token()
        assertFails { open(token, origin = "http://evil.example") }
    }

    @Test fun slowBrowserGetsNewestPictureNotBacklog() {
        val client = WsClient(Socket(), java.io.ByteArrayOutputStream()) // no writer: nothing leaves the queue
        assertTrue(client.sendVideo(ByteArray(1), true))
        val results = (1..30).map { client.sendVideo(ByteArray(1), false) }
        assertEquals(1, results.count { !it }, "asks for one key frame, not one per dropped frame")
        assertTrue(client.sendVideo(ByteArray(1), true))
    }

    @Test fun stillScreenIsReplayedToNewBrowser() {
        server.broadcastVideo(byteArrayOf(7), key = true, ptsUs = 1)
        server.broadcastVideo(byteArrayOf(8), key = false, ptsUs = 2)
        val listener = Listener()
        open(token(), listener = listener)
        server.replay(assertNotNull(backend.opened.poll(5, TimeUnit.SECONDS)))
        val first = assertNotNull(listener.binary.poll(5, TimeUnit.SECONDS))
        val second = assertNotNull(listener.binary.poll(5, TimeUnit.SECONDS))
        assertEquals(listOf<Byte>(3, 7), listOf(first[0], first[9]))
        assertEquals(listOf<Byte>(2, 8), listOf(second[0], second[9]))
    }

    @Test fun otherAddressesAreRefused() {
        val closed = CarServer(0, null, pairing, backend, onlyAddress = "100.99.7.7").also { it.start() }
        assertFails { URI("http://localhost:${closed.localPort}/").toURL().openStream() }
        closed.stop()
    }

    @Test fun readsSetupLine() {
        val line = "carscreen|car.example.com|https://cert.example.com:9443/bundle|abcdefghijklmnopqrstuvwxyz012345"
        val setup = assertNotNull(SetupLine.parse("  $line\n"))
        assertEquals("car.example.com", setup.host)
        assertNull(SetupLine.parse(line.replace("https:", "http:")))
        assertNull(SetupLine.parse("carscreen|car.example.com"))
        assertNull(SetupLine.parse(line.replace("car.example.com", "car example")))
    }

    @Test fun readsCodecFromSps() {
        val frame = byteArrayOf(0, 0, 0, 1, 9, 16, 0, 0, 0, 1, 0x67, 0x64, 0x00, 0x2a, 1)
        assertEquals("avc1.64002a", H264.codecString(frame))
        assertNull(H264.codecString(byteArrayOf(0, 0, 0, 1, 0x41, 1, 2, 3)))
    }
}
