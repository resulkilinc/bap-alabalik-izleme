import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // @bap/shared kaynak olarak paketlenir; diğer bağımlılıklar node_modules'tan yüklenir
  noExternal: ["@bap/shared"],
});
