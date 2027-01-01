package carscreen.core

/**
 * Decides whether the car is parked, from GPS speed alone.
 *
 * It errs towards "driving": that is the state at start, and a stop has to last [PARK_AFTER_MS]
 * so that a red light does not count. When GPS disappears the last state stays, which keeps
 * an underground car park parked and a tunnel driving.
 */
class DriveState {
    private var stillSince: Long? = null

    @Volatile
    var parked = false
        private set

    /** Returns true when [parked] changed. */
    @Synchronized
    fun onSpeed(metresPerSecond: Float, timeMs: Long): Boolean {
        val before = parked
        if (metresPerSecond >= MOVING_MPS) {
            stillSince = null
            parked = false
        } else {
            val since = stillSince ?: timeMs.also { stillSince = it }
            if (timeMs - since >= PARK_AFTER_MS) parked = true
        }
        return parked != before
    }

    companion object {
        const val MOVING_MPS = 2f
        const val PARK_AFTER_MS = 90_000L
    }
}

/** What an app is, as far as the rule about driving is concerned. */
enum class AppKind { NAVIGATION, AUDIO, SYSTEM, OTHER }

object DriveRule {
    /** While driving only maps, sound and the system itself are shown; video, games and browsers are not. */
    fun allowedWhileDriving(kind: AppKind) = kind != AppKind.OTHER

    private val navigation = setOf(
        "com.waze", "com.google.android.apps.maps", "app.organicmaps", "com.sygic.aura",
        "com.here.app.maps", "com.tomtom.gplay.navapp", "com.generalmagic.magicearth", "net.osmand", "net.osmand.plus",
    )
    private val audio = setOf(
        "com.google.android.apps.youtube.music", "com.spotify.music", "com.apple.android.music",
        "deezer.android.app", "com.soundcloud.android", "com.aspiro.tidal", "com.audible.application",
    )

    /** [declaredMaps] and [declaredAudio] are the categories from the app's own manifest. */
    fun kindOf(packageName: String, declaredMaps: Boolean, declaredAudio: Boolean): AppKind = when {
        packageName in navigation || declaredMaps -> AppKind.NAVIGATION
        packageName in audio || declaredAudio -> AppKind.AUDIO
        else -> AppKind.OTHER
    }
}
