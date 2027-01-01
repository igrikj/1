package carscreen.core

import java.security.MessageDigest
import java.security.SecureRandom

/** Where hashes of the tokens given to paired browsers are kept. */
interface TokenStore {
    fun load(): Set<String>
    fun save(hashes: Set<String>)
}

/**
 * The stream is a remote control of the phone, and anyone on the same Wi-Fi can reach the port.
 * A browser gets in only after typing the code that the phone shows.
 */
class Pairing(private val store: TokenStore, private val now: () -> Long = System::currentTimeMillis) {
    private val random = SecureRandom()
    private var hashes = store.load()
    private var failures = 0
    private var lockedUntil = 0L

    @Volatile
    var pin: String = newPin()
        private set

    /** Returns a fresh token, or null when the code is wrong or attempts are paused. */
    @Synchronized
    fun pair(candidate: String): String? {
        if (now() < lockedUntil) return null
        if (!MessageDigest.isEqual(candidate.toByteArray(), pin.toByteArray())) {
            if (++failures >= MAX_FAILURES) {
                failures = 0
                lockedUntil = now() + LOCK_MS
                pin = newPin()
            }
            return null
        }
        failures = 0
        pin = newPin()
        val token = ByteArray(24).also(random::nextBytes).joinToString("") { "%02x".format(it) }
        hashes = hashes + hash(token)
        store.save(hashes)
        return token
    }

    @Synchronized
    fun isPaired(token: String?): Boolean = token != null && hash(token) in hashes

    @Synchronized
    fun forgetAll() {
        hashes = emptySet()
        store.save(hashes)
        pin = newPin()
    }

    private fun newPin() = "%06d".format(random.nextInt(1_000_000))

    private fun hash(token: String) = MessageDigest.getInstance("SHA-256")
        .digest(token.toByteArray()).joinToString("") { "%02x".format(it) }

    private companion object {
        const val MAX_FAILURES = 5
        const val LOCK_MS = 60_000L
    }
}
