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

/**
 * Widget A — Financial summary.
 * Shows the selected/primary account balance and total wealth. All amounts are
 * masked unless the user explicitly opted in from Settings → Privacy.
 */
class AjiyaSummaryWidget : GlanceAppWidget() {
  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val snapshot = WidgetSnapshotStore.read(context)
    val palette = widgetPalette(context)
    val locale = snapshot?.locale ?: Locale.getDefault().language
    val labels = WidgetStrings.labelsFor(locale)
    val dashboardIntent = widgetOpenIntent(context, "")
    val accountsIntent = widgetOpenIntent(context, "accounts")

    provideContent {
      AjiyaSummaryContent(
        snapshot = snapshot,
        palette = palette,
        labels = labels,
        locale = locale,
        dashboardIntent = dashboardIntent,
        accountsIntent = accountsIntent,
      )
    }
  }
}

class AjiyaSummaryWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AjiyaSummaryWidget()
}

@Composable
internal fun AjiyaSummaryContent(
  snapshot: WidgetSnapshot?,
  palette: WidgetPalette,
  labels: WidgetLabels,
  locale: String,
  dashboardIntent: Intent,
  accountsIntent: Intent,
) {
  val rootModifier = GlanceModifier
    .fillMaxSize()
    .appWidgetBackground()
    .background(ColorProvider(palette.background))
    .cornerRadius(20.dp)
    .clickable(actionStartActivity(dashboardIntent))
    .padding(horizontal = 14.dp, vertical = 12.dp)

  Column(modifier = rootModifier) {
    val accountName = snapshot?.accountName
    if (snapshot == null || accountName == null) {
      Spacer(GlanceModifier.height(4.dp))
      Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
          modifier = GlanceModifier
            .size(8.dp)
            .background(ColorProvider(palette.primary))
            .cornerRadius(4.dp)
        ) {}
        Spacer(GlanceModifier.width(6.dp))
        Text(
          text = "Ajiya Ta",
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
        text = labels.noData,
        style = TextStyle(color = ColorProvider(palette.muted), fontSize = 12.sp),
        maxLines = 2,
      )
      Spacer(GlanceModifier.height(4.dp))
      Text(
        text = labels.openToSync,
        style = TextStyle(color = ColorProvider(palette.primary), fontSize = 11.sp, fontWeight = FontWeight.Medium),
        maxLines = 1,
      )
      return@Column
    }

    Row(
      modifier = GlanceModifier.fillMaxWidth().clickable(actionStartActivity(accountsIntent)),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Box(
        modifier = GlanceModifier
          .size(8.dp)
          .background(ColorProvider(palette.primary))
          .cornerRadius(4.dp)
      ) {}
      Spacer(GlanceModifier.width(6.dp))
      Text(
        text = accountName,
        style = TextStyle(
          color = ColorProvider(palette.text),
          fontSize = 13.sp,
          fontWeight = FontWeight.Bold,
        ),
        maxLines = 1,
      )
    }
    Spacer(GlanceModifier.height(4.dp))
    Text(
      text = labels.availableBalance,
      style = TextStyle(color = ColorProvider(palette.muted), fontSize = 11.sp),
      maxLines = 1,
    )
    val balanceText = formatWidgetMoney(
      if (snapshot.amountsVisible) snapshot.accountBalance else null,
      snapshot.accountCurrency,
      locale,
    )
    val balanceDescription = if (snapshot.amountsVisible && snapshot.accountBalance != null) {
      "${labels.availableBalance}: $balanceText"
    } else {
      labels.amountsHidden
    }
    Text(
      text = balanceText,
      modifier = GlanceModifier.semantics { contentDescription = balanceDescription },
      style = TextStyle(
        color = ColorProvider(palette.text),
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold,
      ),
      maxLines = 1,
    )
    Spacer(GlanceModifier.height(2.dp))
    val footer = if (snapshot.amountsVisible && snapshot.totalWealth != null) {
      "${labels.totalWealth}: ${formatWidgetMoney(snapshot.totalWealth, snapshot.accountCurrency, locale)}"
    } else {
      labels.amountsHidden
    }
    Text(
      text = footer,
      style = TextStyle(color = ColorProvider(palette.muted), fontSize = 10.sp),
      maxLines = 1,
    )
  }
}
