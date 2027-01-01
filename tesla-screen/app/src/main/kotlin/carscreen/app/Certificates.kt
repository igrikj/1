package carscreen.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import carscreen.core.SetupLine
import carscreen.core.TlsBundle
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import java.net.URL

/** Keeps the certificate for the car's host name, and renews it from the user's server. */
class Certificates(private val context: Context) {
    private val file = File(context.filesDir, "bundle.pem")

    fun stored(setup: SetupLine): TlsBundle? = runCatching { TlsBundle.parse(file.readText()) }.getOrNull()
        ?.takeIf { it.covers(setup.host) && it.expiresAt > System.currentTimeMillis() }

    /** Blocking. Returns a usable certificate or throws with a reason. */
    fun get(setup: SetupLine): TlsBundle {
        val old = stored(setup)
        if (old != null && old.expiresAt - System.currentTimeMillis() > RENEW_BEFORE_MS) return old
        return try {
            download(setup)
        } catch (e: IOException) {
            old ?: throw e
        }
    }

    private fun download(setup: SetupLine): TlsBundle {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        @Suppress("DEPRECATION")
        val network = connectivity.allNetworks.firstOrNull {
            val can = connectivity.getNetworkCapabilities(it) ?: return@firstOrNull false
            can.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
                can.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
        } ?: throw IOException("нет интернета")
        val connection = network.openConnection(URL(setup.bundleUrl)) as HttpsURLConnection
        try {
            connection.connectTimeout = 10_000
            connection.readTimeout = 10_000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Authorization", "Bearer ${setup.token}")
            if (connection.responseCode != 200) throw IOException("сервер ответил ${connection.responseCode}")
            val text = connection.inputStream.bufferedReader().readText()
            val bundle = try {
                TlsBundle.parse(text)
            } catch (e: Exception) {
                throw IOException("сервер прислал не сертификат", e)
            }
            if (!bundle.covers(setup.host)) throw IOException("сертификат выдан не для ${setup.host}")
            val fresh = File(context.filesDir, "bundle.new")
            fresh.writeText(text)
            if (!fresh.renameTo(file)) throw IOException("не удалось сохранить сертификат")
            return bundle
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        val RENEW_BEFORE_MS = TimeUnit.DAYS.toMillis(25)
    }
}
