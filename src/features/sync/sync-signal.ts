type Listener = () => void;

const listeners = new Set<Listener>();

/** Notifies the sync provider that a local change is waiting to be pushed. */
export function notifyLocalChange(): void {
  for (const listener of listeners) listener();
}

export function onLocalChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
