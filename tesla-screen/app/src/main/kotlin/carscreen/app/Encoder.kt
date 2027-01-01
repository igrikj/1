package carscreen.app

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Surface
import carscreen.core.H264

/** Hardware H.264 encoder fed through [surface]. */
class Encoder(
    val width: Int,
    val height: Int,
    fps: Int,
    private val onFrame: (data: ByteArray, key: Boolean, ptsUs: Long) -> Unit,
    private val onFailure: () -> Unit,
) {
    private val thread = HandlerThread("car-encoder").apply { start() }
    private val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    private var header = ByteArray(0)

    @Volatile
    private var released = false
    val surface: Surface

    init {
        val callback = object : MediaCodec.Callback() {
            override fun onInputBufferAvailable(codec: MediaCodec, index: Int) = Unit
            override fun onOutputFormatChanged(codec: MediaCodec, format: MediaFormat) = Unit

            override fun onOutputBufferAvailable(codec: MediaCodec, index: Int, info: MediaCodec.BufferInfo) {
                if (released) return
                val data = ByteArray(info.size)
                codec.getOutputBuffer(index)?.apply { position(info.offset); get(data) }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) {
                    header = data
                } else if (data.isNotEmpty()) {
                    val key = info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME != 0
                    // The page needs SPS and PPS in every key frame. They are added here because some encoders
                    // refuse to start with KEY_PREPEND_HEADER_TO_SYNC_FRAMES.
                    val complete = if (key && H264.codecString(data) == null) header + data else data
                    onFrame(complete, key, info.presentationTimeUs)
                }
            }

            override fun onError(codec: MediaCodec, e: MediaCodec.CodecException) {
                Log.e("CarEncoder", "encoder failed", e)
                if (!released) onFailure()
            }
        }

        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, if (fps > 30) 12_000_000 else 8_000_000)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, fps.toFloat())
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 5)
            setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000)
            setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
            setInteger(MediaFormat.KEY_LATENCY, 1)
            setInteger(MediaFormat.KEY_PRIORITY, 0)
        }
        try {
            codec.setCallback(callback, Handler(thread.looper))
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            surface = codec.createInputSurface()
            codec.start()
        } catch (e: Exception) {
            release()
            throw e
        }
    }

    fun requestKeyFrame() {
        if (released) return
        runCatching {
            codec.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) })
        }
    }

    fun release() {
        released = true
        runCatching { codec.release() }
        thread.quitSafely()
    }
}
