import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import base from "./vite.config";

export default defineConfig({
    ...base,
    build: {
        ...base.build,
        outDir: "dist-diwan",
        lib: {
            entry: fileURLToPath(new URL("./DiwanJournal.ts", import.meta.url)),
            formats: ["es"],
            fileName: () => "r2-journal.js",
        },
        rollupOptions: { external: ["crypto"], output: { inlineDynamicImports: true } },
    },
});
