package carscreen.core

/** Turns separate finger events from the browser into the whole-gesture form Android expects. */
class TouchTracker {
    data class Finger(val id: Int, val x: Float, val y: Float)

    /** [index] is the finger that caused the event; [fingers] are all fingers down, including one just lifted. */
    data class Event(val action: Action, val index: Int, val fingers: List<Finger>)

    enum class Action { DOWN, POINTER_DOWN, MOVE, POINTER_UP, UP, CANCEL }

    private val fingers = ArrayList<Finger>()

    @Synchronized
    fun down(id: Int, x: Float, y: Float): Event? {
        if (fingers.size >= MAX_FINGERS || fingers.any { it.id == id }) return null
        fingers += Finger(id, x, y)
        return Event(if (fingers.size == 1) Action.DOWN else Action.POINTER_DOWN, fingers.size - 1, fingers.toList())
    }

    @Synchronized
    fun move(id: Int, x: Float, y: Float): Event? {
        val index = fingers.indexOfFirst { it.id == id }
        if (index < 0) return null
        fingers[index] = Finger(id, x, y)
        return Event(Action.MOVE, 0, fingers.toList())
    }

    @Synchronized
    fun up(id: Int): Event? {
        val index = fingers.indexOfFirst { it.id == id }
        if (index < 0) return null
        val all = fingers.toList()
        fingers.removeAt(index)
        return Event(if (all.size == 1) Action.UP else Action.POINTER_UP, index, all)
    }

    /** Ends the gesture, for a browser that went away with a finger down. */
    @Synchronized
    fun cancel(): Event? {
        if (fingers.isEmpty()) return null
        val all = fingers.toList()
        fingers.clear()
        return Event(Action.CANCEL, 0, all)
    }

    private companion object { const val MAX_FINGERS = 10 }
}
