// Build on a clean checkout with the locked web bundle already compiled.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  readdirSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
if (process.argv.length !== 3) throw Error("Specify a new staging directory");
const root = resolve(process.argv[2]);
const bin = join(root, "bin");
const web = join(root, "web");
mkdirSync(root);
mkdirSync(bin);
mkdirSync(web);
mkdirSync(join(web, "assets"));
const go = (...args) =>
  execFileSync("go", args, {
    encoding: "utf8",
    env: {
      ...process.env,
      CGO_ENABLED: "0",
      GOOS: "linux",
      GOARCH: "amd64",
      GOAMD64: "v1",
      GOWORK: "off",
      GOTOOLCHAIN: "local",
    },
  }).trim();
const targets = [
  "access",
  "control-plane",
  "agent",
  "detect",
  "notify",
  "delivery-alert",
  "archive",
  "migrate",
  "coverage",
  "enroll",
].map((name) => "./cmd/" + name);
go("mod", "verify");
go(
  "build",
  "-mod=readonly",
  "-trimpath",
  "-buildvcs=false",
  "-o",
  bin,
  ...targets,
);

const modules = go(
  "list",
  "-deps",
  "-mod=readonly",
  "-f",
  "{{with .Module}}{{if not .Main}}{{.Path}}@{{.Version}}|{{.Dir}}{{end}}{{end}}",
  ...targets,
);
const licenses = [];
function notice(label, dir) {
  const files = readdirSync(dir).filter((n) =>
    /^(license(\.md|\.txt)?|notice|patents)$/i.test(n),
  );
  if (!files.some((n) => /^license/i.test(n)))
    throw Error("Missing license for " + label);
  licenses.push(label, ...files.map((n) => readFileSync(join(dir, n), "utf8")));
}
notice(go("version"), go("env", "GOROOT"));
for (const line of [...new Set(modules.split(/\r?\n/))]
  .filter(Boolean)
  .sort()) {
  const [name, dir] = line.split("|");
  notice(name, dir);
}
writeFileSync(join(root, "GO_NOTICES.txt"), licenses.join("\n\n") + "\n");

// Copy only the owner entry and its hashed assets. Never stage the sample
// entry, configuration, source maps or a developer's entire dist directory.
const dist = "apps/web/dist";
function copy(file) {
  const src = join(dist, file);
  if (!lstatSync(src).isFile()) throw Error("Expected regular build asset");
  copyFileSync(src, join(web, file));
}
for (const name of [
  "access.html",
  "mark.svg",
  "LICENSE",
  "THIRD_PARTY_NOTICES.txt",
])
  copy(name);
const page = readFileSync(join(web, "access.html"), "utf8");
const assets = [
  ...page.matchAll(/(?:src|href)="\/(assets\/[a-zA-Z0-9_-]+\.(?:js|css))"/g),
].map((m) => m[1]);
if (
  !assets.some((a) => a.endsWith(".js")) ||
  !assets.some((a) => a.endsWith(".css"))
)
  throw Error("Missing owner web bundle");
for (const asset of assets) copy(asset);
for (const name of readdirSync(join(dist, "assets")))
  if (/^[a-zA-Z0-9_-]+\.woff2$/.test(name)) copy("assets/" + name);
console.log("Linux amd64 stage complete");
