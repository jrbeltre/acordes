"use strict";
// Guarda la app para abrirla sin internet. Al cambiar cualquier archivo, sube VERSION (y el ?v= de los HTML).
const VERSION = "app-18";
const ARCHIVOS = ["./", "index.html", "ver.html", "editor.html", "exportar.html", "estilos.css", "ver.css", "editor.css", "busqueda.js", "acordes.js", "ritmo.js", "interfaz.js", "ireal.js", "cifra.js", "nube.js", "app.js", "visor.js", "pdf.min.mjs", "pdf.worker.min.mjs", "ver.js", "editor.js",
  "manifest.webmanifest", "icono-192.png", "icono-512.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION)
  .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting())));

self.addEventListener("activate", (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith("app-") && k !== VERSION).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
