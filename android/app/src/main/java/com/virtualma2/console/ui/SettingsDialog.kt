package com.virtualma2.console.ui

import android.content.Context
import android.view.LayoutInflater
import androidx.appcompat.app.AlertDialog
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.virtualma2.console.BuildConfig
import com.virtualma2.console.R
import com.virtualma2.console.data.AppPrefs
import com.virtualma2.console.data.OrientationMode
import com.virtualma2.console.databinding.DialogSettingsBinding

object SettingsDialog {
    fun show(
        context: Context,
        prefs: AppPrefs,
        onApplied: () -> Unit,
    ): AlertDialog {
        val binding = DialogSettingsBinding.inflate(LayoutInflater.from(context))

        when (prefs.orientationMode) {
            OrientationMode.AUTO -> binding.radioOrientationAuto.isChecked = true
            OrientationMode.LANDSCAPE -> binding.radioOrientationLandscape.isChecked = true
            OrientationMode.PORTRAIT -> binding.radioOrientationPortrait.isChecked = true
        }
        binding.switchKeepAwake.isChecked = prefs.keepScreenAwake
        binding.switchAutoConnect.isChecked = prefs.autoConnect
        binding.switchMenuButton.isChecked = prefs.showMenuButton
        binding.textAppVersion.text = context.getString(R.string.app_version_format, BuildConfig.VERSION_NAME)

        return MaterialAlertDialogBuilder(context, R.style.ThemeOverlay_VirtualMA2_Dialog)
            .setTitle(R.string.settings_title)
            .setView(binding.root)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.action_save) { _, _ ->
                prefs.orientationMode = when (binding.radioGroupOrientation.checkedRadioButtonId) {
                    R.id.radioOrientationLandscape -> OrientationMode.LANDSCAPE
                    R.id.radioOrientationPortrait -> OrientationMode.PORTRAIT
                    else -> OrientationMode.AUTO
                }
                prefs.keepScreenAwake = binding.switchKeepAwake.isChecked
                prefs.autoConnect = binding.switchAutoConnect.isChecked
                prefs.showMenuButton = binding.switchMenuButton.isChecked
                onApplied()
            }
            .show()
    }
}
