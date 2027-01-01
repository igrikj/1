import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "carscreen.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "carscreen.app"
        minSdk = 33
        targetSdk = 34
        versionCode = 1
        versionName = "0.1"
    }
    buildTypes {
        // Not debuggable, so that the certificate key cannot be read over adb. Signed with the local
        // debug key: an update has to be built on the same machine, or the app reinstalled.
        release { signingConfig = signingConfigs.getByName("debug") }
    }
    buildFeatures { aidl = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation(project(":core"))
    implementation("dev.rikka.shizuku:api:13.1.5")
    implementation("dev.rikka.shizuku:provider:13.1.5")
}
