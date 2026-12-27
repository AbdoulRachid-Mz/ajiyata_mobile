import { Alert, type AlertButton } from "react-native";

/**
 * `Alert.alert` does nothing in a browser: confirmations (delete, restore,
 * sign out…) would silently never happen. Uses the browser's own dialogs.
 */
export function installWebAlert(): void {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join("\n\n");
    const cancel = buttons?.find((button) => button.style === "cancel");
    const actions = (buttons ?? []).filter((button) => button !== cancel);

    if (!cancel && actions.length <= 1) {
      window.alert(text);
      actions[0]?.onPress?.();
      return;
    }
    // A browser dialog has a single "OK": the actions are offered in turn.
    for (const action of actions) {
      const label = actions.length > 1 && action.text ? `\n\n→ ${action.text}` : "";
      if (window.confirm(text + label)) {
        action.onPress?.();
        return;
      }
    }
    cancel?.onPress?.();
  };
}
