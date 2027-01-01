package carscreen.core

import java.io.ByteArrayInputStream
import java.security.KeyFactory
import java.security.KeyStore
import java.security.PrivateKey
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

/** A certificate chain with its PKCS#8 key, as the server script writes them: one PEM text. */
class TlsBundle private constructor(private val key: PrivateKey, val chain: List<X509Certificate>) {
    val expiresAt: Long get() = chain.first().notAfter.time

    fun covers(host: String): Boolean = chain.first().subjectAlternativeNames.orEmpty().any { entry ->
        val name = entry[1].toString().lowercase()
        entry[0] == 2 && (name == host.lowercase() ||
            (name.startsWith("*.") && host.lowercase().substringAfter('.') == name.drop(2)))
    }

    fun sslContext(): SSLContext {
        val store = KeyStore.getInstance(KeyStore.getDefaultType())
        store.load(null)
        val password = CharArray(0)
        store.setKeyEntry("car", key, password, chain.toTypedArray())
        val managers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        managers.init(store, password)
        return SSLContext.getInstance("TLS").apply { init(managers.keyManagers, null, null) }
    }

    companion object {
        private val block = Regex("-----BEGIN ([A-Z ]+)-----([^-]+)-----END \\1-----")

        fun parse(pem: String): TlsBundle {
            val blocks = block.findAll(pem).map {
                it.groupValues[1] to Base64.getMimeDecoder().decode(it.groupValues[2].trim())
            }.toList()
            val factory = CertificateFactory.getInstance("X.509")
            val chain = blocks.filter { it.first == "CERTIFICATE" }
                .map { factory.generateCertificate(ByteArrayInputStream(it.second)) as X509Certificate }
            require(chain.isNotEmpty()) { "no certificate in the file" }
            val encoded = blocks.firstOrNull { it.first == "PRIVATE KEY" }?.second
            requireNotNull(encoded) { "no PKCS#8 private key in the file" }
            val algorithm = chain.first().publicKey.algorithm
            val key = KeyFactory.getInstance(algorithm).generatePrivate(PKCS8EncodedKeySpec(encoded))
            return TlsBundle(key, chain)
        }
    }
}
