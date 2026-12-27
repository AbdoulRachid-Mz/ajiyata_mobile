package expo.modules.ajiyawidgets

import android.content.Context
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.glance.GlanceId
import androidx.glance.LocalContext
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent

/** Savings goal closest to completion. */
class AjiyaGoalWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    WidgetSnapshotStore.load(context)
    provideContent {
      val snapshot by WidgetSnapshotStore.state.collectAsState()
      val current = LocalContext.current
      val scene = WidgetScene(current, snapshot)
      val labels = scene.labels
      val palette = scene.palette

      WidgetFrame(palette, widgetOpenIntent(current, "goals")) {
        val title = snapshot?.goalTitle
        if (title == null) {
          WidgetEmptyState(labels.savingsGoal, labels.noGoal, labels.manageGoals, palette)
        } else {
          val currency = snapshot?.accountCurrency
          WidgetProgress(
            scene = scene,
            title = title,
            current = snapshot?.goalCurrent,
            target = snapshot?.goalTarget,
            currency = currency,
            barColor = { palette.success },
            footer = { remaining ->
              "${labels.remaining}: ${formatWidgetMoney(remaining.coerceAtLeast(0.0), currency, scene.locale)}" to palette.muted
            },
          )
        }
      }
    }
  }
}

class AjiyaGoalWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaGoalWidget()
}
