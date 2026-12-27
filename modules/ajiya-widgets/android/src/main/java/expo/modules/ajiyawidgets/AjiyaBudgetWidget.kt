package expo.modules.ajiyawidgets

import android.content.Context
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.glance.GlanceId
import androidx.glance.LocalContext
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent

/** Most-consumed active budget, or an invitation to create one. */
class AjiyaBudgetWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    WidgetSnapshotStore.load(context)
    provideContent {
      val snapshot by WidgetSnapshotStore.state.collectAsState()
      val current = LocalContext.current
      val scene = WidgetScene(current, snapshot)
      val labels = scene.labels
      val palette = scene.palette

      WidgetFrame(palette, widgetOpenIntent(current, "budgets")) {
        val title = snapshot?.budgetTitle
        if (title == null) {
          WidgetEmptyState(labels.mainBudget, labels.noBudget, labels.manageBudgets, palette)
        } else {
          val currency = snapshot?.budgetCurrency ?: snapshot?.accountCurrency
          WidgetProgress(
            scene = scene,
            title = title,
            current = snapshot?.budgetSpent,
            target = snapshot?.budgetLimit,
            currency = currency,
            barColor = { progressColor(palette, it) },
            footer = { remaining ->
              if (remaining >= 0) {
                "${labels.remaining}: ${formatWidgetMoney(remaining, currency, scene.locale)}" to palette.muted
              } else {
                "${labels.overBudget}: ${formatWidgetMoney(-remaining, currency, scene.locale)}" to palette.danger
              }
            },
          )
        }
      }
    }
  }
}

class AjiyaBudgetWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaBudgetWidget()
}
