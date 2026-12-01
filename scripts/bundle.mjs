// Bündelt App + Workspace-Pakete (@liverylab/*, TS-Quellen) zu einer ESM-Datei.
// Alle anderen npm-Abhängigkeiten bleiben extern (werden im Docker-Image installiert).
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import path from "node:path";

const [entry, outfile] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const pkgs = ["apps/api", "apps/bot", "packages/database", "packages/shared", "packages/security"];
const external = new Set();
for (const p of pkgs) {
  const j = JSON.parse(readFileSync(path.join(root, p, "package.json"), "utf8"));
  for (const d of Object.keys(j.dependencies ?? {})) if (!d.startsWith("@liverylab/")) { external.add(d); external.add(d + "/*"); }
}
external.add("@prisma/client/*");
await build({
  entryPoints: [entry], outfile, bundle: true, platform: "node", target: "node22", format: "esm", sourcemap: true,
  external: [...external],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "warning",
});
console.log(`gebündelt: ${outfile}`);
