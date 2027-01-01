package carscreen.core

/** Reads the output of `cmd activity stack list`. */
object StackList {
    private val root = Regex("""^\s*(?:Root\s?Task|Stack) id=\d+.*\bdisplayId=(\d+)""", RegexOption.IGNORE_CASE)
    private val task = Regex("""^\s*taskId=\d+: (\S+).*\bvisible=true""")
    private val top = Regex("""topActivity=ComponentInfo\{([^/}]+)/""")

    /** Packages with a visible task on [displayId]; null when the output was not understood. */
    fun visiblePackages(output: String, displayId: Int): Set<String>? {
        var current: Int? = null
        var understood = false
        val found = linkedSetOf<String>()
        for (line in output.lineSequence()) {
            val header = root.find(line)
            if (header != null) {
                understood = true
                current = header.groupValues[1].toInt()
                continue
            }
            if (current != displayId) continue
            val match = task.find(line) ?: continue
            found += top.find(line)?.groupValues?.get(1) ?: match.groupValues[1].substringBefore('/')
        }
        return if (understood) found else null
    }
}
