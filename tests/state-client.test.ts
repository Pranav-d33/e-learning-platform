import { describe, expect, it } from "vitest";
import { createLoader, createRunner, STAY, type ActionState, type Load } from "@/lib/client/state";
import { gameReducer, newGame } from "@/lib/early/game-state";
import { quizFlow, startFlow } from "@/lib/tutor/quiz-flow";
import { uploadFlow, type UploadState } from "@/lib/tutor/upload-flow";

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};

describe("action runner: idle → busy → idle | failed", () => {
  const setup = () => {
    const seen: ActionState<string>[] = [];
    return { seen, runner: createRunner<string>((s) => seen.push(s)) };
  };

  it("ignores a second action while one is running", async () => {
    const { runner } = setup();
    const first = deferred<void>();
    let second = false;
    const running = runner.run("a", () => first.promise);
    await runner.run("b", async () => void (second = true));
    first.resolve();
    await running;
    expect(second).toBe(false);
  });

  it("reports progress, then failure, and can run again", async () => {
    const { seen, runner } = setup();
    await runner.run("save", async (progress) => {
      progress("half way");
      throw new Error("nope");
    });
    expect(seen).toEqual([
      { status: "busy", key: "save" },
      { status: "busy", key: "save", detail: "half way" },
      { status: "failed", key: "save", error: new Error("nope") },
    ]);
    await runner.run("save", async () => {});
    expect(seen.at(-1)).toEqual({ status: "idle" });
  });

  it("stays busy when the action is navigating away", async () => {
    const { seen, runner } = setup();
    await runner.run("start", async () => STAY);
    expect(seen.at(-1)).toEqual({ status: "busy", key: "start" });
  });
});

describe("loader: loading → ready | error", () => {
  const setup = () => {
    let state: Load<string> = { status: "loading" };
    const loader = createLoader<string>((next) => (state = next(state)));
    return { loader, state: () => state };
  };
  const fail = () => Promise.reject(new Error("offline"));

  it("drops a slow response that was overtaken by a newer request", async () => {
    const { loader, state } = setup();
    const old = deferred<string>();
    const first = loader.load("class-1", () => old.promise);
    await loader.load("class-2", async () => "class 2 books");
    old.resolve("class 1 books");
    await first;
    expect(state()).toEqual({ status: "ready", key: "class-2", data: "class 2 books" });
  });

  it("keeps the data on screen when a refresh fails", async () => {
    const { loader, state } = setup();
    await loader.load("k", async () => "v");
    await loader.load("k", fail);
    expect(state()).toEqual({ status: "ready", key: "k", data: "v", error: "offline" });
  });

  it("does not keep another key's data when loading a new key fails", async () => {
    const { loader, state } = setup();
    await loader.load("a", async () => "v");
    await loader.load("b", fail);
    expect(state()).toEqual({ status: "error", key: "b", error: "offline" });
  });
});

describe("quiz flow: answering → reviewing → confirming → submitting", () => {
  const run = (...events: Parameters<typeof quizFlow>[1][]) => events.reduce(quizFlow, startFlow);

  it("cannot submit from the question screen", () => {
    expect(run({ type: "submit" })).toEqual(startFlow);
  });
  it("cannot navigate or submit again while submitting", () => {
    const submitting = run({ type: "review" }, { type: "submit" });
    expect(submitting.step).toBe("submitting");
    expect(quizFlow(submitting, { type: "goto", index: 2 })).toBe(submitting);
    expect(quizFlow(submitting, { type: "submit" })).toBe(submitting);
  });
  it("returns to review with the error when submitting fails", () => {
    expect(run({ type: "review" }, { type: "submit" }, { type: "failed", error: "offline" })).toMatchObject({ step: "reviewing", error: "offline" });
  });
  it("goes from the confirm dialog to a chosen question", () => {
    expect(run({ type: "review" }, { type: "confirm" }, { type: "goto", index: 3 })).toEqual({ step: "answering", index: 3 });
  });
});

describe("upload flow: empty → selected → working → done | failed", () => {
  const file = { name: "a.pdf" } as File;
  const working: UploadState = [{ type: "choose", file }, { type: "start" }].reduce(
    (s, e) => uploadFlow(s, e as Parameters<typeof uploadFlow>[1]),
    { step: "empty" } as UploadState,
  );

  it("cannot start without a file", () => {
    expect(uploadFlow({ step: "empty" }, { type: "start" })).toEqual({ step: "empty" });
  });
  it("ignores a new file while uploading", () => {
    expect(uploadFlow(working, { type: "choose", file })).toBe(working);
  });
  it("ignores late progress after finishing", () => {
    const done = uploadFlow(working, { type: "done", document: { id: "d" } as never });
    expect(uploadFlow(done, { type: "progress", phase: "indexing" })).toBe(done);
  });
});

describe("letter games", () => {
  it("scores a choice round once", () => {
    const wrong = gameReducer(newGame, { type: "pick", slug: "b", target: "a" });
    expect(wrong).toMatchObject({ solved: false, stars: 0 });
    const right = gameReducer(wrong, { type: "pick", slug: "a", target: "a" });
    expect(right).toMatchObject({ solved: true, stars: 1 });
    expect(gameReducer(right, { type: "pick", slug: "a", target: "a" })).toBe(right);
  });

  it("matches twins, and blocks taps while a wrong pair is showing", () => {
    const tap = (s: typeof newGame, side: "left" | "right", slug: string) => gameReducer(s, { type: "tap", side, slug, pairs: 2 });
    const mismatch = tap(tap(newGame, "left", "a"), "right", "b");
    expect(mismatch.mismatch).toBe(true);
    expect(tap(mismatch, "left", "b")).toBe(mismatch);
    const cleared = gameReducer(mismatch, { type: "clearMismatch" });
    const one = tap(tap(cleared, "left", "a"), "right", "a");
    expect(one).toMatchObject({ matched: ["a"], solved: false });
    expect(tap(tap(one, "right", "b"), "left", "b")).toMatchObject({ matched: ["a", "b"], solved: true, stars: 2 });
  });

  it("keeps stars but resets the board for a new round", () => {
    const won = gameReducer(newGame, { type: "pick", slug: "a", target: "a" });
    expect(gameReducer(won, { type: "reset" })).toEqual({ ...newGame, stars: 1 });
  });

  it("ignores a stale mismatch timer after the board was reset", () => {
    const selected = gameReducer(newGame, { type: "tap", side: "left", slug: "a", pairs: 2 });
    expect(gameReducer(selected, { type: "clearMismatch" })).toBe(selected);
  });
});
