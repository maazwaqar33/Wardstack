import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const packages = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;
const licenses = new Map();
for (const [path, entry] of Object.entries(packages)) {
  if (!path || entry.dev) continue;
  const file = readdirSync(path).find((name) =>
    /^license(\.(txt|md))?$/i.test(name),
  );
  if (!file) throw Error("Review missing license for " + path);
  const text = readFileSync(join(path, file), "utf8")
    .replace(/\r/g, "")
    .replace(/[ \t]+$/gm, "")
    .trim();
  if (!licenses.has(text)) licenses.set(text, []);
  licenses
    .get(text)
    .push(path.replace("node_modules/", "") + "@" + entry.version);
}
const notices = [...licenses]
  .map(([text, names]) => names.join("\n") + "\n\n" + text)
  .join("\n\n---------------------------------------\n\n");
writeFileSync("dist/THIRD_PARTY_NOTICES.txt", notices + "\n");
writeFileSync("dist/LICENSE", readFileSync("../../LICENSE"));
