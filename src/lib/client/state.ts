/** The two state machines every screen needs: loading data, and running one action at a time. Framework-free; hooks.ts binds them to React. */

export type Load<T> =
  | { status: "loading" }
  | { status: "error"; key: string; error: string }
  /** `error` is set when a refresh of data already on screen failed. */
  | { status: "ready"; key: string; data: T; error?: string };

export function createLoader<T>(set: (next: (prev: Load<T>) => Load<T>) => void, message = (e: unknown) => (e as Error).message) {
  let latest = 0;
  return {
    async load(key: string, fetcher: () => Promise<T>) {
      const mine = ++latest;
      try {
        const data = await fetcher();
        if (mine === latest) set(() => ({ status: "ready", key, data }));
      } catch (e) {
        if (mine !== latest) return;
        set((prev) => (prev.status === "ready" && prev.key === key ? { ...prev, error: message(e) } : { status: "error", key, error: message(e) }));
      }
    },
    /** Replaces the data with a newer copy returned by a save. */
    put(data: T) {
      latest++;
      set((prev) => (prev.status === "ready" ? { status: "ready", key: prev.key, data } : prev));
    },
  };
}

export type ActionState<K extends string = string> =
  | { status: "idle" }
  | { status: "busy"; key: K; detail?: string }
  | { status: "failed"; key: K; error: unknown };

/** Return this from an action that is navigating away, so its button doesn't become clickable again. */
export const STAY = Symbol("stay-busy");

export function createRunner<K extends string>(set: (s: ActionState<K>) => void) {
  let busy = false; // a ref-like flag: two clicks in one frame both see stale React state
  return {
    async run(key: K, action: (progress: (detail: string) => void) => Promise<unknown>) {
      if (busy) return;
      busy = true;
      set({ status: "busy", key });
      try {
        if ((await action((detail) => set({ status: "busy", key, detail }))) === STAY) return;
        busy = false;
        set({ status: "idle" });
      } catch (error) {
        busy = false;
        set({ status: "failed", key, error });
      }
    },
    fail(key: K, error: unknown) {
      if (!busy) set({ status: "failed", key, error });
    },
    reset() {
      if (!busy) set({ status: "idle" });
    },
  };
}
