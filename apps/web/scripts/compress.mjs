import { readdir, readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import { join } from "node:path";
for (const file of await readdir("dist", { recursive: true })) {
  if (!/\.(css|js|svg|html)$/.test(file)) continue;
  const path = join("dist", file);
  const raw = await readFile(path);
  const br = brotliCompressSync(raw);
  if (!brotliDecompressSync(br).equals(raw))
    throw Error("Compression mismatch");
  await writeFile(path + ".br", br);
}
