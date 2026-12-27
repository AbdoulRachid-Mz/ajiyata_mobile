package expo.modules.ajiyawidgets

import org.json.JSONObject
import kotlin.math.round

/**
 * Compact, privacy-bounded representation of what the home-screen widgets may show.
 *
 * The module only accepts the fields declared here and re-serializes the snapshot
 * from this model, so unknown keys (user ids, tokens, transaction data, ...) can
 * never be persisted into the shared widget file.
 */
internal data class WidgetSnapshot(
  val generatedAt: String,
  val amountsVisible: Boolean,
  val locale: String,
  val isRTL: Boolean,
  val accountName: String?,
  val accountCurrency: String?,
  val accountBalance: Double?,
  val totalWealth: Double?,
  val budgetId: String?,
  val budgetTitle: String?,
  val budgetCurrency: String?,
  val budgetSpent: Double?,
  val budgetLimit: Double?,
  val goalTitle: String?,
  val goalCurrent: Double?,
  val goalTarget: Double?,
) {
  fun toJson(): String {
    val root = JSONObject()
    root.put("schemaVersion", SCHEMA_VERSION)
    root.put("generatedAt", generatedAt)
    root.put("amountsVisible", amountsVisible)
    root.put("locale", locale)
    root.put("isRTL", isRTL)
    root.put("totalWealth", totalWealth ?: JSONObject.NULL)

    if (accountName != null) {
      val account = JSONObject()
      account.put("name", accountName)
      account.put("currency", accountCurrency ?: "")
      account.put("balance", accountBalance ?: JSONObject.NULL)
      root.put("selectedAccount", account)
    } else {
      root.put("selectedAccount", JSONObject.NULL)
    }

    if (budgetTitle != null) {
      val budget = JSONObject()
      budget.put("id", budgetId ?: "")
      budget.put("title", budgetTitle)
      budget.put("currency", budgetCurrency ?: "")
      budget.put("spent", budgetSpent ?: JSONObject.NULL)
      budget.put("limit", budgetLimit ?: JSONObject.NULL)
      root.put("mainBudget", budget)
    } else {
      root.put("mainBudget", JSONObject.NULL)
    }

    if (goalTitle != null) {
      val goal = JSONObject()
      goal.put("title", goalTitle)
      goal.put("currentAmount", goalCurrent ?: JSONObject.NULL)
      goal.put("targetAmount", goalTarget ?: JSONObject.NULL)
      root.put("selectedGoal", goal)
    } else {
      root.put("selectedGoal", JSONObject.NULL)
    }

    return root.toString()
  }

  companion object {
    const val SCHEMA_VERSION = 1
    private const val MAX_TEXT = 48
    private const val MAX_ID = 64
    private const val MAX_CURRENCY = 8
    private const val MAX_GENERATED_AT = 64
    private const val MAX_LOCALE = 10

    fun parse(json: String): WidgetSnapshot? {
      val root = try {
        JSONObject(json)
      } catch (_: Exception) {
        return null
      }

      if (root.optInt("schemaVersion", 0) != SCHEMA_VERSION) return null

      // Defense in depth: even if a caller writes amounts while the opt-in is
      // off, the native model strips every monetary value before persisting.
      val visible = root.optBoolean("amountsVisible", false)
      val account = root.optJSONObject("selectedAccount")
      val budget = root.optJSONObject("mainBudget")
      val goal = root.optJSONObject("selectedGoal")
      val locale = clean(root.optString("locale", "fr"), MAX_LOCALE)?.lowercase() ?: "fr"

      return WidgetSnapshot(
        generatedAt = clean(root.optString("generatedAt", ""), MAX_GENERATED_AT) ?: "",
        amountsVisible = visible,
        locale = locale,
        isRTL = root.optBoolean("isRTL", false),
        accountName = clean(account?.optString("name"), MAX_TEXT),
        accountCurrency = clean(account?.optString("currency"), MAX_CURRENCY),
        accountBalance = optMoney(account, "balance", visible),
        totalWealth = optMoney(root, "totalWealth", visible),
        budgetId = clean(budget?.optString("id"), MAX_ID),
        budgetTitle = clean(budget?.optString("title"), MAX_TEXT),
        budgetCurrency = clean(budget?.optString("currency"), MAX_CURRENCY),
        budgetSpent = optMoney(budget, "spent", visible),
        budgetLimit = optMoney(budget, "limit", visible),
        goalTitle = clean(goal?.optString("title"), MAX_TEXT),
        goalCurrent = optMoney(goal, "currentAmount", visible),
        goalTarget = optMoney(goal, "targetAmount", visible),
      )
    }

    private fun clean(value: String?, max: Int): String? {
      if (value == null) return null
      val trimmed = value.trim().take(max)
      return trimmed.ifEmpty { null }
    }

    private fun optMoney(obj: JSONObject?, key: String, visible: Boolean): Double? {
      if (!visible || obj == null || !obj.has(key) || obj.isNull(key)) return null
      val value = obj.optDouble(key, Double.NaN)
      if (!value.isFinite()) return null
      return round(value * 100.0) / 100.0
    }
  }
}
