import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// The dashboard reads the pipeline results straight from the repository
// (outputs/ and app/data/). In production it is built into ../dashboard and
// served from the repository root, so data paths are "../outputs/...".
// In dev, this middleware serves /outputs and /app/data from the repo root.
const REPO = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES: Record<string, string> = {
  ".json": "application/json", ".geojson": "application/json", ".csv": "text/csv",
  ".png": "image/png", ".jpg": "image/jpeg",
};
function repoData(): Plugin {
  return {
    name: "repo-data",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? "").split("?")[0]);
        if (!/^\/(outputs|app\/data|docs)\//.test(url)) return next();
        const file = join(REPO, url);
        if (!file.startsWith(REPO) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), repoData()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    outDir: "../dashboard",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("maplibre-gl")) return "maplibre";
          if (/recharts|d3-|victory-vendor/.test(id)) return "charts";
          return "vendor";
        },
      },
    },
  },
});
