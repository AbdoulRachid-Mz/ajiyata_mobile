export interface NotificationTarget {
  route: string;
  params?: Record<string, string>;
}

type Listener = (target: NotificationTarget) => void;

let listener: Listener | null = null;
let pending: NotificationTarget | null = null;

/**
 * Hands a tapped notification over to the router. A tap received before the
 * navigation is mounted (cold start) is kept until it subscribes.
 */
export function openNotificationTarget(target: NotificationTarget): void {
  if (listener) listener(target);
  else pending = target;
}

export function onNotificationTarget(next: Listener): () => void {
  listener = next;
  if (pending) {
    const target = pending;
    pending = null;
    next(target);
  }
  return () => {
    if (listener === next) listener = null;
  };
}
