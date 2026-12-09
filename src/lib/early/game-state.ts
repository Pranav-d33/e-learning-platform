export interface GameState {
  stars: number;
  solved: boolean;
  /** Choice games: the last option tapped. */
  picked: string | null;
  /** Twin match: current selection, pairs found, and whether a wrong pair is on screen. */
  left: string | null;
  right: string | null;
  matched: string[];
  mismatch: boolean;
}

export type GameEvent =
  | { type: "reset" | "clearMismatch" }
  | { type: "pick"; slug: string; target: string }
  | { type: "tap"; side: "left" | "right"; slug: string; pairs: number };

export const newGame: GameState = { stars: 0, solved: false, picked: null, left: null, right: null, matched: [], mismatch: false };

export function gameReducer(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "reset":
      return { ...newGame, stars: state.stars };
    case "clearMismatch":
      return state.mismatch ? { ...state, left: null, right: null, mismatch: false } : state;
    case "pick": {
      if (state.solved) return state;
      const won = event.slug === event.target;
      return { ...state, picked: event.slug, solved: won, stars: state.stars + (won ? 1 : 0) };
    }
    case "tap": {
      if (state.solved || state.mismatch || state.matched.includes(event.slug)) return state;
      const next = { ...state, [event.side]: event.slug };
      if (!next.left || !next.right) return next;
      if (next.left !== next.right) return { ...next, mismatch: true };
      const matched = [...state.matched, next.left];
      const solved = matched.length === event.pairs;
      return { ...next, left: null, right: null, matched, solved, stars: state.stars + (solved ? 2 : 0) };
    }
  }
}
