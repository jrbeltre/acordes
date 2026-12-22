"use strict";
// Dónde viven los datos. En la Mac: servidor.py. En los demás equipos: el navegador, con copia para usar sin internet.
// Playlists, canciones editadas o nuevas y listas importadas se sincronizan entre todos por un repositorio privado de
// GitHub; la clave se queda en cada equipo.

const EN_MAC = typeof location !== "undefined" && ["127.0.0.1", "localhost"].includes(location.hostname) && location.port === "8765";
const API = "https://api.github.com/repos/jrbeltre/acordes-datos";
const GUARDADO = "acordes.";  // prefijo en localStorage

class ErrorNube extends Error {}

const local = {
  leer(k) { try { return JSON.parse(localStorage.getItem(GUARDADO + k)); } catch { return null; } },
  guardar(k, v) { localStorage.setItem(GUARDADO + k, JSON.stringify(v)); },
  borrar(k) { localStorage.removeItem(GUARDADO + k); },
};

// ---------- Unir los cambios de dos equipos ----------
const igual = (a, b) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
function ordenar(v) {  // el orden de los campos no cuenta
  if (Array.isArray(v)) return v.map(ordenar);
  return v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v;
}

// `base` = lo último que ambos lados tenían igual. Si algo cambió en los dos lados, se conservan las dos versiones.
function unir(base, aqui, alla, otraVersion = (p) => ({ ...p, id: `${p.id}-${Date.now()}`, nombre: `${p.nombre} (otra versión)` })) {
  const de = (lista) => new Map((lista || []).map((p) => [p.id, p]));
  const b = de(base), a = de(aqui), r = de(alla), salida = [];
  for (const id of new Set([...r.keys(), ...a.keys()])) {
    const pb = b.get(id), pa = a.get(id), pr = r.get(id);
    if (igual(pa, pr) || igual(pa, pb)) { if (pr) salida.push(pr); }
    else if (igual(pr, pb) || !pr) { if (pa) salida.push(pa); }
    else { salida.push(pr); if (pa) salida.push(otraVersion(pa)); }
  }
  return salida;
}

const otraCancion = (e) => ({ ...e, id: rutaNueva(e.titulo), titulo: `${e.titulo.slice(0, 100)} (otra versión)`, nueva: true });
const nombreCorto = (t, siVacio) => t.normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
  .replace(/^-/, "").slice(0, 40).replace(/-$/, "") || siVacio;
// Con la hora al final: dos equipos sin internet nunca escogen el mismo nombre.
const rutaNueva = (titulo) => `canciones/nuevas/${nombreCorto(titulo, "cancion")}-${Date.now().toString(36)}.pdf`;

// ---------- GitHub ----------
async function pedir(ruta, { clave = local.leer("clave"), crudo = false, ...opciones } = {}) {
  let r;
  try {
    r = await fetch(API + ruta, { cache: "no-store", ...opciones, headers: { Authorization: "Bearer " + clave,
      Accept: crudo ? "application/vnd.github.raw+json" : "application/vnd.github+json" } });
  } catch { throw new ErrorNube("Sin internet"); }
  if (r.status === 401) throw new ErrorNube("La clave no sirve o se venció");
  return r;
}

const aBase64 = (s) => btoa(Array.from(new TextEncoder().encode(s), (x) => String.fromCharCode(x)).join(""));

async function bien(r) {
  if (!r.ok) throw new ErrorNube([403, 404].includes(r.status) ? "La clave no tiene permiso" : `GitHub respondió ${r.status}`);
  return r;
}

const subir = (nombre, datos, sha) => pedir("/contents/" + nombre, { method: "PUT",
  body: JSON.stringify({ message: "Actualizar " + nombre, content: aBase64(JSON.stringify(datos)), ...(sha && { sha }) }) });
const bajar = async (nombre) => (await bien(await pedir("/contents/" + nombre, { crudo: true }))).json();

async function probarClave(clave) {
  const r = await pedir("/contents/", { clave });
  if (!r.ok) throw new ErrorNube(r.status === 404 ? "La clave no tiene permiso para abrir «acordes-datos»" : `GitHub respondió ${r.status}`);
}

const listar = async (carpeta = "") => new Map((await (await bien(await pedir("/contents/" + carpeta))).json()).map((f) => [f.name, f.sha]));

// Sincroniza un archivo y devuelve la lista unida. Si otro equipo guardó en medio, vuelve a leer y a unir.
async function sincronizar(nombre, aqui, enNube, otraVersion) {
  for (let intento = 0; intento < 4; intento++) {
    const sha = enNube.get(nombre), base = local.leer("base." + nombre);
    if (sha && sha === local.leer("sha." + nombre) && igual(aqui, base)) return aqui;  // nadie ha cambiado nada
    const alla = sha ? await bajar(nombre) : [];
    const unida = unir(sha ? base : [], aqui, alla, otraVersion);
    let shaNuevo = sha;
    if (!sha || !igual(unida, alla)) {
      const w = await subir(nombre, unida, sha);
      if (w.status === 409 || w.status === 422) { enNube = await listar(); continue; }
      shaNuevo = (await (await bien(w)).json()).content?.sha;
    }
    local.guardar("base." + nombre, unida);
    local.guardar("sha." + nombre, shaNuevo ?? null);
    return unida;
  }
  throw new ErrorNube("Otro equipo está guardando; intenta de nuevo");
}

// Las listas importadas no cambian nunca: basta con bajar las que faltan aquí y subir las que faltan allá.
async function sincronizarImportadas(enNube) {
  const aqui = await leerImportadas(), sha = enNube.get("importadas");
  const conocidas = local.leer("importadasEnNube") || [];
  if (sha === (local.leer("sha.importadas") ?? undefined) && aqui.every((i) => conocidas.includes(i.carpeta))) return false;
  const alla = sha ? await listar("importadas") : new Map(), tengo = new Set(aqui.map((i) => i.carpeta));
  let cambio = false;
  for (const archivo of alla.keys()) {
    if (tengo.has(archivo.replace(/\.json$/, ""))) continue;
    const lista = await bajar("importadas/" + archivo);
    if (lista.error) continue;  // un tema del foro que no se pudo leer
    await guardarImportada(lista);
    cambio = true;
  }
  for (const lista of aqui) {
    if (alla.has(lista.carpeta + ".json")) continue;
    const w = await subir(`importadas/${lista.carpeta}.json`, lista);
    if (w.status !== 422) await bien(w);  // 422 = otro equipo ya la subió
    alla.set(lista.carpeta + ".json");
  }
  local.guardar("importadasEnNube", [...alla.keys()].map((n) => n.replace(/\.json$/, "")));
  local.guardar("sha.importadas", (await listar()).get("importadas") ?? null);
  return cambio;
}

// Sincroniza todo. Devuelve las playlists unidas (las guarda quien llama) y si cambió alguna canción.
async function sincronizarTodo(playlists) {
  const enNube = await listar();
  let canciones = !EN_MAC && await actualizarCanciones(enNube);
  if (await sincronizarImportadas(enNube)) canciones = true;
  const ediciones = await leerEdiciones();
  const unidas = await sincronizar("ediciones.json", ediciones, enNube, otraCancion);
  if (!igual(unidas, ediciones)) {
    await guardarEdiciones(unir(ediciones, await leerEdiciones(), unidas, otraCancion));
    canciones = true;
  }
  return { playlists: await sincronizar("playlists.json", playlists, enNube), canciones };
}

// Para las páginas de ver y editar: sincroniza con lo guardado en este equipo.
async function sincronizarGuardado() {
  if (!local.leer("clave")) return;
  const enviada = await leerPlaylists(), { playlists } = await sincronizarTodo(enviada);
  if (!igual(playlists, enviada)) await guardarPlaylists(unir(enviada, await leerPlaylists(), playlists));
}

// ---------- Playlists de este equipo ----------
async function leerPlaylists() {
  if (!EN_MAC) return local.leer("playlists") || [];
  return (await fetch("/api/playlists", { cache: "no-store" })).json();
}

async function guardarPlaylists(playlists) {
  if (!EN_MAC) return local.guardar("playlists", playlists);
  const r = await fetch("/api/playlists", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(playlists) });
  if (!r.ok) throw new Error();
}

async function pedirMac(ruta, opciones) {
  const r = await fetch(ruta, { cache: "no-store", ...opciones, ...(opciones?.body && { headers: { "Content-Type": "application/json" } }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorEdicion(d.error || "No se pudo guardar.");
  return d;
}

// ---------- Canciones editadas y nuevas: [{ id: ruta, titulo, …, compases cortos, nueva }] ----------
async function leerEdiciones() {
  if (!EN_MAC) return local.leer("ediciones") || [];
  return Object.entries(await pedirMac("/api/ediciones")).map(([id, e]) => ({ id, ...e, nueva: !!e.nueva, compases: e.compases.map(acortar) }));
}

async function guardarEdiciones(lista) {
  if (!EN_MAC) return local.guardar("ediciones", lista);
  await pedirMac("/api/ediciones", { method: "PUT", body: JSON.stringify(Object.fromEntries(
    lista.map(({ id, ...e }) => [id, { ...e, compases: e.compases.map(alargar) }]))) });
}

// ---------- Listas importadas: { carpeta, nombre, enlaces } ----------
const CAJA = "acordes-canciones", ARCHIVO = "canciones.json.gz";

async function leerImportadas() {
  if (EN_MAC) return pedirMac("/api/importadas");
  const caja = await caches.open(CAJA), claves = (await caja.keys()).filter((k) => new URL(k.url).pathname.includes("/importadas/"));
  return Promise.all(claves.map(async (k) => (await caja.match(k)).json()));
}

async function guardarImportada(lista) {
  if (EN_MAC) return pedirMac("/api/importadas", { method: "PUT", body: JSON.stringify(lista) });
  await (await caches.open(CAJA)).put(`importadas/${lista.carpeta}.json`, new Response(JSON.stringify(lista)));
}

// ---------- Canciones ----------
async function leerCanciones() {
  if (EN_MAC) return (await fetch("/datos/canciones.json", { cache: "no-store" })).json();
  const guardada = await (await caches.open(CAJA)).match(ARCHIVO);
  if (!guardada) return null;
  const originales = await new Response(guardada.body.pipeThrough(new DecompressionStream("gzip"))).json();
  return armarBiblioteca(originales, await leerImportadas(), await leerEdiciones());
}

// Lo mismo que indice.py: originales + listas importadas (sin repetir) + ediciones encima.
function armarBiblioteca(canciones, importadas, ediciones) {
  const vistas = new Set(canciones.map((c) => c.ruta.split("/").pop().toLowerCase()));
  for (const { carpeta, nombre, enlaces } of [...importadas].sort((a, b) => (a.carpeta < b.carpeta ? -1 : 1))) {
    for (const c of enlaces.flatMap(cancionesDeEnlace)) {
      const archivo = nombreArchivo(c);
      const oculta = vistas.has(archivo.toLowerCase());  // repetida: no sale al buscar, pero las playlists la encuentran
      vistas.add(archivo.toLowerCase());
      const m = /^(.*?)\s*\(([^()]*)\)$/.exec(archivo.slice(0, -4));
      const nueva = { ruta: `canciones/${carpeta}/${archivo}`, titulo: m ? m[1] : archivo.slice(0, -4), tono: m ? m[2] : "",
        artista: c.compositor, estilo: c.estilo, coleccion: nombre, tipo: "iReal", ...(oculta && { oculta }) };
      let hecha;  // los compases se leen solo cuando se abre la canción
      Object.defineProperty(nueva, "c", { configurable: true, get: () => (hecha ||= { ...c, compases: aCompases(c.musica) }) });
      canciones.push(nueva);
    }
  }
  const porRuta = new Map(canciones.map((c) => [c.ruta, c]));
  for (const { id, nueva, ...e } of ediciones) {
    const datos = { titulo: e.titulo, tono: tonoLegible(e.tono), artista: e.compositor, estilo: e.estilo, editada: true };
    let c = porRuta.get(id);
    if (!c) {
      if (!nueva) continue;
      canciones.push(c = { ruta: id, coleccion: "Canciones nuevas", tipo: "Nueva" });
    }
    Object.assign(c, datos);
    Object.defineProperty(c, "c", { value: e, configurable: true });
  }
  return canciones;
}

// Baja las canciones si hay una versión nueva. Devuelve true si cambió algo.
async function actualizarCanciones(enNube) {
  const sha = enNube.get(ARCHIVO), caja = await caches.open(CAJA);
  if (!sha) throw new ErrorNube("Todavía no se han subido las canciones desde la Mac");
  if (sha === local.leer("version") && await caja.match(ARCHIVO)) return false;
  const datos = await bien(await pedir("/contents/" + ARCHIVO, { crudo: true }));
  await caja.put(ARCHIVO, new Response(await datos.blob()));
  local.guardar("version", sha);
  return true;
}

// ---------- Editor ----------
async function abrirCancion(ruta) {
  if (EN_MAC) return pedirMac("/api/cancion?" + new URLSearchParams({ ruta }));
  const e = (await leerEdiciones()).find((x) => x.id === ruta);
  const entrada = e ? null : (await leerCanciones())?.find((x) => x.ruta === ruta);
  if (!e && !entrada) throw new ErrorEdicion("No encontré esa canción.");
  const c = e || entrada.ed || entrada.c;  // ed = una canción hecha a mano, ya pasada a compases
  return { titulo: c.titulo, compositor: c.compositor || "", estilo: c.estilo || "", tono: c.tono,
    tempo: c.tempo && c.tempo !== "0" ? c.tempo : "", compases: c.compases.map(alargar), editada: !!e, nueva: !!e?.nueva };
}

// ruta = null crea una canción nueva. Devuelve la ruta.
async function guardarCancion(ruta, cancion) {
  if (EN_MAC) return (await pedirMac("/api/cancion", { method: "PUT", body: JSON.stringify({ ruta, cancion }) })).ruta;
  const limpia = revisarCancion(cancion), lista = await leerEdiciones();
  const antes = lista.find((e) => e.id === ruta), id = ruta || rutaNueva(limpia.titulo);
  const nueva = { id, ...limpia, nueva: ruta ? !!antes?.nueva : true };
  await guardarEdiciones(antes ? lista.map((e) => (e === antes ? nueva : e)) : [...lista, nueva]);
  return id;
}

async function borrarEdicion(ruta) {
  if (EN_MAC) return pedirMac("/api/cancion?" + new URLSearchParams({ ruta }), { method: "DELETE" });
  await guardarEdiciones((await leerEdiciones()).filter((e) => e.id !== ruta));
}

// ---------- Importar de iReal ----------
// Guarda la lista en este equipo y devuelve la playlist en el orden de la lista. Los enlaces no necesitan internet.
async function importarEnlaces(texto, titulo = "") {
  const enlaces = [...new Set(texto.match(ENLACE) || [])];
  const canciones = enlaces.flatMap(cancionesDeEnlace);
  if (!canciones.length) throw new ErrorEdicion("No encontré canciones de iReal Pro en lo que pegaste. Pega el enlace de la lista o la dirección del tema del foro.");
  const nombre = (enlaces.length === 1 && nombreDeLista(enlaces[0])) || titulo || "Lista importada";
  const repetida = (await leerImportadas()).find((i) => enlaces.every((e) => i.enlaces.includes(e)));
  if (repetida) throw new ErrorEdicion(`Esa lista ya la importaste: está en la colección «${repetida.nombre}».`);
  const lista = { carpeta: `${nombreCorto(nombre, "lista-importada")}-${Date.now().toString(36)}`, nombre, enlaces };
  await guardarImportada(lista);
  return playlistDeImportada(lista);
}

async function playlistDeImportada({ carpeta, nombre, enlaces }) {
  const rutas = new Map();
  for (const { ruta } of await leerCanciones()) {
    const archivo = ruta.split("/").pop().toLowerCase();
    if (!rutas.has(archivo)) rutas.set(archivo, ruta);
  }
  const archivos = new Set(enlaces.flatMap(cancionesDeEnlace).map((c) => nombreArchivo(c).toLowerCase()));
  const items = [...archivos].filter((a) => rutas.has(a)).map((a) => ({ cancion: rutas.get(a) }));
  return { playlist: { id: "i-" + carpeta, nombre, items }, nuevas: items.filter((i) => i.cancion.startsWith(`canciones/${carpeta}/`)).length };
}

// Un navegador no puede leer los foros: se deja un pedido y lo hace una tarea de GitHub en el repositorio privado (foro.py).
async function importarForo(url) {
  if (!/^https:\/\/forums\.irealpro\.com\/threads\/[^/]+/.test(url)) throw new ErrorEdicion("Esa página no es un tema de los foros de iReal Pro.");
  if (!local.leer("clave")) throw new ErrorEdicion("Primero pon tu clave.");
  const carpeta = "foro-" + Date.now().toString(36);
  await bien(await subir(`pedidos/${carpeta}.json`, { carpeta, url }));
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 6000));
    const r = await pedir(`/contents/importadas/${carpeta}.json`, { crudo: true });
    if (r.status === 404) continue;
    const lista = await (await bien(r)).json();
    if (lista.error) throw new ErrorEdicion(lista.error);
    await guardarImportada(lista);
    return playlistDeImportada(lista);
  }
  throw new ErrorEdicion("GitHub está tardando mucho. Cuando termine, la colección aparecerá sola.");
}

// Quita la clave. Fuera de la Mac también borra las canciones y playlists guardadas en este equipo.
async function olvidarClave() {
  for (const k of Object.keys(localStorage)) {
    const mia = k.startsWith(GUARDADO) && k.slice(GUARDADO.length);
    if (mia && (!EN_MAC || /^(clave$|base\.|sha\.|importadasEnNube$)/.test(mia))) localStorage.removeItem(k);
  }
  if (!EN_MAC) await caches.delete(CAJA);
}

if (typeof module !== "undefined") module.exports = { unir, sincronizar, listar, igual, otraCancion };
