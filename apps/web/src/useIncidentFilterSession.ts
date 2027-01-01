import { useEffect, useState } from "react";
import type { IncidentFilter } from "./IncidentSearch";

export type OwnerScope = {
  active?: boolean;
  operator?: string;
  workspace?: string;
  location?: string;
  owner_revision?: string;
  owner_remaining_ms?: number;
};

type Session = {
  key: string;
  until: number;
  filters: IncidentFilter[];
};

function ownerKey(scope: OwnerScope) {
  if (
    scope.active &&
    !scope.operator &&
    scope.workspace &&
    scope.location &&
    scope.owner_revision
  )
    return [scope.workspace, scope.location, scope.owner_revision].join("/");
}

// Keep shortcuts above the incident screen so navigating through the console
// preserves them. No browser storage or client-side session credential is used.
export function useIncidentFilterSession() {
  const [session, setSession] = useState<Session>();
  function sync(scope: OwnerScope, started: number) {
    const key = ownerKey(scope);
    const remaining = scope.owner_remaining_ms;
    if (
      !key ||
      typeof remaining !== "number" ||
      !Number.isSafeInteger(remaining) ||
      remaining <= 0
    ) {
      setSession(undefined);
      return;
    }
    const until = started + remaining;
    setSession((previous) => ({
      key,
      until,
      filters:
        previous?.key === key && previous.until > started
          ? previous.filters
          : [],
    }));
  }

  const key = session?.key;
  const until = session?.until;
  const hasSaved = !!session?.filters.length;
  useEffect(() => {
    if (!key || !until) return;
    const controller = new AbortController();
    const clear = () =>
      setSession((current) =>
        current?.key === key && current.until === until ? undefined : current,
      );
    const timer = window.setTimeout(clear, Math.max(0, until - Date.now()));
    // A different tab may have signed out or replaced the owner's session.
    const recheck = async () => {
      if (document.hidden) return;
      if (Date.now() >= until) return clear();
      try {
        const response = await fetch("/state", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || ownerKey(await response.json()) !== key) clear();
      } catch {
        if (!controller.signal.aborted) clear();
      }
    };
    if (hasSaved) document.addEventListener("visibilitychange", recheck);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [key, until, hasSaved]);

  return {
    sync,
    clear: () => setSession(undefined),
    shortcuts: session && {
      filters: session.filters,
      update(filters: IncidentFilter[]) {
        const now = Date.now();
        setSession((current) =>
          current && current.key === session.key && current.until > now
            ? { ...current, filters }
            : current,
        );
      },
    },
  };
}
