/**
 * Lightweight local HTTP dev server for SuperSlide decks.
 * Bundles deck JS on demand with esbuild and serves engine fonts + deck assets.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {
  bundleDeckJs,
  loadDeckConfig,
  renderDevHtml,
  ENGINE_FONTS_DIR,
} from "./bundle.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

export async function startDevServer(deckDir, { port = 4173, host = "127.0.0.1", minify = false } = {}) {
  const absDir = path.resolve(deckDir);
  const deckFontsDir = path.join(absDir, "fonts");
  const deckAssetsDir = path.join(absDir, "assets");

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}`);
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === "/" || pathname === "/index.html") {
        const cfg = await loadDeckConfig(absDir);
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" });
        res.end(renderDevHtml(cfg.title));
        return;
      }

      if (pathname === "/bundle.js") {
        const { code } = await bundleDeckJs(absDir, { minify });
        res.writeHead(200, { "Content-Type": MIME[".js"], "Cache-Control": "no-store" });
        res.end(code);
        return;
      }

      if (pathname.startsWith("/fonts/")) {
        const rel = path.basename(pathname);
        const pDeck = path.join(deckFontsDir, rel);
        const pEng = path.join(ENGINE_FONTS_DIR, rel);
        const file = fs.existsSync(pDeck) ? pDeck : fs.existsSync(pEng) ? pEng : null;
        if (file) {
          res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
          fs.createReadStream(file).pipe(res);
          return;
        }
      }

      if (pathname.startsWith("/assets/")) {
        const rel = path.basename(pathname);
        const file = path.join(deckAssetsDir, rel);
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
          fs.createReadStream(file).pipe(res);
          return;
        }
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(err.stack || String(err));
    }
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  return {
    server,
    port: addr.port,
    url: `http://${host}:${addr.port}`,
    close: () =>
      new Promise((resolve) => {
        if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
