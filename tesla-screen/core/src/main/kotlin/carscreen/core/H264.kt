package carscreen.core

/** Minimal Annex B helpers: enough to tell WebCodecs which profile the phone's encoder produces. */
object H264 {
    private const val SPS = 7

    /** Codec string such as `avc1.64002a`, read from the SPS, or null when there is none. */
    fun codecString(annexB: ByteArray): String? {
        var i = 0
        while (i + 3 < annexB.size) {
            if (annexB[i].toInt() == 0 && annexB[i + 1].toInt() == 0 && annexB[i + 2].toInt() == 1) {
                val nal = i + 3
                if ((annexB[nal].toInt() and 0x1f) == SPS && nal + 3 < annexB.size) {
                    return "avc1.%02x%02x%02x".format(annexB[nal + 1], annexB[nal + 2], annexB[nal + 3])
                }
                i = nal
            } else {
                i++
            }
        }
        return null
    }
}
