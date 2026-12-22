"use strict";
// Mini app: buscar canciones y armar playlists. Las playlists guardan solo la ruta del PDF (no copian nada).
const $ = (id) => document.getElementById(id);
const MAX_RESULTADOS = 200;
// Fuera de la Mac la canción abre en la misma ventana (una app instalada no tiene pestañas).
const VENTANA = EN_MAC ? { target: "_blank", rel: "noopener" } : {};
const PAGINA_VER = EN_MAC ? "/ver?" : "ver.html?";
let canciones = [], porRuta = new Map(), playlists = [], actual = null, deshacer = null, temporizador = null, pendiente = false;

function detalleDe(c) {
  return [c.artista, c.estilo, c.tono && "Tono " + c.tono, c.coleccion, c.oculta ? c.tipo : null]
    .filter(Boolean).join(" · ");
}

function botonAbrir(c, semitonos = 0) {
  return el("a", { className: "abrir", href: PAGINA_VER + new URLSearchParams({ ruta: c.ruta, semitonos }),
    ...VENTANA, textContent: "Ver", title: "Ver con cambio de tono y grados" });
}

// Fuera de la Mac el PDF lo hace el propio equipo, desde su ventana de imprimir.
const pdfAqui = (q) => el("a", { className: "abrir", href: "ver.html?" + new URLSearchParams({ ...q, pdf: 1 }), textContent: "PDF" });

function botonPdf(c) {
  if (!EN_MAC) return pdfAqui({ ruta: c.ruta, semitonos: 0 });
  if (c.pdf === false) return el("span", { className: "sutil", textContent: "PDF en camino", title: "El PDF se está haciendo; recarga en un rato" });
  return el("a", { className: "abrir", href: "/" + (c.pdf_ruta || c.ruta).split("/").map(encodeURIComponent).join("/"),
    target: "_blank", rel: "noopener", textContent: "PDF" });
}

// ---------- Tono de cada canción en el setlist ----------
// Selector del tono en que se toca la canción en este setlist (la canción guardada no cambia).
function selectorTono(c, it) {
  const t = leerTono(c.tono);
  if (!t) return null;
  const nombres = t.menor ? MENORES : MAYORES, s = corrimiento(c, it);
  const sel = el("select", { title: "Tono en que se toca en este setlist", ariaLabel: "Tono en este setlist" },
    ...[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((k) => {
      const n = nombres[(t.pc + k + 12) % 12];
      return el("option", { value: n, textContent: k === 0 ? n + " (original)" : n, selected: k === s });
    }));
  sel.onchange = () => { it.tono = sel.value; delete it.semitonos; guardar(); pintarPlaylists(); };
  return sel;
}

function botonVerSetlist(c, p, i) {
  return el("a", { className: "abrir", href: PAGINA_VER + new URLSearchParams({ ruta: c.ruta, lista: p.id, item: i }),
    ...VENTANA, textContent: "Ver", title: "Ver en el tono de este setlist" });
}

// Nombre del tono en que va la canción en este setlist (null si no se entiende el tono de la canción).
function tonoSetlist(c, it) {
  const t = leerTono(c.tono);
  return t && (t.menor ? MENORES : MAYORES)[(t.pc + corrimiento(c, it) + 12) % 12];
}

function botonPdfSetlist(c, it, p, i) {
  if (!EN_MAC) return pdfAqui({ ruta: c.ruta, lista: p.id, item: i });
  const tono = tonoSetlist(c, it);
  if (!tono || corrimiento(c, it) === 0) return botonPdf(c);
  return el("a", { className: "abrir", href: "/pdf?" + new URLSearchParams({ ruta: c.ruta, tono }),
    target: "_blank", rel: "noopener", textContent: "PDF", title: "PDF en " + tono + " (la primera vez tarda unos segundos)" });
}

function botonEditar(c) {
  return el("a", { className: "abrir", href: "editor.html?" + new URLSearchParams({ ruta: c.ruta }),
    textContent: "Editar", title: c.editada ? "Editar (ya tiene cambios tuyos)" : "Editar acordes y tono raíz" });
}

// ---------- Búsqueda ----------
function buscar() {
  const col = $("coleccion").value;
  const hallados = buscarEn(canciones.filter((c) => !c.oculta && (!col || c.coleccion === col)), $("q").value);
  const lista = $("resultados");
  lista.replaceChildren(...hallados.slice(0, MAX_RESULTADOS).map((c) => el("li", {},
    el("div", { className: "info" }, el("div", { className: "titulo", textContent: c.titulo }),
      el("div", { className: "detalle", textContent: detalleDe(c) })),
    el("div", { className: "acciones" }, botonAbrir(c), botonPdf(c), botonEditar(c),
      el("button", { type: "button", textContent: "+ Agregar", title: "Agregar a la playlist abierta",
        onclick: () => agregar(c) })))));
  $("cuenta").textContent = hallados.length > MAX_RESULTADOS
    ? `${hallados.length} canciones (se muestran ${MAX_RESULTADOS}; escribe más para afinar)`
    : `${hallados.length} canciones`;
}

// ---------- Playlists ----------
function guardar() {
  clearTimeout(temporizador);
  $("estado").textContent = "Guardando…";
  pendiente = true;
  temporizador = setTimeout(async () => {
    try {
      await guardarPlaylists(playlists);
      $("estado").textContent = "Guardado";
      programarSync(1500);
    } catch { $("estado").textContent = EN_MAC ? "No se pudo guardar (¿está abierto servidor.py?)" : "No se pudo guardar en este equipo"; }
    pendiente = false;
  }, 300);
}

// ---------- Sincronizar con los demás equipos ----------
let sincronizando = false, otraVez = false;

function programarSync(ms = 0) {
  if (!local.leer("clave")) return;
  clearTimeout(programarSync.t);
  programarSync.t = setTimeout(sincronizarAhora, ms);
}

async function sincronizarAhora() {
  if (sincronizando) { otraVez = true; return; }
  sincronizando = true;
  $("estado").textContent = "Sincronizando…";
  try {
    const enviada = structuredClone(playlists);
    const { playlists: unida, canciones: cambiaron } = await sincronizarTodo(enviada);
    if (!igual(unida, enviada)) {  // llegó algo de otro equipo: se une con lo que hayas cambiado mientras tanto
      playlists = unir(enviada, playlists, unida);
      deshacer = null;
      $("aviso").hidden = true;
      await guardarPlaylists(playlists);
    }
    if (cambiaron) { canciones = await leerCanciones(); indexar(); buscar(); }
    if (!arrastrada && (cambiaron || !igual(unida, enviada))) pintarPlaylists();
    $("estado").textContent = "Sincronizado";
  } catch (e) {
    $("estado").textContent = e instanceof ErrorNube ? `Guardado aquí. Falta sincronizar: ${e.message}` : "No se pudo sincronizar";
  } finally {
    sincronizando = false;
    if (otraVez) { otraVez = false; programarSync(500); }
  }
}

function abrirClave() {
  $("estado-clave").textContent = "";
  $("olvidar-clave").hidden = !local.leer("clave");
  $("cerrar-clave").hidden = !EN_MAC && !local.leer("clave");
  $("clave").showModal();
}

async function ponerClave(e) {
  e.preventDefault();
  const clave = $("texto-clave").value.trim(), estado = $("estado-clave");
  $("hacer-clave").disabled = true;
  estado.textContent = "Comprobando…";
  try {
    await probarClave(clave);
    local.guardar("clave", clave);
    $("texto-clave").value = "";
    if (!EN_MAC) {
      estado.textContent = "Bajando las canciones…";
      await actualizarCanciones(await listar());
      await cargar();
      buscar();
      pintarPlaylists();
    }
    $("clave").close();
    programarSync();
  } catch (err) {
    estado.textContent = err instanceof ErrorNube ? err.message + "." : "No se pudo. Intenta de nuevo.";
  } finally { $("hacer-clave").disabled = false; }
}

function conDeshacer(texto, accion) {
  deshacer = JSON.stringify({ playlists, actual });
  accion();
  guardar();
  pintarPlaylists();
  $("aviso-texto").textContent = texto;
  $("aviso").hidden = false;
  clearTimeout(conDeshacer.t);
  conDeshacer.t = setTimeout(() => { $("aviso").hidden = true; }, 8000);
}

function playlistActual() { return playlists.find((p) => p.id === actual); }

function nueva() {
  const nombre = prompt("Nombre de la playlist nueva (por ejemplo, el evento y la fecha):");
  if (!nombre || !nombre.trim()) return null;
  const p = { id: "p" + Date.now(), nombre: nombre.trim(), items: [] };
  playlists.push(p);
  actual = p.id;
  guardar();
  pintarPlaylists();
  return p;
}

function agregar(c) {
  const p = playlistActual() || nueva();
  if (!p) return;
  p.items.push({ cancion: c.ruta });
  guardar();
  pintarPlaylists();
  $("estado").textContent = `Agregada a «${p.nombre}»`;
}

function mover(i, paso) {
  const items = playlistActual().items, j = i + paso;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  guardar();
  pintarPlaylists();
}

// Lleva la canción del lugar `de` al lugar `a` (empezando en 0), con «Deshacer».
function llevar(de, a, titulo) {
  const items = playlistActual().items;
  a = Math.max(0, Math.min(items.length - 1, a));
  if (a === de) return pintarPlaylists();
  conDeshacer(`Moviste «${titulo}» al lugar ${a + 1}`, () => items.splice(a, 0, ...items.splice(de, 1)));
}

// ---------- Arrastrar y soltar: la lista se reacomoda mientras arrastras ----------
let arrastrada = null, desde = -1;

function renumerar() {
  [...$("items").children].forEach((li, k) => { li.querySelector(".pos").value = k + 1; });
}

function empezarArrastre(e, li, i) {
  arrastrada = li;
  desde = i;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", "");
  requestAnimationFrame(() => li.classList.add("arrastrando"));
}

function sobreLista(e) {
  if (!arrastrada) return;
  e.preventDefault();
  const li = e.target.closest("#items > li");
  if (!li || li === arrastrada) return;
  const r = li.getBoundingClientRect();
  li.parentNode.insertBefore(arrastrada, e.clientY < r.top + r.height / 2 ? li : li.nextSibling);
  renumerar();
}

function terminarArrastre(soltada) {
  if (!arrastrada) return;
  const li = arrastrada, a = [...$("items").children].indexOf(li);
  arrastrada.classList.remove("arrastrando");
  arrastrada.draggable = false;
  arrastrada = null;
  if (soltada) llevar(desde, a, li.querySelector(".titulo").textContent);
  else pintarPlaylists();  // se canceló (Esc o fuera de la lista): vuelve como estaba
}

function pintarPlaylists() {
  const sel = $("lista");
  sel.replaceChildren(...playlists.map((p) => el("option", { value: p.id, textContent: p.nombre })));
  if (!playlistActual()) actual = playlists[0]?.id ?? null;
  sel.value = actual ?? "";
  for (const id of ["renombrar", "borrar", "lista", "abrir-exportar"]) $(id).disabled = !actual;
  const p = playlistActual();
  if (!p) {
    $("cuenta-lista").textContent = "Todavía no hay playlists. Toca «Nueva» o «+ Agregar» en una canción.";
    $("items").replaceChildren();
    return;
  }
  const faltan = p.items.filter((it) => !porRuta.has(it.cancion)).length;
  $("cuenta-lista").textContent = `${p.items.length} canciones` + (faltan ? ` · ${faltan} sin PDF` : "");
  $("items").replaceChildren(...p.items.map((it, i) => {
    const c = porRuta.get(it.cancion);
    const titulo = c ? c.titulo : (it.texto || it.cancion);
    const detalle = [c ? detalleDe(c) : "Sin PDF todavía", it.nota].filter(Boolean).join(" · ");
    const pos = el("input", { className: "pos", type: "number", min: 1, max: p.items.length, value: i + 1,
      title: "Escribe el número del lugar y pulsa Enter", ariaLabel: `Lugar de «${titulo}» en el setlist` });
    pos.onchange = () => { const n = parseInt(pos.value, 10); Number.isNaN(n) ? (pos.value = i + 1) : llevar(i, n - 1, titulo); };
    pos.onkeydown = (e) => { if (e.key === "Enter") pos.blur(); };
    const asa = el("span", { className: "asa", textContent: "⠿", title: "Arrastra para mover", ariaHidden: "true" });
    const li = el("li", { className: c ? "" : "pendiente" }, asa, pos,
      el("div", { className: "info" }, el("div", { className: "titulo", textContent: titulo }),
        el("div", { className: "detalle", textContent: detalle, title: detalle })),
      el("div", { className: "acciones" },
        c ? selectorTono(c, it) : null,
        c ? botonVerSetlist(c, p, i) : null, c ? botonPdfSetlist(c, it, p, i) : el("button", { type: "button", textContent: "Buscar",
          onclick: () => { $("q").value = titulo; $("coleccion").value = ""; buscar(); $("q").focus(); } }),
        c ? botonEditar(c) : null,
        el("button", { type: "button", textContent: "↑", title: "Subir", ariaLabel: "Subir", onclick: () => mover(i, -1) }),
        el("button", { type: "button", textContent: "↓", title: "Bajar", ariaLabel: "Bajar", onclick: () => mover(i, 1) }),
        el("button", { type: "button", className: "peligro", textContent: "Quitar",
          onclick: () => conDeshacer(`Quitaste «${titulo}»`, () => p.items.splice(i, 1)) })));
    asa.onmousedown = () => { li.draggable = true; };
    asa.onmouseup = () => { if (!arrastrada) li.draggable = false; };
    li.ondragstart = (e) => empezarArrastre(e, li, i);
    li.ondragend = () => terminarArrastre(false);
    return li;
  }));
}

// ---------- Importar de iReal ----------
async function importar(e) {
  e.preventDefault();
  const texto = $("texto-importar").value.trim();
  if (!texto) return;
  $("hacer-importar").disabled = true;
  if (!EN_MAC) return importarAqui(texto);
  $("estado-importar").textContent = "Importando… si el tema del foro tiene muchas páginas, puede tardar un poco.";
  try {
    const r = await fetch("/api/importar", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto }) });
    const d = await r.json();
    if (!r.ok) { $("estado-importar").textContent = d.error || "No se pudo importar."; return; }
    await cargar();
    actual = d.playlist;
    pintarPlaylists();
    buscar();
    $("texto-importar").value = "";
    $("estado-importar").textContent = `Listo: «${d.nombre}». ${d.nuevas} canciones nuevas` +
      (d.ya_tenias ? ` y ${d.ya_tenias} que ya tenías` : "") +
      ". Ya está la playlist y la colección con ese nombre. Los PDF se están haciendo por detrás; mientras tanto usa «Ver».";
  } catch {
    $("estado-importar").textContent = "No se pudo importar (¿está abierto servidor.py?).";
  } finally {
    $("hacer-importar").disabled = false;
  }
}

async function importarAqui(texto) {
  const estado = $("estado-importar"), foro = /^https?:/i.test(texto);
  estado.textContent = foro ? "Leyendo el tema del foro… puede tardar uno o dos minutos. No cierres la app." : "Importando…";
  try {
    const { playlist, nuevas } = await (foro ? importarForo(texto) : importarEnlaces(texto));
    playlists.push(playlist);
    actual = playlist.id;
    canciones = await leerCanciones();
    indexar();
    guardar();
    pintarPlaylists();
    buscar();
    $("texto-importar").value = "";
    estado.textContent = `Listo: «${playlist.nombre}». ${nuevas} canciones nuevas y ${playlist.items.length - nuevas} que ya tenías.`;
  } catch (e) {
    estado.textContent = e instanceof ErrorEdicion || e instanceof ErrorNube ? e.message : "No se pudo importar.";
  } finally { $("hacer-importar").disabled = false; }
}

// ---------- Pegar una lista: cada línea se empareja con la canción que más se parece ----------
let parejas = [];  // [{ linea, candidatas, seguro, select }]

function buscarLista() {
  const visibles = canciones.filter((c) => !c.oculta);
  const lineas = $("texto-pegar").value.split("\n").map(limpiarLinea).filter(Boolean);
  parejas = lineas.map((linea) => ({ linea, ...emparejar(visibles, linea) }));
  $("parejas").replaceChildren(...parejas.map((pa) => {
    pa.select = el("select", { ariaLabel: `Canción para «${pa.linea}»` },
      ...pa.candidatas.map((c, k) => el("option", { value: k, textContent: `${c.titulo} — ${detalleDe(c)}` })),
      el("option", { value: "", textContent: "No está: dejarla solo con el nombre" }));
    if (!pa.completa) pa.select.value = "";  // parecida a medias: mejor no ponerle una canción equivocada
    const aviso = pa.seguro ? "" : pa.completa ? "Revisa: no es igualita" :
      pa.candidatas.length ? "No la encontré. Si es una de estas, elígela" : "No la encontré";
    return el("li", { className: aviso ? "pendiente" : "" },
      el("div", { className: "info" }, el("div", { className: "titulo", textContent: pa.linea }),
        aviso ? el("div", { className: "detalle", textContent: aviso }) : null, pa.select));
  }));
  const dudas = parejas.filter((pa) => !pa.seguro).length;
  $("estado-pegar").textContent = !parejas.length ? "Pega por lo menos una canción." :
    `${parejas.length} canciones` + (dudas ? ` · ${dudas} para revisar (en rojo)` : " · todas encontradas");
  $("agregar-pegar").disabled = !parejas.length;
}

function agregarLista(e) {
  e.preventDefault();
  if (!parejas.length) return;
  const p = playlistActual() || nueva();
  if (!p) return;
  const items = parejas.map((pa) => {
    const c = pa.select.value === "" ? null : pa.candidatas[Number(pa.select.value)];
    return c ? { cancion: c.ruta } : { texto: pa.linea };
  });
  conDeshacer(`Agregaste ${items.length} canciones a «${p.nombre}»`, () => p.items.push(...items));
  parejas = [];
  $("texto-pegar").value = "";
  $("parejas").replaceChildren();
  $("pegar").close();
}

// ---------- Exportar los PDF del setlist a una carpeta ----------
const limpiarNombre = (t) => t.replace(/[\\/:*?"<>|]/g, "").trim();

async function exportar(e) {
  e.preventDefault();
  const p = playlistActual(), estado = $("estado-exportar");
  if (!p) return;
  if (!window.showDirectoryPicker) {
    estado.textContent = "Este navegador no deja elegir carpetas. Abre la app en Google Chrome.";
    return;
  }
  let carpeta;
  try {
    carpeta = await window.showDirectoryPicker({ id: "exportar-setlist", mode: "readwrite", startIn: "desktop" });
  } catch { return; }  // cerraste la ventana sin elegir
  const conNumero = $("con-numero").checked, ancho = String(p.items.length).length < 2 ? 2 : String(p.items.length).length;
  const usados = new Set(), fallos = [];
  let hechos = 0;
  $("hacer-exportar").disabled = true;
  try {
    for (const [i, it] of p.items.entries()) {
      const c = porRuta.get(it.cancion);
      const titulo = c ? c.titulo : (it.texto || it.cancion);
      if (!c) { fallos.push(`${i + 1}. ${titulo} (no tiene PDF)`); continue; }
      estado.textContent = `Exportando ${i + 1} de ${p.items.length}: ${titulo}…`;
      const tono = tonoSetlist(c, it), nombreTono = tono || c.tono;
      let base = limpiarNombre(`${conNumero ? String(i + 1).padStart(ancho, "0") + " - " : ""}${c.titulo}${nombreTono ? ` (${nombreTono})` : ""}`);
      for (let n = 2; usados.has(base.toLowerCase()); n++) base = base.replace(/ \(\d+\)$|$/, ` (${n})`);  // la misma canción dos veces
      usados.add(base.toLowerCase());
      try {
        const url = tono ? "/pdf?" + new URLSearchParams({ ruta: c.ruta, tono }) : "/" + c.ruta.split("/").map(encodeURIComponent).join("/");
        const r = await fetch(url);
        if (!r.ok) throw new Error();
        const datos = await r.blob();
        const archivo = await (await carpeta.getFileHandle(base + ".pdf", { create: true })).createWritable();
        await archivo.write(datos);
        await archivo.close();  // uno por uno: así la carpeta queda en el orden del setlist también por fecha
        hechos++;
      } catch { fallos.push(`${i + 1}. ${titulo} (no se pudo hacer el PDF)`); }
    }
    estado.textContent = `Listo: ${hechos} PDF en la carpeta «${carpeta.name}».` +
      (fallos.length ? ` No se exportaron ${fallos.length}: ${fallos.join("; ")}.` : "");
  } finally {
    $("hacer-exportar").disabled = false;
  }
}

// ---------- Inicio ----------
async function cargar() {
  [canciones, playlists] = await Promise.all([leerCanciones(), leerPlaylists()]);
  indexar();
}

function indexar() {
  canciones ||= [];
  // Primero las versiones de iReal, luego las hechas a mano; dentro de cada grupo, por título.
  canciones.sort((a, b) => (a.tipo !== "iReal") - (b.tipo !== "iReal") || a.titulo.localeCompare(b.titulo, "es"));
  porRuta = new Map();
  for (const c of canciones) {
    preparar(c);
    porRuta.set(c.ruta, c);
  }
  const cols = [...new Set(canciones.filter((c) => !c.oculta).map((c) => c.coleccion))].sort((a, b) => a.localeCompare(b, "es"));
  const elegida = $("coleccion").value;
  $("coleccion").replaceChildren(el("option", { value: "", textContent: "Todas las colecciones" }),
    ...cols.map((c) => el("option", { value: c, textContent: c })));
  $("coleccion").value = cols.includes(elegida) ? elegida : "";
}

async function iniciar() {
  try {
    await cargar();
  } catch {
    $("cuenta").textContent = "No se pudieron cargar las canciones." + (EN_MAC ? " Abre la app con «python3 servidor.py»." : " Cierra la app y ábrela de nuevo.");
    return;
  }
  actual = local.leer("abierta");
  $("abrir-clave").onclick = abrirClave;
  $("cerrar-clave").onclick = () => $("clave").close();
  $("clave").addEventListener("cancel", (e) => { if ($("cerrar-clave").hidden) e.preventDefault(); });
  $("form-clave").addEventListener("submit", ponerClave);
  $("olvidar-clave").onclick = async () => {
    if (!confirm(EN_MAC ? "¿Quitar la clave de esta Mac? Las playlists se quedan, pero dejan de sincronizarse."
      : "¿Quitar la clave de este equipo? También se borran de aquí las canciones y los cambios que no se hayan sincronizado.")) return;
    await olvidarClave();
    location.reload();
  };
  $("abrir-importar").onclick = () => { $("estado-importar").textContent = ""; $("importar").showModal(); };
  $("cerrar-importar").onclick = () => $("importar").close();
  $("form-importar").addEventListener("submit", importar);
  $("q").addEventListener("input", buscar);
  $("coleccion").addEventListener("change", buscar);
  if (!EN_MAC) $("abrir-exportar").title = "Un solo PDF con todo el setlist, en su orden y sus tonos";
  $("lista").addEventListener("change", (e) => { actual = e.target.value; local.guardar("abierta", actual); pintarPlaylists(); });
  $("items").addEventListener("dragover", sobreLista);
  $("items").addEventListener("drop", (e) => { e.preventDefault(); terminarArrastre(true); });
  $("abrir-exportar").onclick = () => {
    if (!EN_MAC) { location.href = "ver.html?" + new URLSearchParams({ lista: actual, todo: 1, pdf: 1 }); return; }
    $("estado-exportar").textContent = ""; $("exportar").showModal(); };
  $("cerrar-exportar").onclick = () => $("exportar").close();
  $("form-exportar").addEventListener("submit", exportar);
  $("abrir-pegar").onclick = () => {
    $("estado-pegar").textContent = "";
    $("agregar-pegar").textContent = playlistActual() ? `Agregar a «${playlistActual().nombre}»` : "Crear playlist y agregar";
    $("pegar").showModal();
  };
  $("cerrar-pegar").onclick = () => $("pegar").close();
  $("buscar-pegar").onclick = buscarLista;
  $("form-pegar").addEventListener("submit", agregarLista);
  $("nueva").onclick = nueva;
  $("renombrar").onclick = () => {
    const p = playlistActual();
    const nombre = p && prompt("Nuevo nombre:", p.nombre);
    if (nombre && nombre.trim()) { p.nombre = nombre.trim(); guardar(); pintarPlaylists(); }
  };
  $("borrar").onclick = () => {
    const p = playlistActual();
    if (p && confirm(`¿Borrar la playlist «${p.nombre}»? Las canciones no se borran.`))
      conDeshacer(`Borraste «${p.nombre}»`, () => { playlists = playlists.filter((x) => x !== p); actual = null; });
  };
  $("deshacer").onclick = () => {
    if (!deshacer) return;
    ({ playlists, actual } = JSON.parse(deshacer));
    deshacer = null;
    $("aviso").hidden = true;
    guardar();
    pintarPlaylists();
  };
  // Si cambiaste el tono desde «Ver» (otra pestaña), al volver aquí se ve el cambio.
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || pendiente) return;
    try {
      const nuevas = await leerPlaylists();
      if (!pendiente) { playlists = nuevas; pintarPlaylists(); }
    } catch { /* sin servidor: se queda lo que hay */ }
    programarSync();
  });
  addEventListener("online", () => programarSync());
  buscar();
  pintarPlaylists();
  programarSync();
  if (EN_MAC) return;
  navigator.serviceWorker?.register("sw.js");
  navigator.storage?.persist?.();
  if (!local.leer("clave")) abrirClave();
}
iniciar();
