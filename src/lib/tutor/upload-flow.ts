import type { SourceDocument } from "./types";

export type UploadPhase = "uploading" | "extracting" | "indexing" | "embedding";
export type UploadedDocument = SourceDocument & { warnings?: string[] };

export type UploadState =
  | { step: "empty"; error?: string }
  | { step: "selected"; file: File }
  | { step: "working"; file: File; phase: UploadPhase; percent: number; detail?: string }
  | { step: "done"; document: UploadedDocument };

export type UploadEvent =
  | { type: "choose"; file: File }
  | { type: "reject"; error: string }
  | { type: "remove" | "start" }
  | { type: "percent"; percent: number }
  | { type: "progress"; phase: UploadPhase; detail?: string }
  | { type: "done"; document: UploadedDocument }
  | { type: "failed"; error: string };

export function uploadFlow(state: UploadState, event: UploadEvent): UploadState {
  if (state.step === "working") {
    switch (event.type) {
      case "percent":
        return { ...state, percent: event.percent };
      case "progress":
        return { ...state, phase: event.phase, detail: event.detail ?? state.detail };
      case "done":
        return { step: "done", document: event.document };
      case "failed":
        return { step: "empty", error: event.error };
      default:
        return state;
    }
  }
  switch (event.type) {
    case "choose":
      return { step: "selected", file: event.file };
    case "reject":
      return { step: "empty", error: event.error };
    case "remove":
      return { step: "empty" };
    case "start":
      return state.step === "selected" ? { step: "working", file: state.file, phase: "uploading", percent: 0 } : state;
    default:
      return state;
  }
}
