import type { Instrumentation } from "next";

/** Errors from pages and anything else the API wrapper didn't catch. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  const { reportError } = await import("@/lib/server/report");
  await reportError(error, `${context.routeType} ${context.routePath}`);
};
