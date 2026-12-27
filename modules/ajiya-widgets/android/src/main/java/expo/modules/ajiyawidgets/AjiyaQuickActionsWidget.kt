package expo.modules.ajiyawidgets

import android.content.Context
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.glance.GlanceId
import androidx.glance.LocalContext
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import android.content.Intent
import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.unit.ColorProvider

/** Shortcuts to record an operation. Shows no financial data. */
class AjiyaQuickActionsWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    WidgetSnapshotStore.load(context)
    provideContent {
      val snapshot by WidgetSnapshotStore.state.collectAsState()
      val current = LocalContext.current
      val scene = WidgetScene(current, snapshot)
      val labels = scene.labels
      val palette = scene.palette
      val open = { path: String -> widgetOpenIntent(current, path) }

      Row(
        modifier = GlanceModifier
          .fillMaxSize()
          .appWidgetBackground()
          .background(ColorProvider(palette.background))
          .cornerRadius(20.dp)
          .padding(horizontal = 6.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        val slot = GlanceModifier.defaultWeight().fillMaxHeight()
        QuickAction(slot, R.drawable.ajiya_widget_expense, labels.expense, palette.danger, palette, open("transaction-create?type=expense"))
        QuickAction(slot, R.drawable.ajiya_widget_income, labels.income, palette.success, palette, open("transaction-create?type=income"))
        QuickAction(slot, R.drawable.ajiya_widget_transfer, labels.transfer, palette.primary, palette, open("transfer-create"))
        QuickAction(slot, R.drawable.ajiya_widget_scan, labels.scan, palette.primary, palette, open("receipt-scanner"))
      }
    }
  }
}

@Composable
private fun QuickAction(
  modifier: GlanceModifier,
  @DrawableRes icon: Int,
  label: String,
  color: Color,
  palette: WidgetPalette,
  intent: Intent,
) {
  Column(
    modifier = modifier
      .clickable(actionStartActivity(intent))
      .semantics { contentDescription = label },
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(
      modifier = GlanceModifier
        .size(40.dp)
        .background(ColorProvider(color.copy(alpha = 0.14f)))
        .cornerRadius(20.dp),
      contentAlignment = Alignment.Center,
    ) {
      Image(
        provider = ImageProvider(icon),
        contentDescription = null,
        modifier = GlanceModifier.size(22.dp),
        colorFilter = ColorFilter.tint(ColorProvider(color)),
      )
    }
    Spacer(GlanceModifier.height(4.dp))
    WidgetText(label, palette.text, 11, FontWeight.Medium)
  }
}

class AjiyaQuickActionsWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaQuickActionsWidget()
}
