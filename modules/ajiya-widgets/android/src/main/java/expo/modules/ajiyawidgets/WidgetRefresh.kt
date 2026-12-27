package expo.modules.ajiyawidgets

import android.content.Context
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Asks Glance to re-render every placed widget after a snapshot write. */
internal object WidgetRefresh {
  fun refreshAsync(context: Context) {
    val appContext = context.applicationContext
    CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
      for (widget in listOf(
        AjiyaSummaryWidget(),
        AjiyaBudgetWidget(),
        AjiyaGoalWidget(),
        AjiyaQuickActionsWidget(),
      )) {
        try {
          widget.updateAll(appContext)
        } catch (_: Exception) {
          // Best effort: a failed widget refresh must never affect the app.
        }
      }
    }
  }
}
