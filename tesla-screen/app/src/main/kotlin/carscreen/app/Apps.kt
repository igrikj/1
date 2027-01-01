package carscreen.app

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.telecom.TelecomManager
import carscreen.core.AppKind
import carscreen.core.DriveRule
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/** Apps that can be started from the car. */
class Apps(private val context: Context) {
    private class Entry(val id: String, val name: String, val component: String)

    private val packages = context.packageManager
    private val entries: Map<String, Entry> = packages
        .queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), PackageManager.ResolveInfoFlags.of(0))
        .map { it.activityInfo }
        .filter { it.packageName != context.packageName }
        .distinctBy { it.packageName }
        .map { Entry(it.packageName, it.loadLabel(packages).toString(), "${it.packageName}/${it.name}") }
        .sortedBy { it.name.lowercase() }
        .associateBy { it.id }

    private val system: Set<String> = buildSet {
        add(context.packageName)
        add("com.android.systemui")
        context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage?.let(::add)
        packages.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.ResolveInfoFlags.of(0))
            .forEach { add(it.activityInfo.packageName) }
        remove("com.android.settings") // it declares a fallback home screen
    }

    val navigator: String? = NAVIGATORS.firstOrNull { it in entries }

    fun component(id: String): String? = entries[id]?.component

    fun allowedWhileDriving(id: String): Boolean {
        if (id in system) return true
        val category = runCatching { packages.getApplicationInfo(id, PackageManager.ApplicationInfoFlags.of(0)).category }
            .getOrDefault(ApplicationInfo.CATEGORY_UNDEFINED)
        val kind = DriveRule.kindOf(id, category == ApplicationInfo.CATEGORY_MAPS, category == ApplicationInfo.CATEGORY_AUDIO)
        return kind != AppKind.OTHER && DriveRule.allowedWhileDriving(kind)
    }

    fun toJson(): JSONArray = JSONArray().apply {
        val quick = QUICK.filter { it in entries }
        val ordered = quick.mapNotNull { entries[it] } + entries.values.filter { it.id !in quick }
        ordered.forEach {
            put(
                JSONObject().put("id", it.id).put("name", it.name)
                    .put("quick", it.id in quick).put("driving", allowedWhileDriving(it.id))
            )
        }
    }

    fun icon(id: String): ByteArray? {
        if (id !in entries) return null
        val drawable = runCatching { packages.getApplicationIcon(id) }.getOrNull() ?: return null
        val bitmap = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
        drawable.setBounds(0, 0, ICON_PX, ICON_PX)
        drawable.draw(Canvas(bitmap))
        return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    private companion object {
        const val ICON_PX = 144
        val NAVIGATORS = listOf("com.waze", "com.google.android.apps.maps", "app.organicmaps", "com.here.app.maps", "com.sygic.aura")
        val QUICK = listOf(
            "com.waze", "com.google.android.apps.maps", "com.google.android.apps.youtube.music",
            "com.spotify.music", "com.google.android.youtube",
        )
    }
}
