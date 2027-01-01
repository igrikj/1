package carscreen.core

/** The single line that server/setup.sh prints: `carscreen|host|certificate url|token`. */
data class SetupLine(val host: String, val bundleUrl: String, val token: String) {
    companion object {
        private val hostName = Regex("[a-z0-9]([a-z0-9.-]*[a-z0-9])?\\.[a-z]{2,}")
        private val secret = Regex("[A-Za-z0-9_-]{32,}")

        fun parse(text: String): SetupLine? {
            val parts = text.trim().split('|')
            if (parts.size != 4 || parts[0] != "carscreen") return null
            val (_, host, url, token) = parts
            if (!hostName.matches(host) || !url.startsWith("https://") || !secret.matches(token)) return null
            return SetupLine(host, url, token)
        }
    }
}
