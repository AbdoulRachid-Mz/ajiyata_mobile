package expo.modules.ajiyawidgets

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import androidx.compose.ui.graphics.Color

internal data class WidgetPalette(
  val background: Color,
  val text: Color,
  val muted: Color,
  val primary: Color,
  val border: Color,
  val success: Color,
  val warning: Color,
  val danger: Color,
)

/** Mirrors the light/dark tokens of `src/constants/theme.ts`. */
internal fun widgetPalette(context: Context): WidgetPalette {
  val dark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
    Configuration.UI_MODE_NIGHT_YES
  return if (dark) {
    WidgetPalette(
      background = Color(0xFF0F172A),
      text = Color(0xFFF8FAFC),
      muted = Color(0xFF94A3B8),
      primary = Color(0xFF22C55E),
      border = Color(0xFF334155),
      success = Color(0xFF4ADE80),
      warning = Color(0xFFFBBF24),
      danger = Color(0xFFF87171),
    )
  } else {
    WidgetPalette(
      background = Color(0xFFFFFFFF),
      text = Color(0xFF0F172A),
      muted = Color(0xFF64748B),
      primary = Color(0xFF15803D),
      border = Color(0xFFD5DEE8),
      success = Color(0xFF16A34A),
      warning = Color(0xFFF59E0B),
      danger = Color(0xFFDC2626),
    )
  }
}

/** Deep link into the existing Expo Router scheme (`ajiyata://`). */
internal fun widgetOpenIntent(context: Context, path: String): Intent {
  val uri = if (path.isBlank()) {
    Uri.parse("ajiyata:///")
  } else {
    Uri.parse("ajiyata:///${path.trimStart('/')}")
  }
  return Intent(Intent.ACTION_VIEW, uri).apply {
    setPackage(context.packageName)
    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
  }
}

internal fun progressColor(palette: WidgetPalette, ratio: Double): Color {
  return when {
    ratio > 1.0 -> palette.danger
    ratio >= 0.8 -> palette.warning
    else -> palette.success
  }
}
