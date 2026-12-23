package com.virtualma2.console

import android.app.Application
import android.webkit.WebView

class Vma2App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
    }
}
