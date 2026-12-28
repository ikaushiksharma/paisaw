/** The server answered and said no. Any other failure means it couldn't be reached. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** What to tell someone when a call failed. */
export function explain(error: unknown): string {
  if (error instanceof ApiError) return error.status >= 500 ? 'The server had a problem.' : error.message;
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'The server is taking too long.';
  return 'Can’t reach the server.';
}

/** The login is in a cookie, which the browser sends along by itself. */
export async function callApi<Result>(path: string, body?: unknown, method = 'POST'): Promise<Result> {
  const response = await fetch(path, {
    ...(body !== undefined && {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error ?? 'Something went wrong. Try again.');
  return data as Result;
}
