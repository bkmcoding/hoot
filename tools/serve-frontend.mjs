import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT ?? 4173);
const ROOT = path.resolve("frontend/dist");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const server = http.createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");
  const requestPath = pathname === "/" ? "/index.html" : pathname;
  const safeRelative = path
    .normalize(decodeURIComponent(requestPath))
    .replace(/^(\.\.[/\\])+/, "")
    .replace(/^[/\\]+/, "");
  const candidatePath = path.resolve(ROOT, safeRelative);

  if (candidatePath !== ROOT && !candidatePath.startsWith(ROOT + path.sep)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  const serveFile = (filePath) => {
    fs.readFile(filePath, (error, data) => {
      if (error) {
        if (!path.extname(filePath) && filePath !== path.join(ROOT, "index.html")) {
          serveFile(path.join(ROOT, "index.html"));
          return;
        }
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }

      response.writeHead(200, {
        "Content-Type":
          MIME_TYPES[path.extname(filePath)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      response.end(data);
    });
  };

  serveFile(candidatePath);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Hoot frontend listening on http://127.0.0.1:${PORT}`);
});
