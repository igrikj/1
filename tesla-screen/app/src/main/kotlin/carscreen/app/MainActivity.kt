package carscreen.app

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.net.VpnService
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.util.TypedValue
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import carscreen.core.SetupLine
import rikka.shizuku.Shizuku

class MainActivity : Activity() {
    private lateinit var settings: Settings
    private lateinit var status: TextView
    private lateinit var address: TextView
    private lateinit var code: TextView
    private lateinit var codeHint: TextView
    private lateinit var start: Button
    private lateinit var steps: LinearLayout
    private val clock = Handler(Looper.getMainLooper())
    private var shownSteps = ""

    private class Step(val title: String, val button: String, val action: () -> Unit)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        settings = Settings(this)
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(32), dp(24), dp(32))
        }
        fun text(size: Float, bold: Boolean = false) = TextView(this).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            if (bold) typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(6), 0, dp(6))
            column.addView(this)
        }
        fun button(title: String, action: () -> Unit) = Button(this).apply {
            text = title
            isAllCaps = false
            setOnClickListener { action() }
            column.addView(this)
        }

        text(26f, bold = true).text = getString(R.string.app_name)
        status = text(16f)
        address = text(20f, bold = true).apply { setTextIsSelectable(true) }
        codeHint = text(14f).apply { text = "Код для нового браузера" }
        code = text(40f, bold = true).apply { typeface = Typeface.MONOSPACE; letterSpacing = 0.15f }
        steps = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }.also(column::addView)
        start = button("Старт") { if (CarService.running) CarService.stop(this) else CarService.start(this) }
        button("Раздача Wi-Fi") { open(Intent().setClassName("com.android.settings", "com.android.settings.TetherSettings")) }
        button("Затемнить экран телефона") { startActivity(Intent(this, DimActivity::class.java)) }
        button("Строка настройки с сервера") { askSetup() }
        button("Забыть все браузеры") { forget() }
        switch(column, "60 кадров в секунду", settings.smooth) { settings.smooth = it }
        switch(column, "Запасной способ адреса (если страница не открывается)", settings.singleTunnel) { settings.singleTunnel = it }
        setContentView(ScrollView(this).apply { addView(column) })
        draw()
    }

    override fun onResume() {
        super.onResume()
        clock.post(refresh)
    }

    override fun onPause() {
        clock.removeCallbacks(refresh)
        super.onPause()
    }

    private val refresh = object : Runnable {
        override fun run() {
            draw()
            clock.postDelayed(this, 1000)
        }
    }

    private fun draw() {
        val session = CarService.session
        status.text = CarService.status
        address.text = session?.address ?: ""
        address.visibility = if (session != null) View.VISIBLE else View.GONE
        code.text = session?.pairing?.pin ?: ""
        code.visibility = address.visibility
        codeHint.visibility = address.visibility
        val missing = missingSteps()
        start.text = if (CarService.running) "Стоп" else "Старт"
        start.isEnabled = CarService.running || missing.isEmpty()
        val key = missing.joinToString { it.title }
        if (key == shownSteps) return
        shownSteps = key
        steps.removeAllViews()
        missing.forEach { step ->
            steps.addView(TextView(this).apply { text = step.title; textSize = 16f; setPadding(0, dp(12), 0, 0) })
            steps.addView(Button(this).apply { text = step.button; isAllCaps = false; setOnClickListener { step.action() } })
        }
    }

    private fun missingSteps(): List<Step> = buildList {
        when (ShellClient.status(this@MainActivity)) {
            ShellClient.Status.NOT_INSTALLED -> add(Step("Установите Shizuku: через него создаётся отдельный экран", "Открыть сайт Shizuku") {
                open(Intent(Intent.ACTION_VIEW, Uri.parse("https://shizuku.rikka.app/download/")))
            })
            ShellClient.Status.NOT_RUNNING -> add(Step("Запустите Shizuku (через беспроводную отладку)", "Открыть Shizuku") {
                packageManager.getLaunchIntentForPackage("moe.shizuku.privileged.api")?.let(::open)
            })
            ShellClient.Status.NO_PERMISSION -> add(Step("Разрешите доступ к Shizuku", "Разрешить") { Shizuku.requestPermission(1) })
            ShellClient.Status.READY -> Unit
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            add(Step("Разрешите точную геолокацию: по скорости приложение понимает, что машина стоит", "Разрешить") {
                requestPermissions(
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION,
                        Manifest.permission.POST_NOTIFICATIONS,
                    ), 2,
                )
            })
        }
        val consent = VpnService.prepare(this@MainActivity)
        if (consent != null) {
            add(Step("Разрешите подключение VPN: оно только даёт телефону адрес, который открывает машина", "Разрешить") {
                @Suppress("DEPRECATION") startActivityForResult(consent, 3)
            })
        }
        if (settings.setup == null) add(Step("Вставьте строку настройки с вашего сервера", "Вставить") { askSetup() })
    }

    private fun askSetup() {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            hint = "carscreen|…"
        }
        AlertDialog.Builder(this).setTitle("Строка настройки").setView(input)
            .setPositiveButton("Сохранить") { _, _ ->
                val setup = SetupLine.parse(input.text.toString())
                if (setup != null) settings.setup = setup
                toast(if (setup != null) "Сохранено. Действует со следующего старта" else "Это не строка настройки")
            }
            .setNegativeButton("Отмена", null).show()
    }

    private fun forget() {
        CarService.session?.pairing?.forgetAll() ?: settings.save(emptySet())
        toast("Браузерам снова понадобится код")
    }

    private fun switch(column: LinearLayout, title: String, value: Boolean, change: (Boolean) -> Unit) {
        column.addView(Switch(this).apply {
            text = title
            isChecked = value
            setPadding(0, dp(12), 0, dp(12))
            setOnCheckedChangeListener { _, on -> change(on) }
        })
    }

    private fun open(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            toast("На этом телефоне откройте этот раздел вручную")
        } catch (_: SecurityException) {
            toast("На этом телефоне откройте этот раздел вручную")
        }
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
