export type QuizFlow =
  | { step: "answering"; index: number }
  | { step: "reviewing"; index: number; error?: string }
  | { step: "confirming"; index: number }
  | { step: "submitting"; index: number };

export type QuizEvent =
  | { type: "goto"; index: number }
  | { type: "review" | "confirm" | "cancel" | "submit" }
  | { type: "failed"; error: string };

export const startFlow: QuizFlow = { step: "answering", index: 0 };

export function quizFlow(state: QuizFlow, event: QuizEvent): QuizFlow {
  const { index, step } = state;
  if (step === "submitting") return event.type === "failed" ? { step: "reviewing", index, error: event.error } : state;
  switch (event.type) {
    case "goto":
      return { step: "answering", index: event.index };
    case "review":
      return { step: "reviewing", index };
    case "confirm":
      return step === "reviewing" ? { step: "confirming", index } : state;
    case "cancel":
      return step === "confirming" ? { step: "reviewing", index } : state;
    case "submit":
      return step === "answering" ? state : { step: "submitting", index };
    default:
      return state;
  }
}
