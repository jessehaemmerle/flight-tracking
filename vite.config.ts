import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

const cesiumBuild = "node_modules/cesium/Build/Cesium";

// GitHub Pages serves the site from /<repo>/, a relative base keeps every
// asset path working there, on a custom domain and in `vite preview`.
export default defineConfig({
  base: "./",
  plugins: [
    viteStaticCopy({
      targets: ["Workers", "ThirdParty", "Assets", "Widgets"].map((dir) => ({
        src: `${cesiumBuild}/${dir}`,
        dest: "cesium",
        // Keep "Assets/…", "Workers/…" but drop node_modules/cesium/Build/Cesium.
        rename: { stripBase: 4 },
      })),
    }),
  ],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 6000,
    sourcemap: false,
  },
});
