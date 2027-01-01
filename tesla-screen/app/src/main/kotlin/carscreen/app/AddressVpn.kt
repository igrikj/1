package carscreen.app

import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.util.Log

/**
 * Gives the phone the extra address [ADDRESS], and nothing else: there are no routes, so no traffic goes through it.
 * The car's browser refuses the usual private addresses (192.168.x.x), but opens this one.
 */
class AddressVpn : VpnService() {
    private val tunnels = ArrayList<ParcelFileDescriptor>()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            closeTunnels()
            stopSelf()
            return START_NOT_STICKY
        }
        if (tunnels.isEmpty()) {
            try {
                tunnels += establish(ADDRESS)
                // Newer Android drops packets that reach the address of the active VPN from another interface,
                // such as the hotspot. With a second tunnel active, the first address stays on the phone without that rule.
                if (!Settings(this).singleTunnel) tunnels += establish(SPARE_ADDRESS)
                ready = true
            } catch (e: Exception) {
                Log.e("CarAddress", "no address", e)
                closeTunnels()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private fun establish(address: String): ParcelFileDescriptor =
        Builder().setSession(getString(R.string.app_name)).addAddress(address, 32)
            .addAllowedApplication(packageName).allowBypass().setBlocking(false)
            .establish() ?: error("VPN permission is missing")

    override fun onRevoke() {
        closeTunnels()
        stopSelf()
    }

    override fun onDestroy() {
        closeTunnels()
        super.onDestroy()
    }

    /** The system keeps this service bound while a tunnel is open, so stopSelf() alone would not end it. */
    private fun closeTunnels() {
        ready = false
        tunnels.forEach { runCatching { it.close() } }
        tunnels.clear()
    }

    companion object {
        /** server/setup.sh tells the user to point the car's host name here; keep the two equal. */
        const val ADDRESS = "100.99.7.7"
        private const val SPARE_ADDRESS = "192.168.231.231"
        const val ACTION_STOP = "carscreen.app.STOP_ADDRESS"

        @Volatile
        var ready = false
            private set
    }
}
