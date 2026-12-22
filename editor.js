"use strict";
// Editor de canciones: compases, acordes (notación interna de iReal) y datos de la canción.
// Sin innerHTML: todo se construye con el() y textContent.
const $ = (id) => document.getElementById(id);
const MAX_ACORDES = 8, MAX_PILA = 200;
const TONOS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
  "C-", "C#-", "D-", "Eb-", "E-", "F-", "F#-", "G-", "G#-", "A-", "Bb-", "B-"];
const SECCIONES = ["A", "B", "C", "D", "Intro", "Verso"];
const OPC_COMPAS = ["2/4", "3/4", "4/4", "5/4", "6/4", "7/4", "2/2", "3/8", "6/8", "9/8", "12/8"];
const OPC_IZQ = [["|", "Normal"], ["[", "Doble ["], ["{", "Repetir desde {"]];
const OPC_DER = [["|", "Normal"], ["]", "Doble ]"], ["}", "Repetir hasta }"], ["Z", "Final Z"]];
const OPC_CASILLA = [["", "Ninguna"], ["1.", "1."], ["2.", "2."], ["3.", "3."]];
const IZQ_CLASE = { "[": "izq-doble", "{": "izq-rep" };
const DER_CLASE = { "]": "der-doble", "}": "der-rep", "Z": "der-final" };
// [etiqueta, código]. El primero (mayor) va visible; el resto en «Calidades del acorde».
const CALIDADES = [["mayor", ""], ["Δ7", "^7"], ["-7", "-7"], ["ø7", "h7"], ["o7", "o7"], ["7", "7"], ["-", "-"], ["o", "o"],
  ["+", "+"], ["6", "6"], ["6/9", "69"], ["9", "9"], ["7alt", "7alt"], ["7b9", "7b9"], ["7#9", "7#9"], ["7sus", "7sus"],
  ["Δ7#11", "^7#11"], ["Δ7b5", "^7b5"], ["Δ7#5", "^7#5"], ["Δ7#9", "^7#9"], ["Δ9", "^9"], ["Δ9#11", "^9#11"],
  ["Δ13", "^13"], ["Δ13#11", "^13#11"], ["-9", "-9"], ["-6", "-6"], ["-6/9", "-69"], ["-7b6", "-7b6"], ["-9b6", "-9b6"],
  ["-11", "-11"], ["-13", "-13"], ["-b6", "-b6"], ["-#5", "-#5"], ["ø9", "h9"], ["-Δ7", "-^7"], ["-Δ9", "-^9"],
  ["-Δ11", "-^11"], ["-Δ13", "-^13"], ["oΔ7", "o^7"], ["sus2", "sus2"], ["sus4", "sus4"], ["add2", "add2"],
  ["add4", "add4"], ["5", "5"], ["-add2", "-add2"], ["-add4", "-add4"], ["7b9sus", "7b9sus"], ["7b9b13sus", "7b9b13sus"],
  ["7add3sus", "7susadd3"], ["9sus", "9sus"], ["13sus", "13sus"], ["7#11", "7#11"], ["7b5", "7b5"], ["7#5", "7#5"],
  ["7b13", "7b13"], ["7#9#11", "7#9#11"], ["7#9b5", "7#9b5"], ["7#9#5", "7#9#5"], ["7b9#11", "7b9#11"], ["7b9b5", "7b9b5"],
  ["7b9#9", "7b9#9"], ["7b9b13", "7b9b13"], ["7b9#5", "7b9#5"], ["7(13 add)", "7add13"], ["9#11", "9#11"],
  ["9b5", "9b5"], ["9#5", "9#5"], ["13", "13"], ["13#11", "13#11"], ["13#9", "13#9"], ["13b9", "13b9"]];

let cancion = null, meta = { editada: false, nueva: true }, ruta = null, sel = 0;
let guardadoJSON = "", pila = [], tecleando = false, tTecleo = null, pendienteBajo = false;

// ---------- Utilidades ----------
function el(tag, props = {}, ...hijos) {
  const { attrs, data, ...resto } = props;
  const e = document.createElement(tag);
  Object.assign(e, resto);
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (data) Object.assign(e.dataset, data);
  for (const h of hijos) if (h != null) e.append(h);
  return e;
}

const nuevoCompas = () => ({ acordes: [], izq: "|", der: "|", seccion: "", compas_tiempo: "", casilla: "",
  segno: false, coda: false, fermata: false, repite: false, comentarios: [] });
const nuevaCancion = () => ({ titulo: "", compositor: "", estilo: "", tempo: "", tono: "C",
  compases: Array.from({ length: 8 }, () => nuevoCompas()) });
const compas = () => cancion.compases[sel];
const ultimoAcorde = () => { const a = compas().acordes; return a[a.length - 1]; };
const etiquetaTono = (t) => (t.endsWith("-") ? t.slice(0, -1) + "m" : t);
const mostrarCalidad = (q) => q.replace(/\^/g, "Δ").replace(/h/g, "ø");
const hayCambios = () => JSON.stringify(cancion) !== guardadoJSON;

// Separa "C-7/Bb" en raíz, calidad y bajo. "N.C." queda como calidad sin raíz.
function partir(txt) {
  let bajo = "";
  const m = txt.match(/\/([A-G][b#]?)$/);
  if (m) { bajo = m[1]; txt = txt.slice(0, -m[0].length); }
  const r = txt.match(/^[A-G][b#]?/);
  if (!r) return { raiz: "", calidad: txt, bajo };
  return { raiz: r[0], calidad: txt.slice(r[0].length), bajo };
}
const juntar = (p) => p.raiz + p.calidad + (p.bajo ? "/" + p.bajo : "");

function mensaje(t) { $("mensaje").textContent = t; }
function estadoTexto(t, enlace) { $("estado").replaceChildren(t, ...(enlace ? [" ", enlace] : [])); }
function setVal(id, v) { const e = $(id); if (e.value !== v) e.value = v; }
function llenar(id, opciones) { $(id).replaceChildren(...opciones.map(([v, t]) => el("option", { value: v, textContent: t }))); }
function irAlCompas() { document.querySelector(".compas.sel")?.scrollIntoView({ block: "nearest" }); }

// ---------- Deshacer ----------
function empujar() {
  pila.push(JSON.stringify(cancion));
  if (pila.length > MAX_PILA) pila.shift();
}
function cambiar(fn) { empujar(); tecleando = false; fn(); renderTodo(); }
// Para texto: un solo paso de deshacer por cada pausa de escritura (1 segundo).
function editarTexto(fn) {
  if (!tecleando) { empujar(); tecleando = true; }
  fn();
  clearTimeout(tTecleo);
  tTecleo = setTimeout(() => { tecleando = false; }, 1000);
  renderTodo();
}
function deshacer() {
  if (!pila.length) return mensaje("No hay nada que deshacer.");
  cancion = JSON.parse(pila.pop());
  tecleando = false;
  sel = Math.min(sel, cancion.compases.length - 1);
  pendienteBajo = false;
  mensaje("Deshecho.");
  renderTodo();
}

function seleccionar(i) {
  sel = i;
  pendienteBajo = false;
  mensaje("");
  renderTodo();
  irAlCompas();
}
function mover(dx) {
  const n = Math.min(Math.max(sel + dx, 0), cancion.compases.length - 1);
  if (n !== sel) seleccionar(n);
}

// ---------- Dibujo ----------
function renderTodo() {
  renderCampos();
  renderCuadricula();
  renderHerramientas();
  renderTeclado();
  renderBotones();
  renderCabecera();
}

function renderCabecera() {
  $("titulo-cabecera").textContent = cancion.titulo || "Canción nueva";
}

function renderCampos() {
  setVal("campo-titulo", cancion.titulo || "");
  setVal("campo-artista", cancion.compositor || "");
  setVal("campo-estilo", cancion.estilo || "");
  setVal("campo-tempo", cancion.tempo || "");
  const tono = $("campo-tono");
  if (![...tono.options].some((o) => o.value === cancion.tono)) {
    tono.append(el("option", { value: cancion.tono, textContent: cancion.tono }));
  }
  tono.value = cancion.tono;
}

function pintarAcorde(a) {
  const p = partir(a.txt);
  if (!p.raiz) return el("span", { className: "acorde" }, el("b", { textContent: p.calidad }));
  return el("span", { className: "acorde" },
    el("b", { textContent: p.raiz }),
    p.calidad ? el("sup", { textContent: mostrarCalidad(p.calidad) }) : null,
    p.bajo ? el("span", { className: "bajo", textContent: "/" + p.bajo }) : null);
}

function pintarCompas(m, i) {
  const clases = ["compas"];
  if (IZQ_CLASE[m.izq]) clases.push(IZQ_CLASE[m.izq]);
  if (DER_CLASE[m.der]) clases.push(DER_CLASE[m.der]);
  if (i === sel) clases.push("sel");
  const marcas = [m.segno && "§", m.coda && "⊕", m.fermata && "𝄐"].filter(Boolean).join(" ");
  return el("div", { className: clases.join(" "), onclick: () => seleccionar(i),
      attrs: { "aria-label": `Compás ${i + 1}`, "aria-current": String(i === sel) } },
    el("div", { className: "arriba" },
      el("span", { className: "tiempo", textContent: m.compas_tiempo || "" }),
      el("span", { className: "casilla", textContent: m.casilla || "" }),
      el("span", { className: "marcas", textContent: marcas })),
    el("div", { className: "acordes" },
      ...(m.repite ? [el("span", { className: "repite", textContent: "%" })] : (m.acordes || []).map(pintarAcorde))),
    m.comentarios && m.comentarios.length ? el("div", { className: "comentario", textContent: m.comentarios.join(" · ") }) : null);
}

function renderCuadricula() {
  const filas = [];
  let fila = null, en = 0;
  cancion.compases.forEach((m, i) => {
    if (!fila || m.seccion || en === 4) {
      fila = el("div", { className: "fila" });
      filas.push(fila);
      en = 0;
      if (m.seccion) fila.append(el("div", { className: "seccion", textContent: m.seccion }));
    }
    fila.append(pintarCompas(m, i));
    en++;
  });
  $("cuadricula").replaceChildren(...filas);
}

function renderHerramientas() {
  const m = compas();
  $("tit-compas").textContent = `Compás ${sel + 1} de ${cancion.compases.length}`;
  setVal("sel-seccion", m.seccion || "");
  setVal("sel-compas", m.compas_tiempo || "");
  setVal("sel-izq", m.izq);
  setVal("sel-der", m.der);
  setVal("sel-casilla", m.casilla || "");
  $("chk-segno").checked = !!m.segno;
  $("chk-coda").checked = !!m.coda;
  $("chk-fermata").checked = !!m.fermata;
  $("btn-repite").setAttribute("aria-pressed", String(!!m.repite));
  setVal("inp-comentario", (m.comentarios || []).join(" · "));
  $("btn-borrar-compas").disabled = cancion.compases.length <= 1;
}

function renderTeclado() {
  $("btn-barra").classList.toggle("activo", pendienteBajo);
  const ult = ultimoAcorde();
  const cal = ult && ult.txt !== "N.C." ? partir(ult.txt).calidad : null;
  for (const b of document.querySelectorAll("#calidades button")) {
    b.setAttribute("aria-pressed", String(cal !== null && b.dataset.codigo === cal));
  }
}

function renderBotones() {
  for (const b of document.querySelectorAll('[data-accion="deshacer"]')) b.disabled = !pila.length;
  document.querySelector('[data-accion="original"]').hidden = !(meta.editada && !meta.nueva);
  document.querySelector('[data-accion="borrar"]').hidden = !(meta.nueva && ruta);
}

// ---------- Acordes (teclado) ----------
function anadirRaiz(letra) {
  const m = compas();
  const ult = ultimoAcorde();
  if (pendienteBajo && ult) {
    pendienteBajo = false;
    if (ult.txt === "N.C.") return mensaje("El N.C. no lleva bajo.");
    cambiar(() => { const p = partir(ult.txt); p.bajo = letra; ult.txt = juntar(p); });
    return mensaje("");
  }
  pendienteBajo = false;
  if (m.acordes.length >= MAX_ACORDES) return mensaje(`Ya hay ${MAX_ACORDES} acordes en este compás.`);
  cambiar(() => { m.repite = false; m.acordes.push({ txt: letra, alt: "" }); });
  mensaje("");
}

function anadirCalidad(codigo) {
  const ult = ultimoAcorde();
  pendienteBajo = false;
  if (!ult) return mensaje("Primero escribe una nota (C, D, E…).");
  if (ult.txt === "N.C.") return mensaje("El N.C. no tiene calidad.");
  cambiar(() => { const p = partir(ult.txt); p.calidad += codigo; ult.txt = juntar(p); });
  mensaje("");
}

function ponerCalidad(codigo) {
  const ult = ultimoAcorde();
  pendienteBajo = false;
  if (!ult) return mensaje("Primero escribe una nota (C, D, E…).");
  if (ult.txt === "N.C.") return mensaje("El N.C. no tiene calidad.");
  cambiar(() => { const p = partir(ult.txt); p.calidad = codigo; ult.txt = juntar(p); });
  mensaje("");
}

function accidental(acc) {
  const ult = ultimoAcorde();
  if (!ult || ult.txt === "N.C.") return mensaje("Primero escribe una nota (C, D, E…).");
  const p = partir(ult.txt);
  const enBajo = !!p.bajo;
  const actual = enBajo ? p.bajo : p.raiz;
  if (!actual) return mensaje("Esa nota no se puede cambiar.");
  // Pulsar el mismo accidental otra vez lo quita.
  const nuevo = actual.slice(1) === acc ? "" : acc;
  cambiar(() => {
    if (enBajo) p.bajo = actual[0] + nuevo;
    else p.raiz = actual[0] + nuevo;
    ult.txt = juntar(p);
  });
  mensaje("");
}

function barra() {
  if (!ultimoAcorde()) return mensaje("Primero escribe una nota (C, D, E…).");
  pendienteBajo = !pendienteBajo;
  mensaje(pendienteBajo ? "Ahora pulsa la nota del bajo (C, D, E…)." : "");
  renderTeclado();
}

function anadirNC() {
  const m = compas();
  pendienteBajo = false;
  if (m.acordes.length >= MAX_ACORDES) return mensaje(`Ya hay ${MAX_ACORDES} acordes en este compás.`);
  cambiar(() => { m.repite = false; m.acordes.push({ txt: "N.C.", alt: "" }); });
  mensaje("");
}

function quitarUltimo() {
  const m = compas();
  pendienteBajo = false;
  if (!m.acordes.length) return mensaje("No hay acordes que quitar en este compás.");
  cambiar(() => { m.acordes.pop(); });
  mensaje("");
}

// ---------- Compases ----------
function siguiente() {
  pendienteBajo = false;
  if (sel < cancion.compases.length - 1) return seleccionar(sel + 1);
  cambiar(() => { cancion.compases.push(nuevoCompas()); sel = cancion.compases.length - 1; });
  irAlCompas();
}

function insertarAntes() {
  cambiar(() => { cancion.compases.splice(sel, 0, nuevoCompas()); });
  irAlCompas();
}

function insertarDespues() {
  cambiar(() => { cancion.compases.splice(sel + 1, 0, nuevoCompas()); sel++; });
  irAlCompas();
}

function borrarCompas() {
  if (cancion.compases.length <= 1) return mensaje("Debe quedar al menos un compás.");
  cambiar(() => {
    cancion.compases.splice(sel, 1);
    sel = Math.min(sel, cancion.compases.length - 1);
  });
  mensaje("");
  irAlCompas();
}

// ---------- Guardar y borrar (nube.js decide dónde) ----------
async function guardar() {
  const botones = document.querySelectorAll('[data-accion="guardar"]');
  botones.forEach((b) => { b.disabled = true; });
  estadoTexto("Guardando…");
  try {
    ruta = await guardarCancion(ruta, cancion);
    if (!meta.nueva) meta.editada = true;
    history.replaceState(null, "", "?" + new URLSearchParams({ ruta }));
    guardadoJSON = JSON.stringify(cancion);
    estadoTexto(EN_MAC ? "Guardado. El PDF se está haciendo; la vista «Ver» ya tiene los cambios. " : "Guardado. ",
      el("a", { href: (EN_MAC ? "/ver?" : "ver.html?") + new URLSearchParams({ ruta }), ...(EN_MAC && { target: "_blank", rel: "noopener" }), textContent: "Ver" }));
    sincronizarGuardado().catch(() => {});  // si no hay internet, se manda al volver a la lista
  } catch (e) {
    estadoTexto(e instanceof ErrorEdicion ? e.message : EN_MAC ? "No se pudo guardar (¿está abierto el servidor?)." : "No se pudo guardar en este equipo.");
  } finally {
    botones.forEach((b) => { b.disabled = false; });
    renderBotones();
  }
}

async function borrarGuardada() {
  try {
    await borrarEdicion(ruta);
    return true;
  } catch (e) {
    estadoTexto(e instanceof ErrorEdicion ? e.message : "No se pudo borrar.");
    return false;
  }
}

async function volverOriginal() {
  if (!confirm("¿Volver a la versión original? Se pierden los cambios de esta canción.")) return;
  if (await borrarGuardada()) { guardadoJSON = JSON.stringify(cancion); location.reload(); }
}

async function borrarCancion() {
  if (!confirm("¿Borrar esta canción? No se puede deshacer.")) return;
  if (await borrarGuardada()) { guardadoJSON = JSON.stringify(cancion); location.href = "./"; }
}

function volverLista() {
  if (hayCambios() && !confirm("Hay cambios sin guardar. ¿Salir sin guardar?")) return;
  guardadoJSON = JSON.stringify(cancion);
  location.href = "./";
}

const acciones = { deshacer, guardar, volver: volverLista, original: volverOriginal, borrar: borrarCancion };

// ---------- Inicio ----------
function conectarTexto(id, fn) {
  $(id).addEventListener("input", (e) => editarTexto(() => fn(e.target.value)));
  $(id).addEventListener("change", () => { tecleando = false; });
}

function conectarSelect(id, clave) {
  $(id).addEventListener("change", (e) => cambiar(() => { compas()[clave] = e.target.value; }));
}

function conectarCheck(id, clave) {
  $(id).addEventListener("change", (e) => cambiar(() => { compas()[clave] = e.target.checked; }));
}

function conectarTodo() {
  llenar("campo-tono", TONOS.map((t) => [t, etiquetaTono(t)]));
  llenar("sel-compas", [["", "Ninguno"], ...OPC_COMPAS.map((x) => [x, x])]);
  llenar("sel-izq", OPC_IZQ);
  llenar("sel-der", OPC_DER);
  llenar("sel-casilla", OPC_CASILLA);
  $("lista-secciones").replaceChildren(...SECCIONES.map((s) => el("option", { value: s })));

  $("calidades").replaceChildren(...CALIDADES.map(([txt, cod]) =>
    el("button", { type: "button", className: "tecla", textContent: txt, data: { codigo: cod }, onclick: () => ponerCalidad(cod) })));

  conectarTexto("campo-titulo", (v) => { cancion.titulo = v; });
  conectarTexto("campo-artista", (v) => { cancion.compositor = v; });
  conectarTexto("campo-estilo", (v) => { cancion.estilo = v; });
  conectarTexto("campo-tempo", (v) => { cancion.tempo = v; });
  $("campo-tono").addEventListener("change", (e) => cambiar(() => { cancion.tono = e.target.value; }));

  for (const b of document.querySelectorAll("[data-nota]")) b.addEventListener("click", () => anadirRaiz(b.dataset.nota));
  for (const b of document.querySelectorAll("[data-tecla]")) b.addEventListener("click", () => anadirCalidad(b.dataset.tecla));
  $("btn-bemol").addEventListener("click", () => accidental("b"));
  $("btn-sostenido").addEventListener("click", () => accidental("#"));
  $("btn-barra").addEventListener("click", barra);
  $("btn-nc").addEventListener("click", anadirNC);
  $("btn-quitar").addEventListener("click", quitarUltimo);
  $("btn-siguiente").addEventListener("click", siguiente);

  conectarTexto("sel-seccion", (v) => { compas().seccion = v; });
  conectarTexto("inp-comentario", (v) => { compas().comentarios = v ? [v] : []; });
  conectarSelect("sel-compas", "compas_tiempo");
  conectarSelect("sel-izq", "izq");
  conectarSelect("sel-der", "der");
  conectarSelect("sel-casilla", "casilla");
  conectarCheck("chk-segno", "segno");
  conectarCheck("chk-coda", "coda");
  conectarCheck("chk-fermata", "fermata");
  $("btn-repite").addEventListener("click", () => cambiar(() => {
    const m = compas();
    m.repite = !m.repite;
    if (m.repite) m.acordes = [];
  }));
  $("btn-insertar-antes").addEventListener("click", insertarAntes);
  $("btn-insertar-despues").addEventListener("click", insertarDespues);
  $("btn-borrar-compas").addEventListener("click", borrarCompas);

  for (const b of document.querySelectorAll("[data-accion]")) {
    b.addEventListener("click", () => acciones[b.dataset.accion]());
  }

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return deshacer();
    }
    if (!cancion || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest("input,textarea,select,button")) return;
    if (/^[a-gA-G]$/.test(e.key)) { e.preventDefault(); anadirRaiz(e.key.toUpperCase()); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); mover(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mover(-4); }
    else if (e.key === "ArrowDown") { e.preventDefault(); mover(4); }
    else if (e.key === "Backspace") { e.preventDefault(); quitarUltimo(); }
    else if (e.key === "Enter") { e.preventDefault(); siguiente(); }
  });

  window.addEventListener("beforeunload", (e) => {
    if (cancion && hayCambios()) { e.preventDefault(); e.returnValue = ""; }
  });
}

function noEncontrada() {
  document.getElementById("editor").hidden = true;
  for (const b of document.querySelectorAll("[data-accion]")) {
    if (b.dataset.accion !== "volver") b.hidden = true;
  }
  estadoTexto("No encontré esa canción. ", el("a", { href: "./", textContent: "Volver a la lista" }));
}

async function iniciar() {
  conectarTodo();
  const r0 = new URLSearchParams(location.search).get("ruta");
  if (r0) {
    try {
      const d = await abrirCancion(r0);
      if (!Array.isArray(d.compases) || !d.compases.length) throw new Error("formato");
      meta = { editada: !!d.editada, nueva: !!d.nueva };
      delete d.editada;
      delete d.nueva;
      cancion = d;
      ruta = r0;
    } catch {
      return noEncontrada();
    }
  } else {
    cancion = nuevaCancion();
  }
  guardadoJSON = JSON.stringify(cancion);
  renderTodo();
}

iniciar();
