"use strict";
// Mini app: buscar canciones y armar playlists. Las playlists guardan solo la ruta del PDF (no copian nada).
const $ = (id) => document.getElementById(id);
const MAX_RESULTADOS = 200;
// Fuera de la Mac la canción abre en la misma ventana (una app instalada no tiene pestañas).
const VENTANA = EN_MAC ? { target: "_blank", rel: "noopener" } : {};
let canciones = [], porRuta = new Map(), playlists = [], actual = null, deshacer = null, temporizador = null, pendiente = false;

const recordar = (k, v) => sessionStorage.setItem("acordes." + k, v);
const recordado = (k) => sessionStorage.getItem("acordes." + k);

function detalleDe(c) {
  return [c.artista, c.tono && "Tono " + c.tono, c.estilo, c.coleccion, c.oculta ? c.tipo : null]
    .filter(Boolean).join(" · ");
}

// ---------- Qué se puede hacer con una canción: { texto, icono, href o accion… }, para el menú «⋯» ----------
function direccionVer(c, p, i) {
  return "ver.html?" + new URLSearchParams({ ruta: c.ruta, ...(p ? { lista: p.id, item: i } : { semitonos: 0 }) });
}

// Fuera de la Mac el PDF lo hace el propio equipo, desde su ventana de imprimir.
function opcionPdf(c, it, p, i) {
  if (c.archivo) return null;
  const o = { texto: "PDF", icono: "imprimir" };
  if (!EN_MAC) return { ...o, href: "ver.html?" + new URLSearchParams({ ruta: c.ruta, ...(p ? { lista: p.id, item: i } : { semitonos: 0 }), pdf: 1 }) };
  const tono = p && tonoSetlist(c, it);
  if (tono && corrimiento(c, it) !== 0) return { ...o, nueva: true, href: "/pdf?" + new URLSearchParams({ ruta: c.ruta, tono }) };
  if (c.pdf === false) return { ...o, texto: "PDF en camino", apagado: true };
  return { ...o, nueva: true, href: "/" + (c.pdf_ruta || c.ruta).split("/").map(encodeURIComponent).join("/") };
}

const opcionEditar = (c) => (c.archivo ? null : { texto: "Editar", icono: "editar", href: "editor.html?" + new URLSearchParams({ ruta: c.ruta }) });

// En pantallas anchas, PDF y Editar van también a la vista.
const aLaVista = (o) => (!o || o.apagado ? null : el("a", { className: "boton extra", href: o.href, ...(o.nueva && VENTANA), textContent: o.texto }));

const nombreYDetalle = (titulo, detalle) => [div("titulo", titulo), div("detalle", detalle)];

// ---------- Tono de cada canción en el setlist ----------
// Nombre del tono en que va la canción en este setlist (null si no se entiende el tono de la canción).
function tonoSetlist(c, it) {
  const t = leerTono(c.tono);
  return t && nombreTono(t.pc + corrimiento(c, it), t.menor);
}

// Botón con el tono en que se toca la canción en este setlist (la canción guardada no cambia).
function botonTono(c, it) {
  const tono = tonoSetlist(c, it), s = corrimiento(c, it);
  if (!tono) return null;
  return el("button", { type: "button", className: "tono-boton" + (s ? " cambiado" : ""), textContent: tono, title: "Tono en que se toca en este setlist",
    ariaLabel: `Tono de «${c.titulo}» en este setlist: ${tono}`, onclick: async (e) => {
      const nuevo = await pedirTono(`Tono de «${c.titulo}»`, c.tono, s, e.currentTarget);
      if (nuevo === null || nuevo === s) return;
      const t = leerTono(c.tono);
      conDeshacer(`«${c.titulo}» queda en ${nombreTono(t.pc + nuevo, t.menor)}`, () => { it.tono = nombreTono(t.pc + nuevo, t.menor); delete it.semitonos; });
    } });
}

// ---------- Teléfono: una pantalla a la vez ----------
function irA(vista) {
  document.body.dataset.vista = vista;
  recordar("vista", vista);
  for (const b of document.querySelectorAll("[data-ir]")) b.setAttribute("aria-current", String(b.dataset.ir === vista));
}

// ---------- Búsqueda ----------
const cuantas = (n) => `${n} ${n === 1 ? "canción" : "canciones"}`;

function buscar() {
  const col = $("coleccion").value;
  const hallados = buscarEn(canciones.filter((c) => !c.oculta && (!col || c.coleccion === col)), $("q").value);
  const lista = $("resultados");
  recordar("q", $("q").value);
  recordar("coleccion", col);
  lista.replaceChildren(...hallados.slice(0, MAX_RESULTADOS).map((c) => {
    const pdf = opcionPdf(c), editar = opcionEditar(c);
    return el("li", {}, el("a", { className: "info", href: direccionVer(c), title: "Ver «" + c.titulo + "»" }, ...nombreYDetalle(c.titulo, detalleDe(c))),
      aLaVista(pdf), aLaVista(editar),
      botonIcono("alista", `Agregar «${c.titulo}» a la playlist abierta`, { className: "solo-icono pone", onclick: () => agregar(c) }),
      botonIcono("puntos", `Más opciones de «${c.titulo}»`, { onclick: (e) => abrirMenu(c.titulo, [
        { texto: "Ver", icono: "nota", href: direccionVer(c) }, pdf, editar,
        { texto: "Agregar a la playlist", icono: "alista", accion: () => agregar(c) },
        c.archivo && { texto: "Borrar archivo", icono: "borrar", peligro: true, accion: () => quitarArchivo(c) }], e.currentTarget) }));
  }));
  $("cuenta").textContent = hallados.length > MAX_RESULTADOS
    ? `${hallados.length.toLocaleString("es-DO")} canciones · salen ${MAX_RESULTADOS}`
    : cuantas(hallados.length);
  if (!hallados.length) lista.append(el("li", { className: "vacio" }, el("p", { textContent: canciones.length
    ? "No encontré ninguna. Prueba con menos palabras o con otra colección." : "Todavía no hay canciones en este equipo. Pon tu clave o agrega una con «+ Canción»." })));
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
    if (!arrastre && (cambiaron || !igual(unida, enviada))) pintarPlaylists();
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

async function nueva() {
  const nombre = await pedirDato("Nueva playlist", "Nombre (por ejemplo, el evento y la fecha)", "", "Crear");
  if (!nombre) return null;
  const p = { id: "p" + Date.now(), nombre, items: [] };
  playlists.push(p);
  actual = p.id;
  guardar();
  pintarPlaylists();
  return p;
}

async function agregar(c) {
  const p = playlistActual() || await nueva();
  if (p) conDeshacer(`Agregada a «${p.nombre}»`, () => p.items.push({ cancion: c.ruta }));
}

function mover(i, paso) {
  const items = playlistActual().items, j = i + paso;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  guardar();
  pintarPlaylists();
  $("items").children[j].querySelector(".asa").focus();
}

async function pedirLugar(i, titulo) {
  const total = playlistActual().items.length;
  const n = parseInt(await pedirDato(`Mover «${titulo}»`, `Lugar (de 1 a ${total})`, i + 1, "Mover", { type: "number", inputMode: "numeric", min: 1, max: total }), 10);
  if (!Number.isNaN(n)) llevar(i, n - 1, titulo);
}

// Lleva la canción del lugar `de` al lugar `a` (empezando en 0), con «Deshacer».
function llevar(de, a, titulo) {
  const items = playlistActual().items;
  a = Math.max(0, Math.min(items.length - 1, a));
  if (a === de) return pintarPlaylists();
  conDeshacer(`Moviste «${titulo}» al lugar ${a + 1}`, () => items.splice(a, 0, ...items.splice(de, 1)));
}

// ---------- Arrastrar con el dedo o el ratón: la lista se reacomoda mientras arrastras ----------
let arrastre = null;  // { li, desde, y, y0, movida }

function empezarArrastre(e, li, i) {
  if (e.button || arrastre) return;
  arrastre = { li, desde: i, y: e.clientY, y0: e.clientY, movida: false };
  li.arrastrada = false;
}

function seguirArrastre(e) {
  if (!arrastre) return;
  arrastre.y = e.clientY;
  if (arrastre.movida || Math.abs(arrastre.y - arrastre.y0) < 6) return;
  arrastre.movida = arrastre.li.arrastrada = true;
  arrastre.li.classList.add("arrastrando");
  requestAnimationFrame(acomodar);
}

// Se mueven las vecinas, no la que llevas: así el dedo no la suelta. Cerca del borde, la lista se desplaza sola.
function acomodar() {
  if (!arrastre) return;
  const { li, y } = arrastre, lista = $("items"), r = lista.getBoundingClientRect(), medio = (x) => { const c = x.getBoundingClientRect(); return c.top + c.height / 2; };
  if (y < r.top + 48) lista.scrollTop -= 9; else if (y > r.bottom - 48) lista.scrollTop += 9;
  while (li.previousElementSibling && y < medio(li.previousElementSibling)) li.after(li.previousElementSibling);
  while (li.nextElementSibling && y > medio(li.nextElementSibling)) li.before(li.nextElementSibling);
  [...lista.children].forEach((x, k) => { x.querySelector(".num").textContent = k + 1; });
  requestAnimationFrame(acomodar);
}

function terminarArrastre(soltada) {
  if (!arrastre) return;
  const { li, desde, movida } = arrastre, a = [...$("items").children].indexOf(li);
  arrastre = null;
  if (!movida) return;
  if (soltada) llevar(desde, a, li.querySelector(".titulo").textContent);
  else pintarPlaylists();  // se canceló: vuelve como estaba
}

function pintarPlaylists() {
  const sel = $("lista");
  sel.replaceChildren(...playlists.map((p) => el("option", { value: p.id, textContent: p.nombre })));
  if (!playlistActual()) actual = playlists[0]?.id ?? null;
  local.guardar("abierta", actual);
  sel.value = actual ?? "";
  const p = playlistActual(), n = p?.items.length || 0;
  sel.disabled = !p;
  $("nombre-vista").textContent = n ? `Playlist · ${n}` : "Playlist";
  $("items").hidden = !n;
  $("vacio").hidden = !!n;
  $("nueva").hidden = !!p;
  $("texto-vacio").textContent = p ? "Esta playlist está vacía. Busca una canción y agrégala, o pega una lista completa."
    : "Arma tu primera playlist: ponle el nombre del evento y agrégale canciones.";
  const primera = p ? p.items.findIndex((it) => porRuta.has(it.cancion)) : -1;
  $("tocar").hidden = primera < 0;
  if (primera >= 0) $("tocar").href = direccionVer(porRuta.get(p.items[primera].cancion), p, primera);
  const faltan = p ? p.items.filter((it) => !porRuta.has(it.cancion)).length : 0;
  $("cuenta-lista").textContent = p ? cuantas(n) + (faltan ? ` · ${faltan} sin acordes` : "") : "";
  $("items").replaceChildren(...(p?.items || []).map((it, i) => filaPlaylist(p, it, i)));
}

function filaPlaylist(p, it, i) {
  const c = porRuta.get(it.cancion), titulo = c ? c.titulo : (it.texto || it.cancion);
  const detalle = [...(c ? [c.artista, c.estilo] : ["Sin acordes todavía"]), it.nota].filter(Boolean).join(" · ");
  const pdf = c && opcionPdf(c, it, p, i), editar = c && opcionEditar(c);
  const buscarla = () => { $("q").value = titulo; $("coleccion").value = ""; irA("buscar"); buscar(); $("q").focus(); };
  const asa = el("button", { type: "button", className: "asa", title: "Arrastra para mover, o toca para escribir el lugar",
    ariaLabel: `Lugar ${i + 1}: «${titulo}». Flechas para mover, Enter para escribir el lugar` }, el("span", { className: "num", textContent: i + 1 }));
  const li = el("li", { className: c ? "" : "pendiente" }, asa,
    c ? el("a", { className: "info", href: direccionVer(c, p, i) }, ...nombreYDetalle(titulo, detalle))
      : el("div", { className: "info" }, ...nombreYDetalle(titulo, detalle)),
    aLaVista(pdf), aLaVista(editar),
    c ? botonTono(c, it) : el("button", { type: "button", textContent: "Buscar", onclick: buscarla }),
    botonIcono("puntos", `Más opciones de «${titulo}»`, { onclick: (e) => abrirMenu(titulo, [
      c && { texto: "Ver", icono: "nota", href: direccionVer(c, p, i) }, pdf, editar,
      i > 0 && { texto: "Subir", icono: "subir", accion: () => mover(i, -1) },
      i < p.items.length - 1 && { texto: "Bajar", icono: "bajar", accion: () => mover(i, 1) },
      p.items.length > 1 && { texto: "Cambiar de lugar…", icono: "mover", accion: () => pedirLugar(i, titulo) },
      { texto: "Quitar de la playlist", icono: "borrar", peligro: true, accion: () => conDeshacer(`Quitaste «${titulo}»`, () => p.items.splice(i, 1)) }], e.currentTarget) }));
  asa.onpointerdown = (e) => empezarArrastre(e, li, i);
  asa.onclick = () => { if (!li.arrastrada) pedirLugar(i, titulo); };
  asa.onkeydown = (e) => { const paso = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (paso) { e.preventDefault(); mover(i, paso); } };
  return li;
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

// ---------- Agregar un PDF o una imagen tal cual ----------
let elegido = null;

function elegirArchivo() {
  elegido = $("archivo").files[0];
  $("archivo").value = "";  // para poder escoger el mismo otra vez
  if (!elegido) return;
  $("nombre-archivo").textContent = elegido.name;
  $("titulo-archivo").value = elegido.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim().slice(0, 120);
  $("artista-archivo").value = $("estado-archivo").textContent = "";
  $("agregar-archivo").showModal();
}

async function agregarArchivo(e) {
  e.preventDefault();
  const titulo = $("titulo-archivo").value.trim(), estado = $("estado-archivo");
  if (!titulo) { estado.textContent = "Ponle un título."; return; }
  $("hacer-archivo").disabled = true;
  estado.textContent = "Guardando…";
  try {
    await guardarArchivo(elegido, titulo, $("artista-archivo").value.trim());
    canciones = await leerCanciones();
    indexar();
    $("coleccion").value = "";
    $("q").value = titulo;  // queda a la vista para agregarlo a la playlist
    buscar();
    $("agregar-archivo").close();
    $("estado").textContent = `Guardado: «${titulo}»`;
    programarSync(1500);
  } catch (err) {
    estado.textContent = err instanceof ErrorEdicion ? err.message : "No se pudo guardar en este equipo.";
  } finally { $("hacer-archivo").disabled = false; }
}

async function quitarArchivo(c) {
  if (!await confirmar(`¿Borrar «${c.titulo}»?`, "Se borra de todos tus equipos y no se puede deshacer.", "Borrar")) return;
  await borrarArchivo(c.ruta);
  canciones = await leerCanciones();
  indexar();
  buscar();
  pintarPlaylists();
  programarSync(500);
}

// ---------- Pegar una canción con acordes: se convierte y se abre en el editor para revisarla ----------
function convertir(e) {
  e.preventDefault();
  const r = convertirTexto($("texto-convertir").value, $("modo-convertir").value, !!$("resumir-convertir").value), estado = $("estado-convertir");
  if (!r) { estado.textContent = "No encontré acordes en ese texto. Copia también las líneas de acordes que van encima de la letra."; return; }
  if (r.compases.length > 500) { estado.textContent = "Son demasiados compases (máximo 500). Pega una sola canción."; return; }
  const { tono, compases, tonoEscrito, juntos, dudosos, resumidos, letra, sinAcordes } = r;
  sessionStorage.setItem("borrador", JSON.stringify({ tonoEscrito, juntos, dudosos, resumidos, sinAcordes, cancion: {
    titulo: $("titulo-convertir").value.trim(), compositor: $("artista-convertir").value.trim(), estilo: "", tempo: "", tono, compases, ...(letra && { letra }) } }));
  location.href = "editor.html?borrador=1";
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

async function agregarLista(e) {
  e.preventDefault();
  if (!parejas.length) return;
  const p = playlistActual() || await nueva();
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
  irA("playlist");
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
        if (c.archivo) {
          const datos = await abrirArchivo(c.ruta);
          const archivo = await (await carpeta.getFileHandle(base + (c.tipo === "PDF" ? ".pdf" : ".jpg"), { create: true })).createWritable();
          await archivo.write(datos);
          await archivo.close();
          hechos++;
          continue;
        }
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
    if (!await confirmar(EN_MAC ? "¿Quitar la clave de esta Mac?" : "¿Quitar la clave de este equipo?", EN_MAC ? "Las playlists se quedan, pero dejan de sincronizarse."
      : "También se borran de aquí las canciones y los cambios que no se hayan sincronizado.", "Quitar")) return;
    await olvidarClave();
    location.reload();
  };
  const abrir = (id) => { $("estado-" + id).textContent = ""; $(id).showModal(); };
  $("abrir-agregar").onclick = (e) => abrirMenu("Agregar una canción", [
    { texto: "Pegar acordes de una página", icono: "pegar", accion: () => abrir("convertir") },
    { texto: "Escribirla desde cero", icono: "nota", href: "editor.html" },
    { texto: "Agregar archivo (PDF o imagen)", icono: "archivo", accion: () => $("archivo").click() },
    { texto: "Importar de iReal", icono: "bajar_a", accion: () => abrir("importar") }], e.currentTarget);
  $("archivo").addEventListener("change", elegirArchivo);
  $("cerrar-archivo").onclick = () => $("agregar-archivo").close();
  $("form-archivo").addEventListener("submit", agregarArchivo);
  $("cerrar-convertir").onclick = () => $("convertir").close();
  $("form-convertir").addEventListener("submit", convertir);
  $("cerrar-importar").onclick = () => $("importar").close();
  $("form-importar").addEventListener("submit", importar);
  $("q").addEventListener("input", buscar);
  $("coleccion").addEventListener("change", buscar);
  $("lista").addEventListener("change", (e) => { actual = e.target.value; pintarPlaylists(); });
  addEventListener("pointermove", seguirArrastre);
  addEventListener("pointerup", () => terminarArrastre(true));
  addEventListener("pointercancel", () => terminarArrastre(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape") terminarArrastre(false); });
  for (const b of document.querySelectorAll("[data-ir]")) b.onclick = () => irA(b.dataset.ir);
  const exportarPdf = () => {
    if (!EN_MAC) { location.href = "ver.html?" + new URLSearchParams({ lista: actual, todo: 1, pdf: 1 }); return; }
    $("estado-exportar").textContent = ""; $("exportar").showModal(); };
  $("cerrar-exportar").onclick = () => $("exportar").close();
  $("form-exportar").addEventListener("submit", exportar);
  const pegarLista = $("abrir-pegar").onclick = () => {
    $("estado-pegar").textContent = "";
    $("agregar-pegar").textContent = playlistActual() ? `Agregar a «${playlistActual().nombre}»` : "Crear playlist y agregar";
    $("pegar").showModal();
  };
  $("cerrar-pegar").onclick = () => $("pegar").close();
  $("buscar-pegar").onclick = buscarLista;
  $("form-pegar").addEventListener("submit", agregarLista);
  $("nueva").onclick = nueva;
  const renombrar = async () => {
    const p = playlistActual(), nombre = await pedirDato("Renombrar playlist", "Nombre", p.nombre, "Guardar");
    if (nombre) { p.nombre = nombre; guardar(); pintarPlaylists(); }
  };
  const borrar = async () => {
    const p = playlistActual();
    if (await confirmar(`¿Borrar la playlist «${p.nombre}»?`, "Las canciones no se borran.", "Borrar"))
      conDeshacer(`Borraste «${p.nombre}»`, () => { playlists = playlists.filter((x) => x !== p); actual = null; });
  };
  $("menu-playlist").onclick = (e) => {
    const p = playlistActual();
    abrirMenu(p ? p.nombre : "Playlists", [
      { texto: "Nueva playlist", icono: "mas", accion: nueva },
      { texto: "Pegar lista de canciones", icono: "pegar", accion: pegarLista },
      p && { texto: "Renombrar", icono: "editar", accion: renombrar },
      p && { texto: "Exportar PDF", icono: "imprimir", accion: exportarPdf, apagado: !p.items.length },
      p && { texto: "Borrar playlist", icono: "borrar", peligro: true, accion: borrar }], e.currentTarget);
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
  // Al volver de una canción, todo sigue como lo dejaste.
  $("q").value = recordado("q") || "";
  $("coleccion").value = recordado("coleccion") || "";
  if ($("coleccion").selectedIndex < 0) $("coleccion").value = "";
  irA(recordado("vista") || "buscar");
  if (matchMedia("(hover: hover)").matches) $("q").focus();
  buscar();
  pintarPlaylists();
  programarSync();
  if (EN_MAC) return;
  navigator.serviceWorker?.register("sw.js");
  navigator.storage?.persist?.();
  if (!local.leer("clave")) abrirClave();
}
iniciar();
