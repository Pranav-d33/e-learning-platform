import "server-only";

/** Logs a server error and, if ERROR_WEBHOOK_URL is set (Slack or Discord), sends a short alert. Never throws. */
export async function reportError(error: unknown, where: string): Promise<void> {
  console.error(`[${where}]`, error);
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  // Only the first line, with email addresses removed: alerts must not carry anyone's data.
  const first = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).split("\n")[0];
  const text = `Error in ${where} — ${first.replace(/[^\s@]+@[^\s@]+/g, "[email]").slice(0, 300)}`;
  try {
    // Slack reads "text", Discord reads "content".
    await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(3000) });
  } catch {
    /* an alerting outage must not make the original failure worse */
  }
}
