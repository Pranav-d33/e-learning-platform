"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";
import { createLoader, createRunner, type ActionState, type Load } from "./state";

export const errorText = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);

/** Loads whatever `key` identifies. A response for an older key is never shown. */
export function useLoad<T>(key: string, fetcher: () => Promise<T>, fallback: string) {
  const [stored, setState] = useState<Load<T>>({ status: "loading" });
  const [loader] = useState(() => createLoader<T>(setState, (e) => (e instanceof ApiError ? e.message : fallback)));
  const latest = useRef(fetcher);
  useEffect(() => {
    latest.current = fetcher;
  });
  const reload = useCallback(() => loader.load(key, () => latest.current()), [loader, key]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const state: Load<T> = stored.status !== "loading" && stored.key !== key ? { status: "loading" } : stored;
  return { state, reload, put: loader.put };
}

/** One in-flight action per component: idle → busy → idle or failed. */
export function useAction<K extends string = string>() {
  const [state, setState] = useState<ActionState<K>>({ status: "idle" });
  const [runner] = useState(() => createRunner<K>(setState));
  return {
    state,
    run: runner.run,
    fail: runner.fail,
    reset: runner.reset,
    busy: state.status === "busy" ? state.key : null,
    detail: state.status === "busy" ? state.detail : undefined,
    failure: state.status === "failed" ? state : null,
  };
}
