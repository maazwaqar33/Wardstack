import {
  capturePolicy,
  projectMonitor,
  type CapturePolicy,
  type TraceLink,
} from "./index.ts";

/** Explicit boundaries only. Never register window listeners or replace fetch. */
export function browserMonitor(
  config: CapturePolicy,
  sink: (line: string) => boolean,
) {
  const policy = capturePolicy(config);
  if (policy.runtime !== "browser" || typeof sink !== "function")
    throw Error("Invalid browser monitor");
  const app = projectMonitor(policy, sink);

  async function request<T extends { readonly status: number }>(
    operation: number,
    send: () => Promise<T>,
    trace?: string,
  ): Promise<T> {
    let response: T;
    try {
      response = await send();
    } catch (reason) {
      app.record(
        operation,
        { kind: "error", fault: "RequestFailed", frames: [] },
        trace,
      );
      throw reason;
    }
    // A nonstandard response may throw on property access. Diagnostics must
    // never replace a successful request or consume its response body.
    try {
      const status = response.status;
      if (Number.isInteger(status) && status >= 400 && status < 600) {
        app.record(
          operation,
          {
            kind: "error",
            fault: status < 500 ? "Http4xx" : "Http5xx",
            frames: [],
          },
          trace,
        );
      }
    } catch {
      // No usable status.
    }
    return response;
  }
  async function tracedRequest<T extends { readonly status: number }>(
    operation: number,
    send: (link: TraceLink | null) => Promise<T>,
    incoming?: TraceLink,
  ): Promise<T> {
    const timing = app.linkedSpan(operation, "http", incoming);
    try {
      return await request(
        operation,
        () => send(timing?.link() ?? null),
        timing?.trace,
      );
    } finally {
      timing?.finish();
    }
  }
  return { ...app, request, tracedRequest };
}
