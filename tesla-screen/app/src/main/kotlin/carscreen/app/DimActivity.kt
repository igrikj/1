package carscreen.app

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.view.WindowManager

/** Black screen at minimum brightness: some phones stop taking touches for other displays once their own is off. */
class DimActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.attributes = window.attributes.apply { screenBrightness = 0.01f }
        setContentView(View(this).apply {
            contentDescription = "Экран затемнён. Нажмите, чтобы вернуться"
            setOnClickListener { finish() }
        })
    }
}
