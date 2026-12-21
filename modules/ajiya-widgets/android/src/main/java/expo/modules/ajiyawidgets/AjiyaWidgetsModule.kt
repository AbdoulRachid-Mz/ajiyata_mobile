package expo.modules.ajiyawidgets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Native bridge exposed to JS as `AjiyaWidgets`.
 * Only `updateSnapshot(json)` and `clearSnapshot()` are public: the JS layer
 * owns all business logic and privacy decisions; native code stores, clears
 * and renders the snapshot.
 */
class AjiyaWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AjiyaWidgets")

    Function("updateSnapshot") { json: String ->
      val context = appContext.reactContext ?: return@Function
      if (WidgetSnapshotStore.write(context, json)) {
        WidgetRefresh.refreshAsync(context)
      }
    }

    Function("clearSnapshot") {
      val context = appContext.reactContext ?: return@Function null
      val cleared = WidgetSnapshotStore.clear(context)
      WidgetRefresh.refreshAsync(context)
      cleared
    }
  }
}
