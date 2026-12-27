package expo.modules.ajiyawidgets

import java.text.NumberFormat
import java.util.Locale

internal const val MASKED_AMOUNT = "••••••"

internal data class WidgetLabels(
  val availableBalance: String,
  val totalWealth: String,
  val mainBudget: String,
  val amountsHidden: String,
  val noData: String,
  val noBudget: String,
  val manageBudgets: String,
  val remaining: String,
  val overBudget: String,
  val savingsGoal: String,
  val noGoal: String,
  val manageGoals: String,
  val expense: String,
  val income: String,
  val transfer: String,
  val scan: String,
)

/**
 * Labels follow the in-app language stored in the snapshot (`locale`), mirroring
 * the app's five supported locales instead of relying on the device language.
 */
internal object WidgetStrings {
  fun labelsFor(locale: String): WidgetLabels {
    return when (locale.trim().lowercase().substringBefore("-").substringBefore("_")) {
      "en" -> WidgetLabels(
        availableBalance = "Available balance",
        totalWealth = "Total wealth",
        mainBudget = "Main budget",
        amountsHidden = "Amounts hidden",
        noData = "Open Ajiya Ta to sync your accounts",
        noBudget = "No active budget",
        manageBudgets = "Tap to manage budgets",
        remaining = "Remaining",
        overBudget = "Over budget",
        savingsGoal = "Savings goal",
        noGoal = "No active goal",
        manageGoals = "Tap to manage goals",
        expense = "Expense",
        income = "Income",
        transfer = "Transfer",
        scan = "Scan",
      )
      "ar" -> WidgetLabels(
        availableBalance = "الرصيد المتاح",
        totalWealth = "إجمالي الثروة",
        mainBudget = "الميزانية الرئيسية",
        amountsHidden = "المبالغ مخفية",
        noData = "افتح Ajiya Ta لمزامنة حساباتك",
        noBudget = "لا توجد ميزانية نشطة",
        manageBudgets = "اضغط لإدارة الميزانيات",
        remaining = "المتبقي",
        overBudget = "تجاوز الميزانية",
        savingsGoal = "هدف الادخار",
        noGoal = "لا يوجد هدف نشط",
        manageGoals = "اضغط لإدارة الأهداف",
        expense = "مصروف",
        income = "دخل",
        transfer = "تحويل",
        scan = "مسح",
      )
      "ha" -> WidgetLabels(
        availableBalance = "Ma'aunin da ake da shi",
        totalWealth = "Jimillar dukiya",
        mainBudget = "Babban kasafin kuɗi",
        amountsHidden = "An ɓoye kuɗi",
        noData = "Buɗe Ajiya Ta don daidaitawa",
        noBudget = "Babu kasafin kuɗi mai aiki",
        manageBudgets = "Danna don sarrafa kasafin kuɗi",
        remaining = "Saura",
        overBudget = "An wuce kasafin kuɗi",
        savingsGoal = "Burin ajiya",
        noGoal = "Babu buri mai aiki",
        manageGoals = "Danna don sarrafa buri",
        expense = "Kashewa",
        income = "Shiga",
        transfer = "Canja wuri",
        scan = "Duba rasit",
      )
      "zrm" -> WidgetLabels(
        availableBalance = "Naf ga tiiri",
        totalWealth = "Duk nooru",
        mainBudget = "Jaŋal nooru",
        amountsHidden = "Nooru tugu",
        noData = "Daabu Ajiya Ta ka tuusu",
        noBudget = "Jaŋal nooru si",
        manageBudgets = "Naagu ka fondow jaŋal nooru",
        remaining = "Ntuli",
        overBudget = "Nooru bisa",
        savingsGoal = "Objectif d'épargne",
        noGoal = "Aucun objectif actif",
        manageGoals = "Touchez pour gérer les objectifs",
        expense = "Dépense",
        income = "Revenu",
        transfer = "Transfert",
        scan = "Scanner",
      )
      else -> WidgetLabels(
        availableBalance = "Solde disponible",
        totalWealth = "Patrimoine",
        mainBudget = "Budget principal",
        amountsHidden = "Montants masqués",
        noData = "Ouvrez Ajiya Ta pour synchroniser",
        noBudget = "Aucun budget actif",
        manageBudgets = "Touchez pour gérer les budgets",
        remaining = "Restant",
        overBudget = "Dépassement",
        savingsGoal = "Objectif d'épargne",
        noGoal = "Aucun objectif actif",
        manageGoals = "Touchez pour gérer les objectifs",
        expense = "Dépense",
        income = "Revenu",
        transfer = "Transfert",
        scan = "Scanner",
      )
    }
  }
}

private val ZERO_DECIMAL_CURRENCIES = setOf(
  "XOF", "XAF", "XPF", "JPY", "KRW", "VND", "CLP", "GNF", "RWF", "UGX",
  "KMF", "DJF", "BIF", "PYG", "ISK", "MGA", "VUV",
)

internal fun formatWidgetMoney(value: Double?, currencyCode: String?, localeTag: String): String {
  if (value == null || !value.isFinite()) return MASKED_AMOUNT
  val locale = try {
    Locale.forLanguageTag(localeTag.ifBlank { "fr" })
  } catch (_: Exception) {
    Locale.getDefault()
  }
  val currency = currencyCode?.trim()?.take(8).orEmpty()
  val zeroDecimal = currency.uppercase() in ZERO_DECIMAL_CURRENCIES
  val digits = if (zeroDecimal) 0 else 2
  val formatter = try {
    NumberFormat.getNumberInstance(locale).apply {
      minimumFractionDigits = digits
      maximumFractionDigits = digits
    }
  } catch (_: Exception) {
    NumberFormat.getNumberInstance(Locale.US).apply {
      minimumFractionDigits = digits
      maximumFractionDigits = digits
    }
  }
  val formatted = try {
    formatter.format(value)
  } catch (_: Exception) {
    value.toString()
  }
  return if (currency.isEmpty()) formatted else "$formatted $currency"
}
