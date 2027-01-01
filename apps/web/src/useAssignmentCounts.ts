import { useEffect, useMemo, useState } from "react";
import { readOperators } from "./OperatorDirectory";

type Totals = {
  unassigned: number;
  inactive: number;
  operators: Record<string, number>;
};

type Options = {
  request: { query: string; revision: number };
  names: string[] | null;
  counts: Map<string, number> | null;
};

const validName = (name: string) =>
  typeof name === "string" && /^[a-z0-9][a-z0-9._-]{2,63}$/.test(name);

function parseTotals(data: Totals) {
  if (
    !data.operators ||
    typeof data.operators !== "object" ||
    Array.isArray(data.operators)
  )
    throw Error();
  const names = Object.keys(data.operators).sort();
  if (names.length > 100 || !names.every(validName)) throw Error();
  const counts = new Map<string, number>([
    ["unassigned", data.unassigned],
    ["inactive", data.inactive],
  ]);
  for (const name of names) counts.set("@" + name, data.operators[name]);
  let total = 0;
  for (const count of counts.values()) {
    if (!Number.isSafeInteger(count) || count < 0) throw Error();
    total += count;
  }
  if (!Number.isSafeInteger(total)) throw Error();
  counts.set("", total);
  return { names, counts };
}

// Count requests are independent of list pagination and the selected operator.
// A slow or unavailable aggregate must never prevent reviewing incidents.
export function useAssignmentCounts(
  query: string,
  revision: number,
  expired: () => void,
) {
  const [options, setOptions] = useState<Options>();
  // Returning to an earlier search must not bring back its old totals.
  const request = useMemo(() => ({ query, revision }), [query, revision]);
  useEffect(() => {
    if (!request.query) {
      setOptions(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const res = await fetch(
          "/v1/incidents?counts=assignment&" + request.query,
          {
            cache: "no-store",
            signal,
          },
        );
        if (signal.aborted) return;
        if (res.status === 403) {
          expired();
          return;
        }
        if (!res.ok) throw Error();
        const totals = parseTotals(await res.json());
        if (!signal.aborted) setOptions({ request, ...totals });
      } catch {
        if (signal.aborted) return;
        // Keep the existing operator filter available without inventing zeroes.
        let names: string[] | null = null;
        try {
          const entries = await readOperators(signal, expired);
          if (!entries || signal.aborted) return;
          const eligible = entries
            .filter(
              (entry) => entry.registered_at && entry.assignments === true,
            )
            .map((entry) => entry.name);
          if (eligible.every(validName)) names = eligible;
        } catch {
          // The built-in filters still work when the directory is unavailable.
        }
        if (!signal.aborted) setOptions({ request, names, counts: null });
      }
    }
    const timer = window.setTimeout(load, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request, expired]);

  return {
    names: options?.names,
    counts: options?.request === request ? options.counts : undefined,
  };
}
