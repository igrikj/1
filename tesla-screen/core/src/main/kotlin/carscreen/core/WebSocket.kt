package carscreen.core

import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.Socket
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.ArrayDeque
import java.util.Base64

internal object Ws {
    const val TEXT = 1
    const val BINARY = 2
    const val CLOSE = 8
    const val PING = 9
    const val PONG = 10
    private const val MAX_MESSAGE = 64 * 1024

    fun acceptKey(key: String): String = Base64.getEncoder().encodeToString(
        MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray())
    )

    class Message(val opcode: Int, val data: ByteArray)

    /** Reads one message, joining fragments. Control frames may come between fragments. */
    fun read(input: InputStream, onControl: (Message) -> Unit): Message {
        val data = DataInputStream(input)
        val joined = ByteArrayOutputStream()
        var opcode = 0
        while (true) {
            val first = data.readUnsignedByte()
            val second = data.readUnsignedByte()
            if (second and 0x80 == 0) throw IOException("client frame is not masked")
            val length = when (val short = second and 0x7f) {
                126 -> data.readUnsignedShort().toLong()
                127 -> data.readLong()
                else -> short.toLong()
            }
            if (length < 0 || joined.size() + length > MAX_MESSAGE) throw IOException("message is too long")
            val mask = ByteArray(4).also(data::readFully)
            val payload = ByteArray(length.toInt()).also(data::readFully)
            for (i in payload.indices) payload[i] = (payload[i].toInt() xor mask[i and 3].toInt()).toByte()
            val code = first and 0x0f
            if (code >= CLOSE) {
                onControl(Message(code, payload))
                continue
            }
            if (code != 0) opcode = code
            joined.write(payload)
            if (first and 0x80 != 0) return Message(opcode, joined.toByteArray())
        }
    }

    fun write(out: OutputStream, opcode: Int, data: ByteArray) {
        val header = ByteBuffer.allocate(10)
        header.put((0x80 or opcode).toByte())
        when {
            data.size < 126 -> header.put(data.size.toByte())
            data.size < 65536 -> header.put(126).putShort(data.size.toShort())
            else -> header.put(127).putLong(data.size.toLong())
        }
        out.write(header.array(), 0, header.position())
        out.write(data)
        out.flush()
    }
}

/** One connected browser. Sending never blocks the encoder: video that does not fit is dropped up to a key frame. */
class WsClient internal constructor(private val socket: Socket, private val out: OutputStream) {
    private class Item(val opcode: Int, val data: ByteArray, val video: Boolean, val counted: Boolean = video)

    private val queue = ArrayDeque<Item>()
    private var queuedVideo = 0
    private var waitingForKey = true
    private var closed = false

    fun sendText(text: String) = enqueue(Item(Ws.TEXT, text.toByteArray(), false))

    /** Returns false when frames were dropped and the encoder should produce a key frame. */
    fun sendVideo(frame: ByteArray, key: Boolean): Boolean = synchronized(queue) {
        if (closed) return true
        if (key) waitingForKey = false
        if (waitingForKey) return true
        if (queuedVideo >= MAX_QUEUED_FRAMES && !key) {
            dropVideo()
            waitingForKey = true
            return false
        }
        if (key) dropVideo() // nothing before a key frame is needed any more
        queue.add(Item(Ws.BINARY, frame, true))
        queuedVideo++
        queue.notifyAllCompat()
        true
    }

    /** Sends everything since the last key frame, so that a still screen appears without waiting for a change. */
    internal fun sendReplay(frames: List<ByteArray>) = synchronized(queue) {
        if (closed || frames.isEmpty()) return
        dropVideo()
        waitingForKey = false
        frames.forEach { queue.add(Item(Ws.BINARY, it, video = true, counted = false)) }
        queue.notifyAllCompat()
    }

    internal fun control(opcode: Int, data: ByteArray) = enqueue(Item(opcode, data, false))

    private fun enqueue(item: Item) = synchronized(queue) {
        if (!closed) {
            queue.add(item)
            queue.notifyAllCompat()
        }
    }

    private fun dropVideo() {
        queue.removeAll { it.video }
        queuedVideo = 0
    }

    internal fun writeLoop() {
        try {
            while (true) {
                val item = synchronized(queue) {
                    var waited = false
                    while (queue.isEmpty() && !closed && !waited) {
                        queue.waitCompat(PING_EVERY_MS)
                        waited = true
                    }
                    if (closed) return
                    queue.poll()?.also { if (it.counted) queuedVideo-- }
                }
                if (item == null) Ws.write(out, Ws.PING, ByteArray(0)) else Ws.write(out, item.opcode, item.data)
                if (item?.opcode == Ws.CLOSE) return
            }
        } catch (_: IOException) {
            // the reader notices the closed socket and reports it
        } finally {
            close()
        }
    }

    fun close() {
        synchronized(queue) {
            closed = true
            queue.clear()
            queue.notifyAllCompat()
        }
        runCatching { socket.close() }
    }

    private companion object {
        const val MAX_QUEUED_FRAMES = 20
        const val PING_EVERY_MS = 10_000L
    }
}

@Suppress("PLATFORM_CLASS_MAPPED_TO_KOTLIN")
private fun Any.notifyAllCompat() = (this as Object).notifyAll()

@Suppress("PLATFORM_CLASS_MAPPED_TO_KOTLIN")
private fun Any.waitCompat(ms: Long) = (this as Object).wait(ms)
