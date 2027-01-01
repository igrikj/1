package carscreen.app

import android.annotation.SuppressLint
import android.content.AttributionSource
import android.content.Context
import android.content.ContextWrapper
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.InputEvent
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import java.lang.reflect.InvocationTargetException
import java.util.concurrent.TimeUnit
import kotlin.system.exitProcess

/**
 * The part that needs the rights of `adb shell`: a separate display, starting apps on it and touching it.
 * These calls are not public API, so they go through reflection and can differ between Android versions.
 */
@SuppressLint("PrivateApi", "DiscouragedPrivateApi", "BlockedPrivateApi", "SoonBlockedPrivateApi")
class PhoneShell(context: Context) : IPhoneShell.Stub() {

    /** The system checks that the package belongs to the calling user, which here is the shell. */
    private class ShellContext(base: Context) : ContextWrapper(base) {
        override fun getPackageName() = SHELL
        override fun getOpPackageName() = SHELL
        override fun getApplicationContext(): Context = this
        override fun getAttributionSource(): AttributionSource =
            AttributionSource.Builder(android.os.Process.SHELL_UID).setPackageName(SHELL).build()
    }

    private val displays: DisplayManager = DisplayManager::class.java.getDeclaredConstructor(Context::class.java)
        .apply { isAccessible = true }.newInstance(ShellContext(context))

    private val inputManager: Any = run {
        val name = if (Build.VERSION.SDK_INT >= 34) "android.hardware.input.InputManagerGlobal"
        else "android.hardware.input.InputManager"
        Class.forName(name).getDeclaredMethod("getInstance").invoke(null)!!
    }
    private val inject = inputManager.javaClass.getMethod("injectInputEvent", InputEvent::class.java, Int::class.java)
    private val setDisplayId = InputEvent::class.java.getMethod("setDisplayId", Int::class.java)

    private var display: VirtualDisplay? = null
    private var downTime = 0L

    override fun destroy() {
        close()
        exitProcess(0)
    }

    @Synchronized
    override fun open(surface: Surface, width: Int, height: Int, dpi: Int, mirrorPhone: Boolean): Int = reporting {
        close()
        if (mirrorPhone) {
            display = DisplayManager::class.java.getMethod(
                "createVirtualDisplay", String::class.java, Int::class.java, Int::class.java, Int::class.java, Surface::class.java,
            ).invoke(null, "car-mirror", width, height, PHONE_DISPLAY, surface) as VirtualDisplay
            PHONE_DISPLAY
        } else {
            val created = displays.createVirtualDisplay("car", width, height, dpi, surface, displayFlags())
                ?: error("the system did not create a display")
            display = created
            val id = created.display.displayId
            runCatching { keyboardOnDisplay(id) }.onFailure { Log.w(TAG, "keyboard stays on the phone", it) }
            id
        }
    }

    @Synchronized
    override fun update(surface: Surface?, width: Int, height: Int, dpi: Int) = reporting {
        val current = display ?: error("no display")
        current.surface = surface
        if (surface != null) current.resize(width, height, dpi)
    }

    @Synchronized
    override fun close() {
        display?.release()
        display = null
    }

    override fun launch(displayId: Int, component: String) {
        val output = run(
            "cmd", "activity", "start-activity", "--display", displayId.toString(), "-f", "0x10200000",
            "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", component,
        )
        check("Error" !in output) { output.trim() }
    }

    override fun stackList(): String = run("cmd", "activity", "stack", "list")

    override fun touch(displayId: Int, action: Int, ids: IntArray, xs: FloatArray, ys: FloatArray) {
        val now = SystemClock.uptimeMillis()
        if (action == MotionEvent.ACTION_DOWN) downTime = now
        val properties = Array(ids.size) { i ->
            MotionEvent.PointerProperties().apply { id = ids[i]; toolType = MotionEvent.TOOL_TYPE_FINGER }
        }
        val coordinates = Array(ids.size) { i ->
            MotionEvent.PointerCoords().apply { x = xs[i]; y = ys[i]; pressure = 1f; size = 1f }
        }
        val event = MotionEvent.obtain(
            downTime, now, action, ids.size, properties, coordinates, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0,
        )
        send(event, displayId)
        event.recycle()
    }

    override fun back(displayId: Int) {
        val now = SystemClock.uptimeMillis()
        for (action in intArrayOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
            send(
                KeyEvent(now, now, action, KeyEvent.KEYCODE_BACK, 0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, InputDevice.SOURCE_KEYBOARD),
                displayId,
            )
        }
    }

    private fun send(event: InputEvent, displayId: Int) {
        setDisplayId.invoke(event, displayId)
        inject.invoke(inputManager, event, INJECT_ASYNC)
    }

    private fun keyboardOnDisplay(displayId: Int) {
        val binder = Class.forName("android.os.ServiceManager").getMethod("getService", String::class.java).invoke(null, "window")
        val windows = Class.forName("android.view.IWindowManager\$Stub").getMethod("asInterface", IBinder::class.java).invoke(null, binder)!!
        windows.javaClass.getMethod("setDisplayImePolicy", Int::class.java, Int::class.java).invoke(windows, displayId, IME_LOCAL)
    }

    private fun run(vararg command: String): String {
        val process = ProcessBuilder(*command).redirectErrorStream(true).start()
        process.outputStream.close()
        val output = process.inputStream.bufferedReader().readText()
        if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroy()
        return output
    }

    /** Only a few exception types cross the process border, so others are turned into one that does. */
    private inline fun <T> reporting(block: () -> T): T = try {
        block()
    } catch (e: InvocationTargetException) {
        Log.e(TAG, "call failed", e.targetException)
        throw IllegalStateException(e.targetException.toString())
    } catch (e: Exception) {
        Log.e(TAG, "call failed", e)
        throw IllegalStateException(e.toString())
    }

    private companion object {
        const val TAG = "CarShell"
        const val SHELL = "com.android.shell"
        const val PHONE_DISPLAY = 0
        const val INJECT_ASYNC = 0
        const val IME_LOCAL = 0

        /** Flags of android.hardware.display.DisplayManager, most of them hidden. */
        fun displayFlags(): Int {
            var flags = (1 shl 0) or // public
                (1 shl 1) or // presentation
                (1 shl 3) or // own content only
                (1 shl 6) or // supports touch
                (1 shl 8) or // close its apps together with it
                (1 shl 10) or // trusted
                (1 shl 11) or // own display group
                (1 shl 12) or // stays unlocked
                (1 shl 13) // no touch sounds
            if (Build.VERSION.SDK_INT >= 34) flags = flags or (1 shl 14) // own focus: the phone stays usable
            return flags
        }
    }
}
