package expo.modules.ajiyawidgets

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.util.Locale

/** Everything a widget needs to draw itself: data, colors and localized labels. */
internal class WidgetScene(context: Context, val snapshot: WidgetSnapshot?) {
  val palette = widgetPalette(context)
  val locale: String = snapshot?.locale ?: Locale.getDefault().language
  val labels = WidgetStrings.labelsFor(locale)
}

/** Shared card, so every Ajiya Ta widget keeps the same shape and spacing. */
@Composable
internal fun WidgetFrame(
  palette: WidgetPalette,
  openIntent: Intent,
  content: @Composable ColumnScope.() -> Unit,
) {
  Column(
    modifier = GlanceModifier
      .fillMaxSize()
      .appWidgetBackground()
      .background(ColorProvider(palette.background))
      .cornerRadius(20.dp)
      .clickable(actionStartActivity(openIntent))
      .padding(horizontal = 14.dp, vertical = 12.dp),
    verticalAlignment = Alignment.CenterVertically,
    content = content,
  )
}

@Composable
internal fun WidgetHeader(
  title: String,
  palette: WidgetPalette,
  modifier: GlanceModifier = GlanceModifier,
) {
  Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
    Box(
      modifier = GlanceModifier
        .size(8.dp)
        .background(ColorProvider(palette.primary))
        .cornerRadius(4.dp)
    ) {}
    Spacer(GlanceModifier.width(6.dp))
    WidgetText(title, palette.text, 13, FontWeight.Bold)
  }
}

@Composable
internal fun WidgetText(
  text: String,
  color: Color,
  size: Int,
  weight: FontWeight = FontWeight.Normal,
  description: String? = null,
  maxLines: Int = 1,
) {
  Text(
    text = text,
    modifier = if (description == null) {
      GlanceModifier
    } else {
      GlanceModifier.semantics { contentDescription = description }
    },
    style = TextStyle(color = ColorProvider(color), fontSize = size.sp, fontWeight = weight),
    maxLines = maxLines,
  )
}

@Composable
internal fun WidgetEmptyState(
  title: String,
  message: String,
  action: String?,
  palette: WidgetPalette,
) {
  WidgetHeader(title, palette)
  Spacer(GlanceModifier.height(8.dp))
  WidgetText(message, palette.muted, 12, maxLines = 2)
  if (action != null) {
    Spacer(GlanceModifier.height(4.dp))
    WidgetText(action, palette.primary, 11, FontWeight.Medium)
  }
}

/** "current / target" with a progress bar, masked while amounts are hidden. */
@Composable
internal fun WidgetProgress(
  scene: WidgetScene,
  title: String,
  current: Double?,
  target: Double?,
  currency: String?,
  barColor: (Double) -> Color,
  footer: (Double) -> Pair<String, Color>,
) {
  val palette = scene.palette
  WidgetHeader(title, palette)
  Spacer(GlanceModifier.height(6.dp))
  if (scene.snapshot?.amountsVisible != true || current == null || target == null) {
    WidgetText(MASKED_AMOUNT, palette.text, 17, FontWeight.Bold, scene.labels.amountsHidden)
    Spacer(GlanceModifier.height(6.dp))
    WidgetText(scene.labels.amountsHidden, palette.muted, 11)
    return
  }

  val amounts = formatWidgetMoney(current, currency, scene.locale) + " / " +
    formatWidgetMoney(target, currency, scene.locale)
  WidgetText(amounts, palette.text, 17, FontWeight.Bold, "$title: $amounts")
  if (target <= 0.0) return

  val ratio = current / target
  Spacer(GlanceModifier.height(6.dp))
  LinearProgressIndicator(
    progress = ratio.coerceIn(0.0, 1.0).toFloat(),
    modifier = GlanceModifier.fillMaxWidth().height(6.dp),
    color = ColorProvider(barColor(ratio)),
    backgroundColor = ColorProvider(palette.border),
  )
  Spacer(GlanceModifier.height(4.dp))
  val (text, color) = footer(target - current)
  WidgetText(text, color, 11)
}
