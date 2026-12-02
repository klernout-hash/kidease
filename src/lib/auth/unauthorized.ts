/** The server's expected "not signed in" answer (UnauthorizedError, 401). Pure. */
export function isUnauthorizedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return String(error ?? "").trim() === "Unauthorized";
  const e = error as { name?: unknown; message?: unknown; status?: unknown; statusCode?: unknown };
  if (e.name === "UnauthorizedError") return true;
  if (e.status === 401 || e.statusCode === 401) return true;
  return String(e.message ?? "").trim() === "Unauthorized";
}
