package carscreen.app

import android.content.Context
import carscreen.core.SetupLine
import carscreen.core.TokenStore

class Settings(context: Context) : TokenStore {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var setup: SetupLine?
        get() = prefs.getString("setup", null)?.let(SetupLine::parse)
        set(value) = prefs.edit().putString("setup", value?.let { "carscreen|${it.host}|${it.bundleUrl}|${it.token}" }).apply()

    var smooth: Boolean
        get() = prefs.getBoolean("smooth", false)
        set(value) = prefs.edit().putBoolean("smooth", value).apply()

    var singleTunnel: Boolean
        get() = prefs.getBoolean("single_tunnel", false)
        set(value) = prefs.edit().putBoolean("single_tunnel", value).apply()

    override fun load(): Set<String> = prefs.getStringSet("browsers", emptySet())!!.toSet()
    override fun save(hashes: Set<String>) = prefs.edit().putStringSet("browsers", hashes).apply()
}
