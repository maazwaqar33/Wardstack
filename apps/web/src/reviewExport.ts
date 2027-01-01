import { maxSize, validAlias, type Scope } from "./grants";

export type ReportScope = Scope & { source: string };
export function reject(): never {
  throw Error("Invalid review export");
}
export function instant(value: string) {
  if (
    !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value.replace("Z", ".000Z")
  )
    reject();
  return value;
}
export function alias(value: string) {
  if (!validAlias(value)) reject();
  return value;
}
export function optional(value: string) {
  return value === "-" ? null : alias(value);
}
export function code<const T extends readonly string[]>(
  value: string,
  allowed: T,
): T[number] {
  if (!allowed.includes(value)) reject();
  return value;
}
export function numberField(value: string, max = 1000000000) {
  if (!/^(0|[1-9]\d{0,9})$/.test(value) || Number(value) > max) reject();
  return Number(value);
}
export function readReport(text: string, scope: ReportScope, format: string) {
  if (!text || text.length > maxSize || !/^[a-zA-Z0-9,:.\r\n-]+$/.test(text))
    reject();
  const lines = text.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  const [
    version,
    workspace,
    location,
    source,
    from,
    to,
    coverage,
    count,
    ...fields
  ] = lines.shift()!.split(",");
  if (
    version !== format ||
    alias(workspace) !== scope.workspace ||
    alias(location) !== scope.location ||
    alias(source) !== scope.source ||
    instant(from) > instant(to) ||
    count !== String(lines.length) ||
    lines.length > 5000
  )
    reject();
  const partial = code(coverage, ["complete", "partial"]) === "partial";
  return { source, from, to, partial, fields, lines };
}
export function inRange(at: string, period: { from: string; to: string }) {
  if (instant(at) < period.from || at > period.to) reject();
  return at;
}
