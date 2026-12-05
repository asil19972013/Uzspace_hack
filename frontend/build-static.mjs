// Fallback production build without Vite (for machines where Vite's native
// Rollup binary is unavailable). Normal build: `npm run build` (Vite).
//   node build-static.mjs [path/to/esbuild/lib/main.js]
// Output: ../dashboard (same layout as the Vite build).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const esbuildPath = process.argv[2] ?? "esbuild";
const { build } = await import(esbuildPath);
const here = resolve(".");
const out = resolve("../dashboard");
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/assets`, { recursive: true });

// 1) Tailwind: globals.css -> compiled CSS
execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-c", "tailwind.config.js", "-i", "src/styles/globals.css", "-o", "/tmp/tw.css", "--minify"], { stdio: "inherit" });
const tw = readFileSync("/tmp/tw.css", "utf8");

// 2) esbuild bundle; globals.css is replaced by the compiled Tailwind output
const tailwindPlugin = {
  name: "tailwind-globals",
  setup(b) {
    b.onLoad({ filter: /styles[\\/]globals\.css$/ }, () => ({ contents: tw, loader: "css" }));
  },
};
const r = await build({
  absWorkingDir: here, entryPoints: ["src/main.tsx"], bundle: true, minify: true, format: "esm",
  outdir: `${out}/assets`, jsx: "automatic", target: "es2020", entryNames: "[name]-[hash]", metafile: true,
  define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' }, plugins: [tailwindPlugin], logLevel: "warning",
});
const files = Object.keys(r.metafile.outputs).map((f) => f.split("/").pop());
const js = files.find((f) => f.endsWith(".js"));
const css = files.find((f) => f.endsWith(".css"));

// 3) index.html with the hashed assets
let html = readFileSync("index.html", "utf8").replace('<script type="module" src="/src/main.tsx"></script>', `<script type="module" src="./assets/${js}"></script>`);
html = html.replace("</head>", `  <link rel="stylesheet" href="./assets/${css}" />\n  </head>`);
writeFileSync(`${out}/index.html`, html);
for (const f of readdirSync("public")) copyFileSync(`public/${f}`, `${out}/${f}`);
console.log(`dashboard built -> ${out} (${js}, ${css})`);
