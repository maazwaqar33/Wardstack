import type { diagnostics } from "./diagnostics.ts";
import type { continuousProfile } from "./requestProfile.ts";
import type { ProfileScope } from "./profileComparison.ts";

type Report = ReturnType<typeof diagnostics>;
type WindowCounts = ReturnType<
  NonNullable<ReturnType<typeof continuousProfile>>["counts"]
>;
export type ProfileWindow = Pick<Report, "project" | "environment"> &
  Omit<ProfileScope, "mode"> & {
    release: string;
    at: number;
    counts: WindowCounts;
  };

// Count only closed windows that contributed to this exact comparison.
// The host supplies one final snapshot per window, never cumulative updates.
export function samplingCoverage(
  report: Report,
  scope: ProfileScope,
  release: string,
  samples: number,
  windows: readonly ProfileWindow[],
) {
  if (scope.mode !== "continuous" || windows.length > 1024) return null;
  let attempts = 0,
    published = 0,
    rejected = 0,
    discarded = 0,
    omitted = 0,
    sampleTimeMs = 0;
  const seen = new Set<number>();
  for (const w of windows) {
    if (
      w.project !== report.project ||
      w.environment !== report.environment ||
      w.runtime !== scope.runtime ||
      w.operation !== scope.operation ||
      w.release !== release ||
      w.at < report.from ||
      w.at >= report.to
    )
      continue;
    const c = w.counts;
    if (
      !Number.isSafeInteger(w.at) ||
      seen.has(w.at) ||
      !c ||
      c.mode !== "continuous" ||
      !c.reason ||
      c.buffered !== 0 ||
      !c.omitted
    )
      return null;
    seen.add(w.at);
    const skipped = [
      c.omitted.access,
      c.omitted.invalid,
      c.omitted.interval,
      c.omitted.capacity,
    ];
    if (
      ![...skipped, c.sampled, c.published, c.rejected, c.discarded].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 1e9,
      ) ||
      c.sampled > 4096 ||
      c.sampled !== c.published + c.rejected + c.discarded ||
      !Number.isFinite(c.sampleTimeMs) ||
      c.sampleTimeMs < 0 ||
      c.sampleTimeMs > 60000
    )
      return null;
    const total = skipped.reduce((a, b) => a + b, 0);
    attempts += c.sampled + total;
    omitted += total;
    rejected += c.rejected;
    published += c.published;
    discarded += c.discarded;
    sampleTimeMs += c.sampleTimeMs;
  }
  if (!seen.size || !attempts || published !== samples) return null;
  return {
    windows: seen.size,
    attempts,
    published,
    rejected,
    discarded,
    omitted,
    sampleTimeMs,
    coverage: published / attempts,
  };
}
