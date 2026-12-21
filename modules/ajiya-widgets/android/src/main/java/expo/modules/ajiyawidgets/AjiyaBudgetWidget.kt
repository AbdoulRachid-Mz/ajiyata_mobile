package expo.modules.ajiyawidgets

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.LinearProgressIndicator
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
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
import kotlin.math.max
import kotlin.math.min

/**
 * Widget B — Main budget.
 * Shows the most-consumed active budget (or an actionable empty state).
 * Progress and amounts are only rendered when the user opted in.
 */
class AjiyaBudgetWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val snapshot = WidgetSnapshotStore.read(context)
    val palette = widgetPalette(context)
    val locale = snapshot?.locale ?: Locale.getDefault().language
    val labels = WidgetStrings.labelsFor(locale)
    val budgetsIntent = widgetOpenIntent(context, "budgets")

    provideContent {
      AjiyaBudgetContent(
        snapshot = snapshot,
        palette = palette,
        labels = labels,
        locale = locale,
        budgetsIntent = budgetsIntent,
      )
    }
  }
}

class AjiyaBudgetWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaBudgetWidget()
}

@Composable
internal fun AjiyaBudgetContent(
  snapshot: WidgetSnapshot?,
  palette: WidgetPalette,
  labels: WidgetLabels,
  locale: String,
  budgetsIntent: Intent,
) {
  val rootModifier = GlanceModifier
    .fillMaxSize()
    .appWidgetBackground()
    .background(ColorProvider(palette.background))
    .cornerRadius(20.dp)
    .clickable(actionStartActivity(budgetsIntent))
    .padding(horizontal = 14.dp, vertical = 12.dp)

  Column(modifier = rootModifier) {
    val budgetTitle = snapshot?.budgetTitle
    if (snapshot == null || budgetTitle == null) {
      Spacer(GlanceModifier.height(4.dp))
      Row(verticalAlignment = Alignment.CenterVertically) {
        BudgetDot(palette)
        Spacer(GlanceModifier.width(6.dp))
        Text(
          text = labels.mainBudget,
          style = TextStyle(
            color = ColorProvider(palette.text),
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
          ),
          maxLines = 1,
        )
      }
      Spacer(GlanceModifier.height(8.dp))
      Text(
        text = labels.noBudget,
        style = TextStyle(color = ColorProvider(palette.muted), fontSize = 12.sp),
        maxLines = 2,
      )
      Spacer(GlanceModifier.height(4.dp))
      Text(
        text = labels.manageBudgets,
        style = TextStyle(color = ColorProvider(palette.primary), fontSize = 11.sp, fontWeight = FontWeight.Medium),
        maxLines = 1,
      )
      return@Column
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
      BudgetDot(palette)
      Spacer(GlanceModifier.width(6.dp))
      Text(
        text = budgetTitle,
        style = TextStyle(
          color = ColorProvider(palette.text),
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
        ),
        maxLines = 1,
      )
    }

    val visible = snapshot.amountsVisible
    val spent = if (visible) snapshot.budgetSpent else null
    val limit = if (visible) snapshot.budgetLimit else null
    val currency = snapshot.budgetCurrency ?: snapshot.accountCurrency
    val hasNumbers = visible && spent != null && limit != null
    val ratio = if (hasNumbers && limit!! > 0.0) spent!! / limit else null

    Spacer(GlanceModifier.height(6.dp))
    val amountText = if (hasNumbers) {
      "${formatWidgetMoney(spent, currency, locale)} / ${formatWidgetMoney(limit, currency, locale)}"
    } else {
      MASKED_AMOUNT
    }
    val amountDescription = if (hasNumbers) {
      "${labels.mainBudget}: $amountText"
    } else {
      labels.amountsHidden
    }
    Text(
      text = amountText,
      modifier = GlanceModifier.semantics { contentDescription = amountDescription },
      style = TextStyle(
        color = ColorProvider(palette.text),
        fontSize = 17.sp,
        fontWeight = FontWeight.Bold,
      ),
      maxLines = 1,
    )

    Spacer(GlanceModifier.height(6.dp))
    if (ratio != null) {
      val clamped = min(1.0, max(0.0, ratio)).toFloat()
      LinearProgressIndicator(
        progress = clamped,
        modifier = GlanceModifier.fillMaxWidth().height(6.dp),
        color = ColorProvider(progressColor(palette, ratio)),
        backgroundColor = ColorProvider(palette.border),
      )
      Spacer(GlanceModifier.height(4.dp))
      val remaining = limit!! - spent!!
      val summaryColor = if (remaining < 0) palette.danger else palette.muted
      val summaryText = if (remaining >= 0) {
        "${labels.remaining}: ${formatWidgetMoney(remaining, currency, locale)}"
      } else {
        "${labels.overBudget}: ${formatWidgetMoney(-remaining, currency, locale)}"
      }
      Text(
        text = summaryText,
        style = TextStyle(color = ColorProvider(summaryColor), fontSize = 11.sp),
        maxLines = 1,
      )
    } else {
      Text(
        text = labels.amountsHidden,
        style = TextStyle(color = ColorProvider(palette.muted), fontSize = 11.sp),
        maxLines = 1,
      )
    }
  }
}

@Composable
private fun BudgetDot(palette: WidgetPalette) {
  Box(
    modifier = GlanceModifier
      .size(8.dp)
      .background(ColorProvider(palette.primary))
      .cornerRadius(4.dp)
  ) {}
}
