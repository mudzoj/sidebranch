// Bundles the extension into dist/. With --test, builds dist-test/, which talks
// to a local stand-in for the Anthropic API instead of the real one.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const test = process.argv.includes("--test");
const out = test ? "dist-test" : "dist";
const TEST_API = "http://localhost:8787";

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp("static", out, { recursive: true });

const manifest = JSON.parse(await readFile("static/manifest.json", "utf8"));
manifest.version = JSON.parse(await readFile("package.json", "utf8")).version;
if (test) manifest.host_permissions.push(TEST_API + "/*");
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));

await build({
  entryPoints: { background: "src/background.js", content: "src/content.js", options: "src/options.js" },
  outdir: out,
  bundle: true,
  format: "iife",
  target: "chrome120",
  minify: !test,
  charset: "ascii", // Chrome rejects content scripts containing some Unicode noncharacters
  loader: { ".css": "text" },
  legalComments: "eof",
  define: { __API_BASE__: JSON.stringify(test ? TEST_API : "https://api.anthropic.com") },
});
console.log(`Built ${out}/`);
