"use client";

import { CheckCircle, FilePdf, UploadSimple, X } from "@phosphor-icons/react";
import { useReducer, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, uploadWithProgress, type StreamEvent } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import { uploadFlow, type UploadedDocument, type UploadPhase } from "@/lib/tutor/upload-flow";

const ORDER: UploadPhase[] = ["uploading", "extracting", "indexing"];

export function UploadPanel({
  maxMb,
  maxPages,
  onChanged,
}: {
  maxMb: number;
  maxPages: number;
  /** Called after the document list changed (new ready doc, or a saved failed record). */
  onChanged: (highlightId?: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [grade, setGrade] = useState("1");
  const [subject, setSubject] = useState("English");
  const [drag, setDrag] = useState(false);
  const [state, send] = useReducer(uploadFlow, { step: "empty" });
  const busy = state.step === "working";
  const file = state.step === "selected" ? state.file : null;

  function choose(f: File | undefined | null) {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf")
      return send({ type: "reject", error: `“${f.name}” isn't a PDF. Only searchable PDF files are accepted.` });
    if (f.size > maxMb * 1024 * 1024)
      return send({
        type: "reject",
        error: `“${f.name}” is ${(f.size / 1024 / 1024).toFixed(1)} MB — the limit is ${maxMb} MB. Upload a single chapter or compress the PDF.`,
      });
    send({ type: "choose", file: f });
    setTitle(f.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " "));
  }

  async function submit() {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    form.append("title", title);
    form.append("grade", grade);
    form.append("subject", subject);
    send({ type: "start" });
    try {
      const last = await uploadWithProgress("/api/documents", form, {
        onUpload: (f) => send({ type: "percent", percent: Math.round(f * 100) }),
        onEvent: (e: StreamEvent) => {
          if (e.stage === "extracting") send({ type: "progress", phase: "extracting" });
          if (e.stage === "indexing")
            send({
              type: "progress",
              phase: "indexing",
              detail: `${e.pages} pages → ${e.chunks} chunks${e.lowTextPages ? ` · ${e.lowTextPages} page(s) with little text` : ""}`,
            });
          if (e.stage === "embedding") send({ type: "progress", phase: "embedding", detail: `Embedding ${e.done} / ${e.total} chunks` });
        },
      });
      if (last.stage === "done") {
        const document = last.document as UploadedDocument;
        send({ type: "done", document });
        onChanged(document.id);
      } else {
        send({ type: "failed", error: last.message ?? "Processing failed." });
        if (last.documentId) onChanged();
      }
    } catch (err) {
      send({ type: "failed", error: err instanceof ApiError ? err.message : "Upload failed. Please try again." });
    }
  }

  const stepIndex = !busy ? -1 : state.phase === "embedding" ? 2 : ORDER.indexOf(state.phase);

  return (
    <section aria-labelledby="upload-heading" className="rounded-[1.4rem] border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h2 id="upload-heading" className="font-display text-xl font-semibold">Add a textbook</h2>
      <p className="mt-1 text-sm text-ink-2">
        Searchable PDF · up to {maxMb} MB and {maxPages} pages. Text is extracted page by page so every question can cite
        its page.
      </p>

      {!file && !busy && (
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            choose(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors",
            drag ? "border-accent bg-accent-soft" : "border-line-2 bg-paper/60",
          )}
        >
          <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
            <UploadSimple weight="duotone" className="size-6" />
          </span>
          <p className="mt-3 font-semibold">Drop a PDF here</p>
          <p className="text-sm text-ink-2">or</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => input.current?.click()}>
            Choose a file
          </Button>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            aria-label="Choose a PDF to upload"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {file && !busy && (
        <div className="mt-4 space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-paper/60 px-3.5 py-3">
            <FilePdf weight="duotone" className="size-7 shrink-0 text-bad" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{file.name}</p>
              <p className="text-xs text-ink-2 tabular">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
            <button
              type="button"
              onClick={() => send({ type: "remove" })}
              className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-paper-2"
              aria-label="Remove file"
            >
              <X className="size-4" />
            </button>
          </div>
          <Field label="Title" htmlFor="up-title">
            <Input id="up-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Class" htmlFor="up-grade">
              <Select id="up-grade" value={grade} onChange={(e) => setGrade(e.target.value)}>
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Class {i + 1}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Subject" htmlFor="up-subject">
              <Input id="up-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={40} />
            </Field>
          </div>
          <Button className="w-full" onClick={submit} icon={<UploadSimple weight="bold" className="size-4" />}>
            Upload and index
          </Button>
        </div>
      )}

      {busy && (
        <ol className="mt-5 space-y-3" aria-live="polite">
          {[
            { label: "Uploading", sub: `${state.percent}%` },
            { label: "Extracting text", sub: "Reading the PDF text layer page by page" },
            { label: state.phase === "embedding" ? "Embedding chunks" : "Chunking & indexing", sub: state.detail ?? "Splitting into page-tagged chunks" },
          ].map((s, i) => {
            const mark = i < stepIndex ? "done" : i === stepIndex ? "active" : "todo";
            return (
              <li key={s.label} className="flex gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center">
                  {mark === "done" ? (
                    <CheckCircle weight="fill" className="size-6 text-ok" />
                  ) : mark === "active" ? (
                    <Spinner className="text-accent" />
                  ) : (
                    <span className="size-4 rounded-full border-2 border-line-2" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-semibold", mark === "todo" && "text-ink-3")}>{s.label}</p>
                  {mark === "active" && <p className="text-xs text-ink-2">{s.sub}</p>}
                  {mark === "active" && i === 0 && (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper-2">
                      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${state.percent}%` }} />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {state.step === "empty" && state.error && (
        <Notice tone="bad" title="That upload didn't work" className="mt-4">
          {state.error}
        </Notice>
      )}
      {state.step === "done" && (
        <Notice tone="ok" title="Ready to use" className="mt-4" role="status">
          {state.document.title} — {state.document.pageCount} pages, {state.document.chunkCount} chunks
          {state.document.chapters?.length ? `, ${state.document.chapters.length} chapters detected` : ""}.
          {state.document.warnings?.map((w) => (
            <span key={w} className="mt-1 block">
              {w}
            </span>
          ))}
        </Notice>
      )}

      <p className="mt-5 border-t border-dashed border-line pt-4 text-xs text-ink-2">
        Need a test file? Download the{" "}
        <a className="font-semibold text-accent-ink underline" href="/samples/sunny-steps-demo-reader.pdf" download>
          sample reader PDF
        </a>{" "}
        (searchable) or a{" "}
        <a className="font-semibold text-accent-ink underline" href="/samples/scanned-sample.pdf" download>
          scanned sample
        </a>{" "}
        to see the scanned-PDF message.
      </p>
    </section>
  );
}
