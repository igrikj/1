package carscreen.app;

import android.view.Surface;

/** Runs as the shell user, started by Shizuku. Only this app holds the binder. */
interface IPhoneShell {
    void destroy() = 16777114; // the code Shizuku calls to end the process

    /** Returns the display that touches and apps should go to. */
    int open(in Surface surface, int width, int height, int dpi, boolean mirrorPhone) = 1;
    void update(in @nullable Surface surface, int width, int height, int dpi) = 2;
    void close() = 3;
    void launch(int displayId, String component) = 4;
    String stackList() = 5;
    oneway void touch(int displayId, int action, in int[] ids, in float[] xs, in float[] ys) = 6;
    oneway void back(int displayId) = 7;
}
