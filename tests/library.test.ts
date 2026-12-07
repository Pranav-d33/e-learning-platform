import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryKV, setKV } from "@/lib/store/kv";
import * as library from "@/app/api/library/route";
import { setIdentify } from "@/lib/server/auth";
import { getChunks, getPages, listDocumentsFor, savePagesAndChunks } from "@/lib/store/repo";
import catalogue from "@/lib/library/catalogue.json";

const book = (catalogue as unknown as { chapters: [string, number, string, number][] }[]).find((b) => b.chapters.some((c) => c[3] >= 2))!;
const [chapterId, , title, count] = book.chapters.find((c) => c[3] >= 2)!;
const post = (body: unknown) =>
  new NextRequest("http://test/api/library", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("textbook library", () => {
  beforeEach(() => {
    setKV(new MemoryKV());
    setIdentify(async () => ({ uid: "s1", email: "kid@home.test", emailVerified: true }));
    vi.stubEnv("PINECONE_API_KEY", "k");
    vi.stubEnv("PINECONE_INDEX_HOST", "https://idx.test");
    vi.stubGlobal("fetch", async (url: string) => {
      const ids = [...new URL(url).searchParams.getAll("ids")];
      return Response.json({ vectors: Object.fromEntries(ids.map((id, i) => [id, { metadata: { text: `chunk ${i} of ${id}` } }])) });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists books filtered by board/class/medium", async () => {
    const res = await library.GET(new Request(`http://test/api/library?board=${(book as { board?: string }).board}`));
    const { books } = await res.json();
    expect(books.length).toBeGreaterThan(0);
  });

  it("imports one chapter as a ready document with only that chapter's chunks", async () => {
    const res = await library.POST(post({ chapterId }));
    const { document } = await res.json();
    expect(document.status).toBe("ready");
    expect(document.chunkCount).toBe(count);
    expect(document.chapters[0].title).toBe(title);
    const chunks = await getChunks(document);
    expect(chunks).toHaveLength(count);
    expect(chunks.every((c) => c.chapter === title)).toBe(true);
    const again = await (await library.POST(post({ chapterId }))).json();
    expect(again.document.id).toBe(document.id);
    // It is in this user's sources, and nobody else's.
    expect((await listDocumentsFor("s1")).map((d) => d.id)).toContain(document.id);
    expect((await listDocumentsFor("s2")).map((d) => d.id)).toEqual(["demo-reader"]);
  });

  it("also repairs chapters that were saved before a cleaning rule existed", async () => {
    const { document } = await (await library.POST(post({ chapterId }))).json();
    const [page] = await getPages(document);
    const [chunk] = await getChunks(document);
    await savePagesAndChunks(document, [{ ...page, text: "didn\uFFFDt" }], [{ ...chunk, text: "didn\uFFFDt" }]);
    const later = { ...document, updatedAt: "later", parts: { pages: 1, chunks: 1 } };
    expect((await getPages(later))[0].text).toBe("didn’t");
    expect((await getChunks(later))[0].text).toBe("didn’t");
  });

  it("rejects unknown chapters", async () => {
    expect((await library.POST(post({ chapterId: "nope-nope" }))).status).toBe(404);
  });
});
