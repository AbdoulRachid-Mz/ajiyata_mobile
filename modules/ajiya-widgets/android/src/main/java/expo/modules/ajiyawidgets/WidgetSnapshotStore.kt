package expo.modules.ajiyawidgets

import android.content.Context
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Persists the widget snapshot in the app's private files directory.
 * Widgets only ever read this derived file — never SQLite, Firestore or the network.
 */
internal object WidgetSnapshotStore {
  private const val FILE_NAME = "widget_snapshot.json"
  private const val MAX_BYTES = 4096
  private const val EMPTY_SNAPSHOT =
    "{\"schemaVersion\":1,\"generatedAt\":\"\",\"amountsVisible\":false,\"locale\":\"fr\",\"isRTL\":false,\"totalWealth\":null,\"selectedAccount\":null,\"mainBudget\":null}"

  /**
   * Snapshot observed by the widgets. Glance does not run `provideGlance` again
   * while a widget session is alive, so a value read there once would keep
   * showing old amounts (or a signed-out user's) until the session ends.
   */
  private val mutableState = MutableStateFlow<WidgetSnapshot?>(null)
  val state: StateFlow<WidgetSnapshot?> = mutableState

  fun load(context: Context) {
    mutableState.value = read(context)
  }

  fun write(context: Context, json: String): Boolean {
    val incomingBytes = json.toByteArray(Charsets.UTF_8)
    if (incomingBytes.isEmpty() || incomingBytes.size > MAX_BYTES) return false

    val snapshot = WidgetSnapshot.parse(json) ?: return false
    val payload = snapshot.toJson().toByteArray(Charsets.UTF_8)
    if (payload.size > MAX_BYTES) return false

    return try {
      val directory = context.filesDir
      if (!directory.exists()) directory.mkdirs()
      val target = File(directory, FILE_NAME)
      val temp = File(directory, "$FILE_NAME.tmp")
      temp.writeBytes(payload)
      if (!temp.renameTo(target)) {
        target.writeBytes(payload)
        temp.delete()
      }
      mutableState.value = snapshot
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun read(context: Context): WidgetSnapshot? {
    return try {
      val file = File(context.filesDir, FILE_NAME)
      if (!file.exists() || !file.isFile) return null
      if (file.length() <= 0L || file.length() > MAX_BYTES) return null
      WidgetSnapshot.parse(file.readText(Charsets.UTF_8))
    } catch (_: Exception) {
      null
    }
  }

  /**
   * Removes every persisted widget snapshot (including an interrupted temp
   * write). Used on sign-out / account change so no financial data from a
   * previous session survives on disk.
   */
  fun clear(context: Context): Boolean {
    mutableState.value = null
    return try {
      val directory = context.filesDir
      val target = File(directory, FILE_NAME)
      val temp = File(directory, "$FILE_NAME.tmp")
      if (target.exists()) target.delete()
      if (temp.exists()) temp.delete()
      if (!target.exists()) return true
      // Fallback if deletion is refused: overwrite with a neutral, fully
      // masked snapshot so no previous account/amount can remain readable.
      target.writeText(EMPTY_SNAPSHOT, Charsets.UTF_8)
      true
    } catch (_: Exception) {
      false
    }
  }
}
