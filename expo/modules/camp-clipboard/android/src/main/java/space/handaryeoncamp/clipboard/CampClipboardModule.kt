package space.handaryeoncamp.clipboard

import android.content.ClipData
import android.content.ClipboardManager
import android.os.PersistableBundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CampClipboardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CampClipboard")
    AsyncFunction("copyTable") { text: String, html: String ->
      val context = requireNotNull(appContext.reactContext)
      val clip = ClipData.newHtmlText("홈페이지 신청", text, html)
      clip.description.extras = PersistableBundle().apply {
        putBoolean("android.content.extra.IS_SENSITIVE", true)
      }
      context.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
    }
  }
}
