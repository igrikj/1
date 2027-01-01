package carscreen.app

import android.content.ComponentName
import android.content.Context
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import rikka.shizuku.Shizuku

/** Starts [PhoneShell] through Shizuku and follows its life. Callbacks come on the main thread. */
class ShellClient(
    private val context: Context,
    private val onReady: (IPhoneShell) -> Unit,
    private val onLost: () -> Unit,
) {
    private val arguments = Shizuku.UserServiceArgs(ComponentName(context, PhoneShell::class.java))
        .daemon(false).processNameSuffix("shell").version(BuildVersion.code(context))

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, binder: IBinder?) {
            if (binder != null && binder.pingBinder()) onReady(IPhoneShell.Stub.asInterface(binder)) else onLost()
        }

        override fun onServiceDisconnected(name: ComponentName) = onLost()
    }

    fun bind() = Shizuku.bindUserService(arguments, connection)

    fun unbind() {
        runCatching { Shizuku.unbindUserService(arguments, connection, true) }
    }

    enum class Status { NOT_INSTALLED, NOT_RUNNING, NO_PERMISSION, READY }

    companion object {
        fun status(context: Context): Status = when {
            Shizuku.pingBinder() ->
                if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) Status.READY else Status.NO_PERMISSION
            runCatching { context.packageManager.getPackageInfo("moe.shizuku.privileged.api", 0) }.isSuccess -> Status.NOT_RUNNING
            else -> Status.NOT_INSTALLED
        }
    }
}

private object BuildVersion {
    /** Shizuku restarts the process when this number changes, so an update never talks to old code. */
    fun code(context: Context): Int = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime.div(1000).toInt()
}
