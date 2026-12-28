import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";
import mkcert from "vite-plugin-mkcert";
import { VitePWA } from "vite-plugin-pwa";
import vueDevTools from "vite-plugin-vue-devtools";
import { appAliases } from "./scripts/aliases";
import { platformIconManifest } from "./scripts/platformIconManifest";
import { playerIsolationHeaders } from "./scripts/playerIsolationHeaders";
import { precompress } from "./scripts/precompress";
import { previewAssets } from "./scripts/previewAssets";
import { trimMdiIcons } from "./scripts/trimMdiIcons";

/**
 * rommking: lists the build's own bundles (JS, CSS, fonts, images under
 * assets/) for the offline worker. Fills the array handed to VitePWA's
 * injectManifest before its closeBundle hook writes the list into sw.js.
 *
 * @param {{ url: string, revision: string | null }[]} entries
 * @returns {import("vite").Plugin}
 */
function offlineShellEntries(entries) {
  return {
    name: "rommking:offline-shell-entries",
    apply: "build",
    writeBundle(_options, bundle) {
      entries.length = 0;
      for (const fileName of Object.keys(bundle)) {
        // Content-hashed names: the name is the revision.
        if (
          /^assets\/[^/]+\.(js|css|woff2?|ttf|svg|png|webp)$/.test(fileName)
        ) {
          entries.push({ url: fileName, revision: null });
        }
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load ENV variables from the parent directory and the current directory.
  const envPrefixes = ["VITE", "DEV"];
  const env = {
    ...loadEnv(mode, "../", envPrefixes),
    ...loadEnv(mode, "./", envPrefixes),
  };

  /** @type {{ url: string, revision: string | null }[]} */
  const shellEntries = [];

  const backendPort = env.DEV_PORT ?? "5000";
  const httpsMode = env.DEV_HTTPS === "true";
  const pwaDevEnabled = env.DEV_PWA === "true";
  const vueDevtoolsEnabled = env.DEV_VUE_DEVTOOLS === "true";

  const proxyTarget = env.DEV_PROXY_TARGET || `http://127.0.0.1:${backendPort}`;
  const remote = Boolean(env.DEV_PROXY_TARGET);
  const upstream = {
    target: proxyTarget,
    changeOrigin: remote,
    secure: remote,
  };
  const proxy = {
    "/api": upstream,
    "^/(?:ws|netplay)": { ...upstream, ws: true },
    "/openapi.json": upstream,
    // The EasyRPG web player fetches each game file from games/<rom id>-<user id>/ beside itself.
    "^/assets/easyrpg/games/": {
      ...upstream,
      rewrite: (/** @type {string} */ path) =>
        path.replace(
          /^\/assets\/easyrpg\/games\/(\d+)-\d+\//,
          "/api/roms/$1/easyrpg/",
        ),
    },
    // Local dev serves covers from the frontend/assets symlink.
    ...(remote ? { "/assets/romm": upstream } : {}),
  };

  return {
    build: {
      // AudioWorklet.addModule is only dependable with a real URL, and Vite
      // inlines any asset under 4KB as a data: URI, so keep the worklet out.
      assetsInlineLimit: (filePath) =>
        filePath.endsWith("pico8AudioWorklet.js") ? false : undefined,
    },
    plugins: [
      vue(),
      VitePWA({
        injectRegister: null,
        useCredentials: true,
        // rommking: our own worker (src/sw.ts) for offline play. It lists only
        // the page and the app's own bundles; emulators and games are kept
        // only when a game is downloaded for offline.
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        injectManifest: {
          // Workbox's glob finds nothing under Node 26 (glob 11), so only the
          // literal index.html comes from it; offlineShellEntries() adds the
          // app's bundles from the build itself.
          globPatterns: ["index.html"],
          additionalManifestEntries: shellEntries,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        },
        manifest: {
          name: "RomKing",
          short_name: "RomKing",
          theme_color: "#2a0145",
          background_color: "#2a0145",
          // The artwork is full-bleed with the logo inside the safe zone, so
          // the same files serve as the launcher's maskable icon.
          icons: [192, 512].flatMap((size) =>
            ["any", "maskable"].map((purpose) => ({
              src: `/android-chrome-${size}x${size}.png`,
              sizes: `${size}x${size}`,
              type: "image/png",
              purpose,
            })),
          ),
        },
        devOptions: {
          enabled: pwaDevEnabled,
          type: "module",
        },
      }),
      offlineShellEntries(shellEntries),
      precompress(),
      playerIsolationHeaders(),
      previewAssets(),
      platformIconManifest(),
      trimMdiIcons(),
      vueDevtoolsEnabled && vueDevTools(),
      httpsMode &&
        mkcert({
          savePath: "/app/.vite-plugin-mkcert",
          hosts: ["localhost", "127.0.0.1", "romm.dev"],
        }),
    ],
    // Prefixes dev too, not just the build's minify path. Never hand-write a
    // `-webkit-` twin: Lightning CSS keeps only the last of the pair.
    css: {
      transformer: "lightningcss",
      devSourcemap: true,
    },
    define: {
      "process.env": {},
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: true,
    },
    resolve: {
      alias: appAliases,
      extensions: [".js", ".json", ".jsx", ".mjs", ".ts", ".tsx", ".vue"],
    },
    server: {
      watch: {
        // Never crawl the served library resources: this path is a symlink
        // into the user's library (covers, screenshots) and can hold hundreds
        // of thousands of files, which OOMs the dev server's file watcher.
        ignored: [
          "**/assets/romm/resources/**",
          "**/assets/romm/resources",
          "**/assets/emulatorjs/**",
          "**/assets/ruffle/**",
          "**/assets/jsdos/**",
          "**/assets/pico8/**",
          "**/assets/gme/**",
          "**/assets/easyrpg/**",
          "**/assets/parchment/**",
        ],
      },
      proxy,
      port: httpsMode ? 8443 : 3000,
      strictPort: true,
      allowedHosts: ["localhost", "127.0.0.1", "romm.dev"],
      ...(httpsMode
        ? {
            https: {
              cert: "/app/.vite-plugin-mkcert/dev.pem",
              key: "/app/.vite-plugin-mkcert/dev-key.pem",
            },
          }
        : {}),
    },
    preview: {
      port: 4173,
      strictPort: true,
      proxy,
    },
  };
});
