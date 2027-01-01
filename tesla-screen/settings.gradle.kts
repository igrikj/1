pluginManagement {
    repositories { google { content { includeGroupByRegex("com\\.android.*|com\\.google.*|androidx.*") } }; mavenCentral(); gradlePluginPortal() }
    plugins {
        id("com.android.application") version "8.10.1"
        id("org.jetbrains.kotlin.android") version "2.1.21"
        id("org.jetbrains.kotlin.jvm") version "2.1.21"
    }
}
dependencyResolutionManagement {
    repositories { google { content { includeGroupByRegex("com\\.android.*|com\\.google.*|androidx.*") } }; mavenCentral() }
}
rootProject.name = "tesla-screen"
include(":core")
// The Android module needs an SDK; the core (server, page, rules) builds and tests without one.
if (System.getenv("ANDROID_HOME") != null || file("local.properties").exists()) include(":app")
