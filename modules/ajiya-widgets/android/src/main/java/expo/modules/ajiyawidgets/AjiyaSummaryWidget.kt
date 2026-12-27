package expo.modules.ajiyawidgets

import android.content.Context
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.glance.GlanceId
import androidx.glance.LocalContext
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.compose.ui.unit.dp
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.text.FontWeight

/** Balance of the selected account and total wealth, masked unless opted in. */
class AjiyaSummaryWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    WidgetSnapshotStore.load(context)
    provideContent {
      val snapshot by WidgetSnapshotStore.state.collectAsState()
      val current = LocalContext.current
      val scene = WidgetScene(current, snapshot)
      val labels = scene.labels
      val palette = scene.palette

      WidgetFrame(palette, widgetOpenIntent(current, "")) {
        val data = snapshot
        val accountName = data?.accountName
        if (data == null || accountName == null) {
          WidgetEmptyState("Ajiya Ta", labels.noData, null, palette)
        } else {
          WidgetHeader(
            accountName,
            palette,
            GlanceModifier
              .fillMaxWidth()
              .clickable(actionStartActivity(widgetOpenIntent(current, "accounts"))),
          )
          Spacer(GlanceModifier.height(4.dp))
          WidgetText(labels.availableBalance, palette.muted, 11)
          val balance = formatWidgetMoney(data.accountBalance, data.accountCurrency, scene.locale)
          val visible = data.accountBalance != null
          WidgetText(
            balance,
            palette.text,
            22,
            FontWeight.Bold,
            if (visible) "${labels.availableBalance}: $balance" else labels.amountsHidden,
          )
          Spacer(GlanceModifier.height(2.dp))
          if (!data.amountsVisible) {
            WidgetText(labels.amountsHidden, palette.muted, 11)
          } else if (data.totalWealth != null) {
            val total = formatWidgetMoney(data.totalWealth, data.accountCurrency, scene.locale)
            WidgetText("${labels.totalWealth}: $total", palette.muted, 11)
          }
        }
      }
    }
  }
}

class AjiyaSummaryWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaSummaryWidget()
}
