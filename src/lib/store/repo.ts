import "server-only";
import type { Attempt, Chunk, PageText, Quiz, SourceDocument } from "@/lib/tutor/types";
import { DEMO_DOC_ID, DEMO_PAGES, demoDocument } from "@/lib/tutor/demo-textbook";
import { chunkPages, detectChapters } from "@/lib/tutor/chunk";
import { cleanChapterText, cleanText } from "@/lib/tutor/text";
import { getKV } from "./kv";

/* -------------------------------------------------------------- demo reader */

let demoCache: { doc: SourceDocument; pages: PageText[]; chunks: Chunk[] } | null = null;

function demo() {
  if (demoCache) return demoCache;
  const base = demoDocument();
  const { pages, chapters } = detectChapters(DEMO_PAGES.map((p) => ({ page: p.page, text: cleanText(p.text) })));
  const chunks = chunkPages(pages, {
    documentId: base.id,
    documentTitle: base.title,
    grade: base.grade,
    subject: base.subject,
    extractionMethod: base.extractionMethod,
  });
  demoCache = { doc: { ...base, chapters, chunkCount: chunks.length }, pages, chunks };
  return demoCache;
}

/* ------------------------------------------------------------------ helpers */

const MAX_PART_BYTES = 700_000; // stays under Firestore's 1 MiB document limit

export function splitParts<T>(items: T[], maxBytes = MAX_PART_BYTES): T[][] {
  const parts: T[][] = [];
  let current: T[] = [];
  let size = 2;
  for (const item of items) {
    const n = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (current.length && size + n > maxBytes) {
      parts.push(current);
      current = [];
      size = 2;
    }
    current.push(item);
    size += n;
  }
  if (current.length) parts.push(current);
  return parts;
}

async function writeParts(prefix: string, items: unknown[]): Promise<number> {
  const kv = getKV();
  const parts = splitParts(items);
  await Promise.all(parts.map((p, i) => kv.set(`${prefix}:${i}`, p)));
  return parts.length;
}

async function readParts<T>(prefix: string, count: number): Promise<T[]> {
  const kv = getKV();
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => kv.get<T[]>(`${prefix}:${i}`)));
  return parts.flatMap((p) => p ?? []);
}

/* ------------------------------------------------------------------ indexes */

// `idx:<kind>:<owner>:<id>` entries let a list read only its own records, never the whole database.

async function readIndexed<T>(index: string, prefix: string): Promise<T[]> {
  const kv = getKV();
  const keys = await kv.keys(index);
  const found = await Promise.all(keys.map((k) => kv.get<T>(`${prefix}${k.slice(index.length)}`)));
  return found.filter(Boolean) as T[];
}

/* ---------------------------------------------------------------- documents */

/** The demo reader, then what this user uploaded or added from the library, newest first. */
export async function listDocumentsFor(userId: string): Promise<SourceDocument[]> {
  const docs = await readIndexed<SourceDocument>(`idx:doc:${userId}:`, "doc:");
  return [demo().doc, ...docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt))];
}

export async function addToSources(userId: string, documentId: string): Promise<void> {
  await getKV().set(`idx:doc:${userId}:${documentId}`, 1);
}

export async function getDocument(id: string): Promise<SourceDocument | null> {
  if (id === DEMO_DOC_ID) return demo().doc;
  return getKV().get<SourceDocument>(`doc:${id}`);
}

export async function saveDocument(doc: SourceDocument): Promise<void> {
  if (doc.isDemo) throw new Error("The demo document is read-only");
  await getKV().set(`doc:${doc.id}`, { ...doc, updatedAt: new Date().toISOString() });
  if (doc.ownerId) await addToSources(doc.ownerId, doc.id);
}

export async function savePagesAndChunks(doc: SourceDocument, pages: PageText[], chunks: Chunk[]) {
  const [pageParts, chunkParts] = await Promise.all([writeParts(`pages:${doc.id}`, pages), writeParts(`chunks:${doc.id}`, chunks)]);
  return { pages: pageParts, chunks: chunkParts };
}

/** Library text is cleaned again on the way out, so chapters saved earlier get later fixes too. */
function tidy<T extends { text: string }>(doc: SourceDocument, items: T[]): T[] {
  return doc.id.startsWith("lib-") ? items.map((i) => ({ ...i, text: cleanChapterText(i.text) })) : items;
}

export async function getPages(doc: SourceDocument): Promise<PageText[]> {
  if (doc.isDemo) return demo().pages;
  return tidy(doc, await readParts<PageText>(`pages:${doc.id}`, doc.parts.pages));
}

const chunkCache = new Map<string, { stamp: string; chunks: Chunk[] }>();

export async function getChunks(doc: SourceDocument): Promise<Chunk[]> {
  if (doc.isDemo) return demo().chunks;
  const hit = chunkCache.get(doc.id);
  if (hit && hit.stamp === doc.updatedAt) return hit.chunks;
  const chunks = tidy(doc, await readParts<Chunk>(`chunks:${doc.id}`, doc.parts.chunks));
  chunkCache.set(doc.id, { stamp: doc.updatedAt, chunks });
  return chunks;
}

export async function deleteDocument(doc: SourceDocument): Promise<void> {
  if (doc.isDemo) throw new Error("The demo document is built in and cannot be deleted");
  const kv = getKV();
  const keys = [
    `doc:${doc.id}`,
    ...(doc.ownerId ? [`idx:doc:${doc.ownerId}:${doc.id}`] : []),
    ...Array.from({ length: doc.parts.pages }, (_, i) => `pages:${doc.id}:${i}`),
    ...Array.from({ length: doc.parts.chunks }, (_, i) => `chunks:${doc.id}:${i}`),
  ];
  await kv.del([...keys, ...(await kv.keys(`study:${doc.id}:`))]); // notes made from it go too
  chunkCache.delete(doc.id);
}

/* ------------------------------------------------------------------ quizzes */

export async function saveQuiz(quiz: Quiz): Promise<Quiz> {
  const next = { ...quiz, updatedAt: new Date().toISOString() };
  await getKV().set(`quiz:${quiz.id}`, next);
  if (quiz.ownerId) await getKV().set(`idx:quiz:${quiz.ownerId}:${quiz.id}`, 1);
  return next;
}

export async function getQuiz(id: string): Promise<Quiz | null> {
  return getKV().get<Quiz>(`quiz:${id}`);
}

export async function listQuizzesFor(userId: string): Promise<Quiz[]> {
  const quizzes = await readIndexed<Quiz>(`idx:quiz:${userId}:`, "quiz:");
  return quizzes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteQuiz(id: string): Promise<void> {
  const owner = (await getQuiz(id))?.ownerId;
  await getKV().del([`quiz:${id}`, ...(owner ? [`idx:quiz:${owner}:${id}`] : [])]);
}

/* ----------------------------------------------------------------- attempts */

export async function saveAttempt(attempt: Attempt): Promise<void> {
  await getKV().set(`attempt:${attempt.id}`, attempt);
  if (attempt.ownerId) await getKV().set(`idx:taken:${attempt.ownerId}:${attempt.id}`, 1);
  // Only finished attempts are ever listed.
  if (attempt.submittedAt) await getKV().set(`idx:attempt:${attempt.quizId}:${attempt.id}`, 1);
}

export async function getAttempt(id: string): Promise<Attempt | null> {
  return getKV().get<Attempt>(`attempt:${id}`);
}

/** Submitted attempts on one quiz, newest first. */
export async function listAttemptsFor(quizId: string): Promise<Attempt[]> {
  const attempts = await readIndexed<Attempt>(`idx:attempt:${quizId}:`, "attempt:");
  return attempts.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/* ----------------------------------------------------------------- accounts */

async function deleteAttempt(id: string) {
  const attempt = await getAttempt(id);
  await getKV().del([
    `attempt:${id}`,
    ...(attempt ? [`idx:attempt:${attempt.quizId}:${id}`] : []),
    ...(attempt?.ownerId ? [`idx:taken:${attempt.ownerId}:${id}`] : []),
  ]);
}

/**
 * Removes what a user created: uploads, quizzes (with everyone's attempts on them, which can't be shown without the quiz),
 * their own answers to other people's quizzes, and their list of sources. Shared library chapters stay.
 */
export async function deleteUserData(userId: string): Promise<void> {
  const kv = getKV();
  const idsIn = async (prefix: string) => (await kv.keys(prefix)).map((k) => k.slice(prefix.length));
  for (const id of await idsIn(`idx:quiz:${userId}:`)) {
    for (const attemptId of await idsIn(`idx:attempt:${id}:`)) await deleteAttempt(attemptId);
    await deleteQuiz(id);
  }
  for (const id of await idsIn(`idx:taken:${userId}:`)) await deleteAttempt(id);
  for (const doc of await listDocumentsFor(userId)) if (doc.ownerId === userId) await deleteDocument(doc);
  await kv.del(await kv.keys(`idx:doc:${userId}:`));
}
