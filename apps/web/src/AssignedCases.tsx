import { useEffect, useRef, useState } from "react";

const rules = {
  signal_gap: "Reporting gap",
  queue_backlog: "Queue backlog",
  access_denials: "Access denials",
};
const states = { open: "Open", investigating: "In review", blocked: "Blocked" };
type Item = {
  id: string;
  rule: keyof typeof rules;
  last_at: string;
  priority: number;
  state: keyof typeof states;
};
type Page = { operator: string; items: Item[]; more: boolean };

export function AssignedCases({
  operator,
  expired,
}: {
  operator: string;
  expired: () => void;
}) {
  const [page, setPage] = useState<Page>();
  const [cursors, move] = useState<string[]>([]);
  const [failed, fail] = useState(false);
  const callback = useRef(expired);
  useEffect(() => {
    callback.current = expired;
  }, [expired]);
  useEffect(() => {
    const cursor = cursors.at(-1);
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      if (document.hidden) {
        setPage(undefined);
        return;
      }
      controller = new AbortController();
      const signal = controller.signal;
      try {
        const response = await fetch(
          "/v1/assignments" +
            (cursor ? "?before=" + encodeURIComponent(cursor) : ""),
          { cache: "no-store", signal },
        );
        if (signal.aborted) return;
        if (response.status === 403) {
          setPage(undefined);
          callback.current();
          return;
        }
        if (!response.ok) throw Error();
        const result: Page = await response.json();
        if (signal.aborted) return;
        if (
          result.operator !== operator ||
          !Array.isArray(result.items) ||
          result.items.length > 20
        )
          throw Error();
        fail(false);
        setPage(result);
      } catch {
        if (!signal.aborted) {
          setPage(undefined);
          fail(true);
        }
      }
    }
    void load();
    const interval = window.setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", load);
    };
  }, [operator, cursors]);
  function change(ids: string[]) {
    fail(false);
    setPage(undefined);
    move(ids);
  }
  const last = page?.items.at(-1);
  return (
    <section className="assigned-list" aria-label="My active incidents">
      <div>
        <strong>Assigned to me</strong>
        <button type="button" onClick={() => change([])}>
          Refresh
        </button>
      </div>
      {failed ? (
        <small role="alert">Assignments unavailable. Refresh to retry.</small>
      ) : !page ? (
        <div
          className="skeleton"
          role="status"
          aria-label="Loading assignments"
        />
      ) : !page.items.length ? (
        <small>No active assignments on this page.</small>
      ) : (
        <ul>
          {page.items.map((item) => (
            <li key={item.id}>
              <strong>
                #{item.id} · {rules[item.rule]}
              </strong>
              <small>
                {states[item.state]} · {item.priority === 1 ? "High" : "Medium"}{" "}
                · {new Date(item.last_at).toLocaleString()}
              </small>
            </li>
          ))}
        </ul>
      )}
      <div>
        {cursors.length > 0 && (
          <button type="button" onClick={() => change(cursors.slice(0, -1))}>
            Previous
          </button>
        )}
        {page?.more && last && (
          <button type="button" onClick={() => change([...cursors, last.id])}>
            Next
          </button>
        )}
      </div>
    </section>
  );
}
