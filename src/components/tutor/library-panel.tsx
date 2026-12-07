"use client";

import { BookOpenText } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorText, useAction, useLoad } from "@/lib/client/hooks";
import { STAY } from "@/lib/client/state";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { api } from "@/lib/client/api";
import type { LibraryBook } from "@/lib/server/library";
import type { SourceDocument } from "@/lib/tutor/types";

/** Pick a Maharashtra State Board / NCERT textbook chapter; only that chapter becomes the quiz source. */
export function LibraryPanel({ onChanged }: { onChanged: (highlightId?: string) => void }) {
  const router = useRouter();
  const [board, setBoard] = useState("maharashtra");
  const [cls, setCls] = useState("1");
  const [medium, setMedium] = useState("english");
  const [bookChoice, setBookId] = useState("");
  const [chapterChoice, setChapterId] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const query = `board=${board}&class=${cls}&medium=${medium}`;
  const { state } = useLoad(query, () => api<{ books: LibraryBook[] }>(`/api/library?${query}`), "Couldn't load the library.");
  const adding = useAction<"study" | "add">();

  const books = state.status === "ready" ? state.data.books : null;
  // A choice that isn't in the current list (the filters changed) falls back to the first entry.
  const book = books?.find((b) => b.id === bookChoice) ?? books?.[0];
  const bookId = book?.id ?? "";
  const chapterId = (book?.chapters.find((c) => c[0] === chapterChoice) ?? book?.chapters[0])?.[0] ?? "";
  const error = state.status === "error" ? state.error : adding.failure && errorText(adding.failure.error, "Couldn't add that chapter.");

  const filter = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setAdded(null);
    adding.reset();
  };

  const add = (study = false) =>
    adding.run(study ? "study" : "add", async () => {
      setAdded(null);
      const { document } = await api<{ document: SourceDocument }>("/api/library", { method: "POST", json: { chapterId } });
      if (study) {
        router.push(`/tutor/learn/${document.id}`);
        return STAY;
      }
      setAdded(document.title);
      onChanged(document.id);
    });

  return (
    <section aria-labelledby="library-heading" className="rounded-[1.4rem] border border-line bg-surface p-5 shadow-soft sm:p-6">
      <h2 id="library-heading" className="font-display text-xl font-semibold">Study a chapter</h2>
      <p className="mt-1 text-sm text-ink-2">Pick your class, book and chapter. You get a summary, key terms, flashcards, a chapter Q&A and quizzes — all from that chapter only.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Board" htmlFor="lib-board">
          <Select id="lib-board" value={board} onChange={filter(setBoard)}>
            <option value="maharashtra">Maharashtra State Board</option>
            <option value="cbse">CBSE (NCERT)</option>
          </Select>
        </Field>
        <Field label="Class" htmlFor="lib-class">
          <Select id="lib-class" value={cls} onChange={filter(setCls)}>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i + 1} value={i + 1}>Class {i + 1}</option>
            ))}
          </Select>
        </Field>
        <Field label="Medium" htmlFor="lib-medium">
          <Select id="lib-medium" value={medium} onChange={filter(setMedium)}>
            <option value="english">English</option>
            <option value="marathi">Marathi</option>
          </Select>
        </Field>
      </div>
      {books && books.length === 0 ? (
        <Notice tone="info" className="mt-4">No books for this selection yet.</Notice>
      ) : (
        <div className="mt-3 space-y-3">
          <Field label="Book" htmlFor="lib-book">
            <Select id="lib-book" value={bookId} disabled={!books} onChange={(e) => setBookId(e.target.value)}>
              {books?.map((b) => (
                <option key={b.id} value={b.id}>{b.subject} — {b.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Chapter" htmlFor="lib-chapter">
            <Select id="lib-chapter" value={chapterId} disabled={!book} onChange={(e) => setChapterId(e.target.value)}>
              {book?.chapters.map((c) => (
                <option key={c[0]} value={c[0]}>{c[1]}. {c[2]}</option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => add(true)} loading={adding.busy === "study"} disabled={!chapterId || !!adding.busy} icon={<BookOpenText className="size-4" />}>
              Study this chapter
            </Button>
            <Button variant="secondary" onClick={() => add(false)} loading={adding.busy === "add"} disabled={!chapterId || !!adding.busy}>
              Add to my sources
            </Button>
          </div>
        </div>
      )}
      {error && <Notice tone="bad" className="mt-3">{error}</Notice>}
      {added && <Notice tone="ok" className="mt-3">Added “{added}”. It is now in your Sources.</Notice>}
    </section>
  );
}
