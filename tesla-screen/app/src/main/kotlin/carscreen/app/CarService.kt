package carscreen.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.DisplayMetrics
import android.util.Log
import android.view.Display
import android.view.MotionEvent
import carscreen.core.CarBackend
import carscreen.core.CarServer
import carscreen.core.DriveState
import carscreen.core.Pairing
import carscreen.core.StackList
import carscreen.core.TouchTracker
import carscreen.core.WsClient
import org.json.JSONObject
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Ties everything together while the car is in use. All state below is touched only on [control];
 * slow shell commands run on [commands] so that they never delay touches.
 */
class CarService : Service(), CarBackend {
    private lateinit var settings: Settings
    private lateinit var apps: Apps
    private lateinit var shellClient: ShellClient
    private lateinit var wakeLock: PowerManager.WakeLock
    private val controlThread = HandlerThread("car-control")
    private lateinit var control: Handler
    private val commands = Executors.newSingleThreadExecutor()

    @Volatile private var shell: IPhoneShell? = null
    @Volatile private var server: CarServer? = null
    @Volatile private var encoder: Encoder? = null
    private val drive = DriveState()
    private val touch = TouchTracker()

    private var stopping = false
    private var mirror = false
    private var displayId = NO_DISPLAY
    private var pageWidth = 0
    private var pageHeight = 0
    private var targetWidth = 0 // the size touches are scaled to
    private var targetHeight = 0
    private var currentApp: String? = null
    private var deniedApp: String? = null
    private var coveredByRule = false
    private var checking = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        settings = Settings(this)
        controlThread.start()
        control = Handler(controlThread.looper)
        shellClient = ShellClient(
            this,
            onReady = { ready -> control.post { shell = ready; rebuild(newDisplay = true) } },
            onLost = { control.post { onShellLost() } },
        )
        wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "carscreen:session")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        goForeground()
        if (!running) {
            running = true
            report("Запускаю…")
            commands.execute(::startSession)
        }
        return START_NOT_STICKY
    }

    private fun goForeground() {
        val location = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        if (Build.VERSION.SDK_INT < 34) return startForeground(1, notification(), location)
        val special = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        try {
            startForeground(1, notification(), special or location)
        } catch (e: SecurityException) {
            Log.w(TAG, "no access to the location: the car counts as driving", e)
            startForeground(1, notification(), special)
        }
    }

    private fun startSession() {
        try {
            val setup = settings.setup ?: error("сначала вставьте строку настройки с сервера")
            val certificate = Certificates(this).get(setup)
            apps = Apps(this)
            startService(Intent(this, AddressVpn::class.java))
            val until = SystemClock.elapsedRealtime() + ADDRESS_WAIT_MS
            while (!AddressVpn.ready) {
                check(SystemClock.elapsedRealtime() < until) { "система не выдала адрес: разрешите подключение VPN" }
                Thread.sleep(50)
            }
            val pairing = Pairing(settings)
            val started = CarServer(PORT, certificate.sslContext(), pairing, this, AddressVpn.ADDRESS) { Log.i(TAG, it) }
            started.start()
            server = started
            session = Session(pairing, "https://${setup.host}:$PORT")
            wakeLock.acquire(MAX_SESSION_MS)
            Handler(Looper.getMainLooper()).post {
                if (stopping) return@post
                bindShell.run()
                watchSpeed()
                getSystemService(DisplayManager::class.java).registerDisplayListener(rotation, control)
            }
            control.postDelayed(ruleCheck, RULE_CHECK_MS)
            report("Готово. Откройте адрес в браузере машины")
        } catch (e: Exception) {
            Log.e(TAG, "start failed", e)
            report("Не запустилось: ${e.message}")
            stopSelf()
        }
    }

    override fun onDestroy() {
        stopping = true
        running = false
        session = null
        getSystemService(LocationManager::class.java).removeUpdates(speed)
        getSystemService(DisplayManager::class.java).unregisterDisplayListener(rotation)
        startService(Intent(this, AddressVpn::class.java).setAction(AddressVpn.ACTION_STOP))
        control.removeCallbacksAndMessages(null)
        control.post {
            server?.stop()
            runCatching { shell?.close() }
            encoder?.release()
            encoder = null
            shellClient.unbind()
            controlThread.quitSafely()
        }
        commands.shutdown()
        if (wakeLock.isHeld) wakeLock.release()
        if (!status.startsWith("Не запустилось")) report("Остановлено")
        super.onDestroy()
    }

    // ---- the page ----

    override fun icon(appId: String): ByteArray? = apps.icon(appId)

    override fun onOpen(client: WsClient) {
        client.sendText(JSONObject().put("t", "apps").put("list", apps.toJson()).toString())
        control.post {
            control.removeCallbacks(releasePicture)
            sendState()
            report("Машина подключена")
        }
    }

    override fun onClose(client: WsClient) {
        control.post {
            touch.cancel()?.let(::inject)
            if (server?.clientCount == 0) {
                control.postDelayed(releasePicture, KEEP_PICTURE_MS)
                report("Жду браузер машины")
            }
        }
    }

    override fun requestKeyFrame() {
        encoder?.requestKeyFrame()
    }

    override fun onMessage(client: WsClient, message: JSONObject) {
        val type = message.getString("t")
        val id = message.optString("id")
        val finger = message.optInt("id", -1)
        val x = message.optDouble("x", 0.0).toFloat().coerceIn(0f, 1f)
        val y = message.optDouble("y", 0.0).toFloat().coerceIn(0f, 1f)
        control.post {
            when (type) {
                "down" -> if (!covered()) touch.down(finger and 0xff, x, y)?.let(::inject)
                "move" -> touch.move(finger and 0xff, x, y)?.let(::inject)
                "up" -> touch.up(finger and 0xff)?.let(::inject)
                "back" -> if (displayId != NO_DISPLAY) runCatching { shell?.back(displayId) }
                "launch" -> launch(id)
                "navigator" -> openNavigator()
                "mode" -> setMirror(message.optBoolean("mirror"))
                "size" -> onPageSize(client, message.optInt("w"), message.optInt("h"))
                "replay" -> server?.replay(client)
                "key" -> requestKeyFrame()
            }
        }
    }

    private fun sendState() {
        server?.broadcast(
            JSONObject().put("t", "state").put("parked", drive.parked).put("blocked", covered())
                .put("mode", if (mirror) "mirror" else "apps").put("app", deniedApp ?: currentApp).put("canMirror", true)
        )
    }

    private fun sendError(title: String, text: String) {
        report("$title. $text")
        server?.broadcast(JSONObject().put("t", "error").put("title", title).put("text", text))
    }

    // ---- picture ----

    private fun onPageSize(client: WsClient, width: Int, height: Int) {
        if (width !in 200..8000 || height !in 200..8000) return
        val same = width == pageWidth && height == pageHeight
        pageWidth = width
        pageHeight = height
        if (same && encoder != null) server?.replay(client) else rebuild()
    }

    /** Replaces the encoder. The display and the apps on it stay, unless [newDisplay]. */
    private fun rebuild(newDisplay: Boolean = false) {
        control.removeCallbacks(retryPicture)
        val shell = shell ?: return
        if (pageWidth == 0 || stopping || covered()) return
        val (width, height) = if (mirror) phoneSize() else pageWidth to pageHeight
        val scale = min(1.0, sqrt(MAX_PIXELS / (width.toDouble() * height)))
        val w = (width * scale).toInt() / 16 * 16
        val h = (height * scale).toInt() / 16 * 16
        val dpi = (min(w, h) * DisplayMetrics.DENSITY_DEFAULT / SMALLEST_WIDTH_DP).coerceIn(120, 480)
        val old = encoder
        var fresh: Encoder? = null
        try {
            server?.clearVideo()
            fresh = Encoder(w, h, if (settings.smooth) 60 else 30, onFrame = ::onFrame, onFailure = { control.post { pictureFailed("кодер видео остановился") } })
            if (newDisplay || displayId == NO_DISPLAY) {
                displayId = shell.open(fresh.surface, w, h, dpi, mirror)
                encoder = fresh
                if (!mirror) currentApp.let { if (it != null) launch(it) else openNavigator() }
            } else {
                shell.update(fresh.surface, w, h, dpi)
                encoder = fresh
            }
            targetWidth = if (mirror) width else w
            targetHeight = if (mirror) height else h
            old?.release()
        } catch (e: Exception) {
            Log.e(TAG, "no picture", e)
            old?.release()
            encoder = null
            if (fresh != null) { // the encoder is fine, so it is the display that failed
                fresh.release()
                displayId = NO_DISPLAY
            }
            pictureFailed(e.message?.trim().orEmpty().ifEmpty { e.javaClass.simpleName })
        }
        sendState()
    }

    private val retryPicture = Runnable { rebuild() }

    @Volatile
    private var failures = 0

    /** The system can take the encoder away for a moment, for example for a video call, so it is tried again. */
    private fun pictureFailed(reason: String) {
        encoder?.release()
        encoder = null
        if (stopping || server?.clientCount == 0) return
        control.removeCallbacks(retryPicture)
        if (failures < PICTURE_RETRIES) {
            failures++
            control.postDelayed(retryPicture, failures * 1000L)
        } else {
            failures = 0
            sendError("Не удалось создать экран", "$reason. Обновите страницу, чтобы попробовать ещё раз.")
        }
    }

    private fun onFrame(data: ByteArray, key: Boolean, ptsUs: Long) {
        failures = 0
        server?.broadcastVideo(data, key, ptsUs)
    }

    private val releasePicture = Runnable { pausePicture() }

    private fun pausePicture() {
        control.removeCallbacks(retryPicture)
        val old = encoder ?: return
        encoder = null
        runCatching { shell?.update(null, 0, 0, 0) }
        old.release()
        server?.clearVideo()
    }

    private fun setMirror(on: Boolean) {
        if (on == mirror) return
        mirror = on
        deniedApp = null
        // Nothing of the phone is shown before the rule about driving has looked at it.
        coveredByRule = mirror && !drive.parked
        pausePicture()
        runCatching { shell?.close() }
        displayId = NO_DISPLAY
        if (coveredByRule) { sendState(); checkRule() } else rebuild(newDisplay = true)
    }

    private fun phoneSize(): Pair<Int, Int> {
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY).getRealMetrics(metrics)
        return metrics.widthPixels to metrics.heightPixels
    }

    private val rotation = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(id: Int) = Unit
        override fun onDisplayRemoved(id: Int) = Unit
        override fun onDisplayChanged(id: Int) {
            if (mirror && id == Display.DEFAULT_DISPLAY && encoder != null && phoneSize() != targetWidth to targetHeight) rebuild()
        }
    }

    /** Shizuku gives up on a slow start without telling the app, so the request is repeated. Main thread. */
    private val bindShell = object : Runnable {
        private var attempts = 0

        override fun run() {
            if (stopping || shell != null) return
            if (attempts++ == SHELL_ATTEMPTS) return sendError("Shizuku не отвечает", "Перезапустите Shizuku на телефоне, затем нажмите «Стоп» и «Старт».")
            try {
                shellClient.bind()
            } catch (e: Exception) {
                Log.w(TAG, "bind failed", e)
            }
            Handler(Looper.getMainLooper()).postDelayed(this, SHELL_RETRY_MS)
        }
    }

    private fun onShellLost() {
        shell = null
        displayId = NO_DISPLAY
        encoder?.release()
        encoder = null
        server?.clearVideo()
        if (!stopping) sendError("Shizuku остановился", "Запустите Shizuku на телефоне, затем нажмите «Стоп» и «Старт».")
    }

    // ---- apps and touches ----

    private fun openNavigator() {
        deniedApp = null
        apps.navigator?.let(::launch) ?: sendState()
    }

    private fun launch(id: String) {
        val component = apps.component(id) ?: return
        if (!drive.parked && !apps.allowedWhileDriving(id)) {
            deniedApp = id
            sendState()
            return
        }
        deniedApp = null
        currentApp = id
        if (mirror) {
            mirror = false
            coveredByRule = false
            pausePicture()
            runCatching { shell?.close() }
            displayId = NO_DISPLAY
            rebuild(newDisplay = true) // starts currentApp
            return
        }
        val target = displayId
        val shell = shell
        if (target != NO_DISPLAY && shell != null) commands.execute {
            try {
                shell.launch(target, component)
            } catch (e: Exception) {
                Log.w(TAG, "launch failed", e)
            }
            control.postDelayed(::checkRule, 700)
        }
        sendState()
    }

    private fun inject(event: TouchTracker.Event) {
        val shell = shell ?: return
        if (displayId == NO_DISPLAY) return
        val shift = event.index shl MotionEvent.ACTION_POINTER_INDEX_SHIFT
        val action = when (event.action) {
            TouchTracker.Action.DOWN -> MotionEvent.ACTION_DOWN
            TouchTracker.Action.POINTER_DOWN -> MotionEvent.ACTION_POINTER_DOWN or shift
            TouchTracker.Action.MOVE -> MotionEvent.ACTION_MOVE
            TouchTracker.Action.POINTER_UP -> MotionEvent.ACTION_POINTER_UP or shift
            TouchTracker.Action.UP -> MotionEvent.ACTION_UP
            TouchTracker.Action.CANCEL -> MotionEvent.ACTION_CANCEL
        }
        val fingers = event.fingers
        runCatching {
            shell.touch(
                displayId, action,
                IntArray(fingers.size) { fingers[it].id },
                FloatArray(fingers.size) { fingers[it].x * (targetWidth - 1) },
                FloatArray(fingers.size) { fingers[it].y * (targetHeight - 1) },
            )
        }
    }

    // ---- the rule about driving ----

    private fun covered() = coveredByRule || deniedApp != null

    private val speed = LocationListener { location ->
        if (location.hasSpeed() && drive.onSpeed(location.speed, SystemClock.elapsedRealtime())) {
            control.post {
                if (drive.parked) {
                    deniedApp = null
                    setCovered(false)
                    sendState()
                } else {
                    checkRule()
                }
            }
        }
    }

    private fun watchSpeed() {
        try {
            getSystemService(LocationManager::class.java)
                .requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0f, speed, Looper.getMainLooper())
        } catch (e: SecurityException) {
            Log.w(TAG, "no speed: the car counts as driving", e)
        }
    }

    private val ruleCheck = object : Runnable {
        override fun run() {
            checkRule()
            control.postDelayed(this, RULE_CHECK_MS)
        }
    }

    /** Looks at what is really on the display: an app may have been opened from another one. */
    private fun checkRule() {
        if (drive.parked) return setCovered(false)
        val shell = shell ?: return
        val target = if (mirror) Display.DEFAULT_DISPLAY else displayId
        if (checking || target == NO_DISPLAY || server?.clientCount == 0) return
        checking = true
        commands.execute {
            val visible = runCatching { StackList.visiblePackages(shell.stackList(), target) }.getOrNull()
            control.post {
                checking = false
                if (drive.parked) return@post setCovered(false)
                // Output this version of Android words differently: trust only what was started from the car.
                val allowed = visible?.all(apps::allowedWhileDriving)
                    ?: (!mirror && currentApp?.let(apps::allowedWhileDriving) != false)
                setCovered(!allowed)
            }
        }
    }

    private fun setCovered(value: Boolean) {
        val before = coveredByRule
        coveredByRule = value
        if (value && !before) {
            touch.cancel()?.let(::inject)
            pausePicture()
            sendState()
        } else if (!value && encoder == null && !covered() && server?.clientCount != 0) {
            rebuild()
        }
    }

    // ---- notification ----

    private fun notification(): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("session", "Работа с машиной", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, CarService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, "session").setSmallIcon(R.drawable.ic_screen)
            .setContentTitle(getString(R.string.app_name)).setContentText("Экран доступен машине")
            .setContentIntent(open).setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Стоп", stop).build()).build()
    }

    class Session(val pairing: Pairing, val address: String)

    companion object {
        private const val TAG = "CarService"
        private const val NO_DISPLAY = -1
        private const val PORT = 8443
        private const val MAX_PIXELS = 1920.0 * 1200
        private const val SMALLEST_WIDTH_DP = 620
        private const val ADDRESS_WAIT_MS = 30_000L
        private const val PICTURE_RETRIES = 4
        private const val SHELL_ATTEMPTS = 3
        private const val SHELL_RETRY_MS = 35_000L
        private const val RULE_CHECK_MS = 1_500L
        private const val KEEP_PICTURE_MS = 20_000L
        private const val MAX_SESSION_MS = 12 * 60 * 60 * 1000L
        const val ACTION_STOP = "carscreen.app.STOP"

        // Read by MainActivity, which redraws once a second while it is open.
        @Volatile var running = false
            private set
        @Volatile var session: Session? = null
            private set
        @Volatile var status = "Остановлено"
            private set

        private fun report(text: String) { status = text }

        fun start(context: Context) = context.startForegroundService(Intent(context, CarService::class.java))
        fun stop(context: Context) = context.startService(Intent(context, CarService::class.java).setAction(ACTION_STOP))
    }
}
