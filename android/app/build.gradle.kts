plugins {
    id("com.android.application")
}

android {
    namespace = "me.shalinchaudhary.smartplayer"
    compileSdk = 37

    defaultConfig {
        // Never change this: for Android it would be another app, without the data of this one
        applicationId = "me.shalinchaudhary.smartplayer"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            buildConfigField("boolean", "IS_OPEN", "false")
        }
        debug {
            // Lives next to the real app, so that a test never touches its data
            applicationIdSuffix = ".test"
            buildConfigField("boolean", "IS_OPEN", "true")
        }
        // For `npm run test:android`: made like the real app, but the tests can look into its page
        create("check") {
            initWith(getByName("release"))
            applicationIdSuffix = ".test"
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("boolean", "IS_OPEN", "true")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        buildConfig = true
    }
    // The web app, made by `npm run build:android`
    sourceSets["main"].assets.directories.add("../../dist-android")
    androidResources {
        // Files of the web app may begin with an underscore
        ignoreAssetsPattern = "!.git:!.DS_Store:!*.map"
    }
    lint {
        warningsAsErrors = false
        abortOnError = true
    }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.webkit:webkit:1.17.1")
}
