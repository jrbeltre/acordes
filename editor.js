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
// Salen todas en el panel «Calidad», escritas igual que en la canción.
const CALIDADES = ["", "^7", "-7", "h7", "o7", "7", "-", "o", "+", "6", "69", "9", "7alt", "7b9", "7#9", "7sus", "^7#11", "^7b5", "^7#5", "^7#9", "^9", "^9#11",
  "^13", "^13#11", "-9", "-6", "-69", "-7b6", "-9b6", "-11", "-13", "-b6", "-#5", "h9", "-^7", "-^9", "-^11", "-^13", "o^7", "sus2", "sus4", "add2", "add4", "5",
  "-add2", "-add4", "7b9sus", "7b9b13sus", "7susadd3", "9sus", "13sus", "7#11", "7b5", "7#5", "7b13", "7#9#11", "7#9b5", "7#9#5", "7b9#11", "7b9b5", "7b9#9",
  "7b9b13", "7b9#5", "7add13", "9#11", "9b5", "9#5", "13", "13#11", "13#9", "13b9"];
const COMUNES = ["", "-", "7", "-7", "^7", "h7", "o7", "7sus", "sus4", "6", "9", "7b9", "+", "add2"];  // a la vista, al lado de las notas

let cancion = null, meta = { editada: false, nueva: true }, ruta = null, sel = 0, cual = 1, medios = false, fig = null, rango = null, ancla = 0, copia = null;  // sel = compás escogido; cual = tiempo marcado dentro de él; medios = mostrar los medios tiempos; fig = figura marcada (null: la próxima); rango = [primero, último] compás seleccionado; copia = { que, compases }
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

// ---------- Los tiempos del compás escogido: [{ id, k }]; id = tiempo (1, 1.5, 2…) y k = su acorde, o -1 si está vacío ----------
const medidaDe = (i) => cancion.compases.slice(0, i + 1).findLast((m) => m.compas_tiempo)?.compas_tiempo;
const pulsos = () => pulsosDe(medidaDe(sel)), partesDelTiempo = () => partesDe(medidaDe(sel));
function tiemposDe(m) {
  const ts = m.acordes.map((a) => a.t);
  return conTiempos(ts, pulsos()) ? ts : repartidos(ts.length, pulsos(), partesDelTiempo());
}
function celdas() {
  const m = compas(), ts = m.acordes.length ? tiemposDe(m) : [];
  if (!ts) return [...m.acordes, ...(m.acordes.length < MAX_ACORDES ? [null] : [])].map((a, k) => ({ id: k + 1, k: a ? k : -1, suelto: true }));  // demasiados: solo en orden
  const partes = partesDelTiempo(), paso = medios ? 1 / partes : 1, ids = Array.from({ length: Math.round(pulsos() / paso) }, (_, i) => milesimas(1 + i * paso));
  // Además de los tiempos: donde ya hay un acorde y donde empieza cada figura, para poner un acorde justo encima.
  const figuras = leerFiguras(m.ritmo), tiempos = tiemposDeFiguras(figuras, largoCompas(medidaDe(sel)));
  const enFigura = figuras.map((f, i) => (f.silencio ? 0 : milesimas(1 + tiempos[i] * pulsos()))).filter(Boolean);
  return [...new Set([...ids, ...ts, ...enFigura])].filter((t) => t < pulsos() + 1).sort((a, b) => a - b).map((id) => ({ id, k: ts.indexOf(id) }));
}
const celda = () => { const cs = celdas(); return cs.find((c) => c.id === cual) || cs.findLast((c) => c.id < cual) || cs[0]; };
const marcado = () => compas().acordes[celda().k];

// Cambia qué acordes hay o dónde entran: les pone su tiempo a todos, aplica fn y ordena.
function reacomodar(fn) {
  const m = compas(), ts = tiemposDe(m);
  if (ts) m.acordes.forEach((a, k) => { a.t = ts[k]; });
  fn(m);
  if (m.acordes.every((a) => a.t)) m.acordes.sort((a, b) => a.t - b.t);
  // Repartidos parejo (1 y 3 en un 4/4) no hace falta guardarlo: así se entiende siempre.
  const n = m.acordes.length, parejos = repartidos(n, pulsos(), partesDelTiempo());
  if (parejos && Number.isInteger(partesDelTiempo() * pulsos() / n) && m.acordes.every((a, k) => a.t === parejos[k])) m.acordes.forEach((a) => { delete a.t; });
}

const etiquetaTono = (t) => (t.endsWith("-") ? t.slice(0, -1) + "m" : t);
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
function irAlCompas() { document.querySelector("#cuadricula .sel")?.scrollIntoView({ block: "nearest" }); }

// ---------- Deshacer ----------
function empujar() {
  pila.push(JSON.stringify(cancion));
  if (pila.length > MAX_PILA) pila.shift();
}
function cambiar(fn) { empujar(); tecleando = false; fn(); cual = celda().id; ajustarRango(); renderTodo(); }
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
  cual = celda().id;
  pendienteBajo = false;
  ajustarRango();
  mensaje("Deshecho.");
  renderTodo();
}

function seleccionar(i, k = 0) {
  sel = i;
  medios = false;
  fig = null;
  cual = (celdas().find((c) => c.k === k) || celdas()[0]).id;
  pendienteBajo = false;
  mensaje("");
  renderTodo();
  irAlCompas();
}
function mover(dx) {
  const n = Math.min(Math.max(sel + dx, 0), cancion.compases.length - 1);
  if (n !== sel) seleccionar(n);
}

// ---------- Dibujo (la hoja es la misma de «Ver»: dibujarCancion, en acordes.js) ----------
function renderTodo() {
  renderCampos();
  renderCuadricula();
  renderHerramientas();
  renderTeclado();
  renderRitmo();
  renderSeleccion();
  renderBotones();
  renderCabecera();
  renderLetra();
}

function renderCabecera() {
  $("titulo-cabecera").textContent = cancion.titulo || "Canción nueva";
  $("resumen-datos").textContent = ["Tono " + etiquetaTono(cancion.tono), cancion.compositor].filter(Boolean).join(" · ");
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

function renderCuadricula() {
  const hoja = dibujarCancion({ ...cancion, compases: cancion.compases.map(acortar) }, 0, false);
  hoja.querySelectorAll(".m").forEach((e, i) => {
    e.classList.toggle("sel", i === sel);
    e.setAttribute("aria-label", `Compás ${i + 1}`);
    e.setAttribute("aria-current", String(i === sel));
    const acordes = [...e.querySelectorAll(".ac")];
    if (i === sel && !rango) acordes[celda().k]?.classList.add("marcado");
    // Se marca el acorde más cerca de donde tocaste: no hay que atinarle justo.
    const lejos = (x, t) => { const r = x.getBoundingClientRect(); return Math.hypot(Math.max(r.left - t.clientX, 0, t.clientX - r.right), Math.max(r.top - t.clientY, 0, t.clientY - r.bottom)); };
    e.onclick = (t) => (rango || t.shiftKey ? extender(i) : seleccionar(i, acordes.reduce((k, x, n) => (lejos(x, t) < lejos(acordes[k], t) ? n : k), 0)));
  });
  $("cuadricula").replaceChildren(hoja);
  pintarRango();
  const ac = hoja.querySelector(".marcado"), letras = document.createRange();
  if (ac) { letras.selectNodeContents(ac); ac.style.setProperty("--escrito", letras.getBoundingClientRect().width + "px"); }
}

// ---------- Letra ----------
const seccionesEscritas = () => [...new Set(cancion.compases.map((m) => m.seccion).filter(Boolean))];

function verVista(nombre) {
  document.body.dataset.vista = nombre;
  if (nombre === "letra" && cancion) pintarPartes();  // el alto de cada estrofa se mide cuando ya se ve
  for (const b of document.querySelectorAll("[data-vista]:not(body)")) b.setAttribute("aria-pressed", String(b.dataset.vista === nombre));
}

// La letra se escribe sobre la misma hoja de «Ver». partes = [{ nombre, texto }]; al guardar es un solo texto (ver partirLetra).
const SIN_NOMBRE = "Sin nombre", FALTA_NOMBRE = [SIN_NOMBRE, "Sin acordes"];
let partes = [];
const leerPartes = (letra) => partirLetra(letra).map((s) => ({ nombre: s.nombre, texto: s.lineas.join("\n") }));
const juntarPartes = () => (!partes.some((p) => p.texto.trim()) ? "" : partes.filter((p) => p.nombre || p.texto.trim())
  .map((p) => (p.nombre ? `[${p.nombre}]\n` : "") + p.texto.trim()).join("\n\n").trim());

function ponerLetra() {
  const letra = juntarPartes();
  if (letra) cancion.letra = letra; else delete cancion.letra;
}
const cambiarPartes = (fn) => { cambiar(() => { fn(); ponerLetra(); }); pintarPartes(); };
// Una sección sin letra (la intro) no ocupa renglón, igual que en Ver: se escribe al lado de su nombre.
function ajustarAlto(t) {
  t.classList.toggle("vacio", !t.value && partes.length > 1);
  t.style.height = "0";
  t.style.height = t.scrollHeight + "px";
}

// Lo pegado se reparte solo: por los nombres entre corchetes o, si no trae, por los espacios entre estrofas.
function repartir(i) {
  const { nombre, texto } = partes[i], estrofas = texto.trim().split(/\n\s*\n+/), renglones = texto.split("\n").filter((l) => l.trim()).length;
  const nuevas = /^\s*\[[^\]]+\]\s*$/m.test(texto) ? leerPartes(texto) : estrofas.length > 1 && renglones > estrofas.length * 1.5 ? estrofas.map((t) => ({ nombre: "", texto: t })) : null;
  if (!nuevas) return false;
  nuevas.forEach((p, k) => { p.nombre ||= k ? SIN_NOMBRE : nombre; });
  partes.splice(i, 1, ...nuevas);
  return true;
}

async function otroNombre(actual) {
  const n = await pedirDato("Nombre de la sección", "Por ejemplo: Verso 2, Coro, Puente", FALTA_NOMBRE.includes(actual) ? "" : actual, "Poner");
  return n?.replace(/[[\]]/g, "").trim().slice(0, 20) || null;
}

const opcionesDeNombre = (actual, poner) => [...seccionesEscritas().filter((n) => n !== actual).map((n) => ({ texto: n, icono: "nota", accion: () => poner(n) })),
  { texto: "Otro nombre…", icono: "editar", accion: async () => { const n = await otroNombre(actual || ""); if (n) poner(n); } }];

function agregarParte(i, ancla) {
  abrirMenu("Agregar sección", opcionesDeNombre("", (n) => {
    cambiarPartes(() => partes.splice(i, 0, { nombre: n, texto: "" }));
    $("hoja-letra").querySelectorAll("textarea")[i].focus();
  }), ancla);
}

function pintarPartes() {
  if (!partes.length) partes = [{ nombre: seccionesEscritas()[0] || "", texto: "" }];
  $("hoja-letra").style.setProperty("--letra", TAMANOS_LETRA[tamanoLetra()] + "px");
  $("hoja-letra").replaceChildren(...partes.map((p, i) => {
    const campo = el("textarea", { value: p.texto, spellcheck: false, rows: 1, placeholder: "Escribe o pega la letra", ariaLabel: `Letra de ${p.nombre || "la sección"}` });
    campo.oninput = (e) => {
      p.texto = campo.value;
      const repartida = e.inputType === "insertFromPaste" && repartir(i);
      editarTexto(ponerLetra);
      if (repartida) pintarPartes(); else ajustarAlto(campo);
    };
    campo.onchange = () => { tecleando = false; };
    const boton = el("button", { type: "button", className: FALTA_NOMBRE.includes(p.nombre) ? "falta" : "", textContent: p.nombre || "Poner nombre", title: "Cambiar esta sección", ariaHasPopup: "dialog" });
    boton.onclick = () => abrirMenu(p.nombre || "Sección", [...opcionesDeNombre(p.nombre, (n) => cambiarPartes(() => { p.nombre = n; })),
      { texto: "Agregar una sección debajo", icono: "mas", accion: () => agregarParte(i + 1, boton) },
      partes.length > 1 && { texto: "Quitar esta sección", icono: "borrar", peligro: true, accion: () => cambiarPartes(() => partes.splice(i, 1)) }], boton);
    return el("section", { className: "estrofa" }, el("h2", {}, boton), campo);
  }));
  $("hoja-letra").querySelectorAll("textarea").forEach(ajustarAlto);
}

// Avisa si la letra nombra una sección que no está en los acordes, o si falta algún nombre.
function renderLetra() {
  if (juntarPartes() !== (cancion.letra || "")) { partes = leerPartes(cancion.letra); pintarPartes(); }  // se abrió la canción o se deshizo
  const escritas = seccionesEscritas(), nombres = [...new Set(partes.map((p) => p.nombre).filter(Boolean))], faltan = partes.filter((p) => FALTA_NOMBRE.includes(p.nombre)).length;
  const sinPareja = !cancion.letra || !escritas.length ? [] : nombres.filter((n) => !FALTA_NOMBRE.includes(n) && !escritas.some((e) => mismaSeccion(e, n)));
  $("revision-letra").textContent = [faltan ? `${faltan === 1 ? "Falta el nombre de una sección" : `Falta el nombre de ${faltan} secciones`}: toca «${partes.find((p) => FALTA_NOMBRE.includes(p.nombre)).nombre}» y escógelo.` : "",
    sinPareja.length ? `No están en los acordes: ${sinPareja.join(", ")}.` : ""].filter(Boolean).join(" ");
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
  setVal("inp-sobre", m.sobre || "");
  setVal("inp-comentario", (m.comentarios || []).join(" · "));
  $("btn-borrar-compas").disabled = cancion.compases.length <= 1;
  const s = cancion.compases[sel + 1];
  $("btn-juntar").disabled = !s || !!s.seccion || s.izq !== "|" || !!s.casilla || m.der !== "|";
  $("btn-separar").disabled = m.acordes.length < 2;
}

// Los tiempos del compás escogido, uno por botón: el marcado es el que cambia el teclado.
function renderAcordes() {
  const m = compas(), cs = celdas(), esta = celda(), i = cs.indexOf(cs.find((c) => c.id === esta.id)), hayMedios = medios || m.acordes.some((a) => a.t % 1);
  $("tit-acordes").textContent = `Compás ${sel + 1}` ;
  $("mover").hidden = !marcado() || esta.suelto;
  $("btn-igual").hidden = m.acordes.length > 0 || sel === 0;
  $("btn-igual").setAttribute("aria-pressed", String(!!m.repite));
  $("mover-antes").disabled = i <= 0;
  $("mover-despues").disabled = i >= cs.length - 1;
  $("btn-medios").hidden = esta.suelto;
  $("btn-medios").textContent = partesDelTiempo() === 3 ? "Corcheas" : "1 y 2 y";
  $("btn-medios").setAttribute("aria-pressed", String(hayMedios));
  $("btn-medios").disabled = hayMedios && !medios;  // hay un acorde en un medio tiempo: no se puede esconder
  $("acordes-compas").style.setProperty("--n", cs.length);
  $("acordes-compas").replaceChildren(...cs.map((c) => {
    const a = m.acordes[c.k], numero = c.suelto ? (a ? c.id : "") : c.id % 1 === 0.5 ? "y" : c.id % 1 ? "·" : c.id;
    const b = el("button", { type: "button", className: "celda" + (a ? "" : " libre"), ariaPressed: String(c.id === esta.id), onclick: () => marcar(c.id) },
      el("small", { textContent: numero }), span("ac", ...(a ? dibujarAcorde(a.txt).filter(Boolean) : ["+"])));
    b.style.setProperty("--ancho", Math.max(1.6, anchoAcorde(b.lastChild)).toFixed(2));
    b.setAttribute("aria-label", `${c.suelto ? "Acorde" : "Tiempo"} ${String(c.id).replace(".", ",")}: ${a ? b.lastChild.textContent : "vacío"}`);
    return b;
  }));
  $("acordes-compas").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function renderTeclado() {
  renderAcordes();
  $("btn-barra").classList.toggle("activo", pendienteBajo);
  const a = marcado(), cal = a && a.txt !== "N.C." ? partir(a.txt).calidad : null;
  $("btn-quitar").disabled = !a;
  for (const b of document.querySelectorAll("[data-codigo]")) {
    b.setAttribute("aria-pressed", String(cal !== null && b.dataset.codigo === cal));
  }
}

function renderBotones() {
  for (const b of document.querySelectorAll('[data-accion="deshacer"]')) b.disabled = !pila.length;
  $("mas-opciones").hidden = !opciones().length;
}

const opciones = () => [meta.editada && !meta.nueva && { texto: "Volver al original", icono: "deshacer", peligro: true, accion: volverOriginal },
  meta.nueva && ruta && { texto: "Borrar canción", icono: "borrar", peligro: true, accion: borrarCancion }].filter(Boolean);

// En el teléfono se ve un panel a la vez; en pantallas anchas, todos.
function irAlPanel(nombre) {
  document.querySelector(".muelle").dataset.panel = nombre;
  for (const b of document.querySelectorAll("[data-panel-ir]")) b.setAttribute("aria-pressed", String(b.dataset.panelIr === nombre));
  irAlCompas();
}

// ---------- Acordes (teclado): todo cambia el tiempo marcado ----------
// Pone un acorde en el tiempo marcado, que está vacío.
function escribir(txt) {
  if (compas().acordes.length >= MAX_ACORDES) return mensaje(`Caben hasta ${MAX_ACORDES} acordes en un compás.`);
  const { id, suelto } = celda();
  cambiar(() => reacomodar((m) => { m.repite = false; m.acordes.push({ txt, alt: "", ...(!suelto && { t: id }) }); }));
}

// Lleva el acorde marcado al tiempo de al lado; si ahí hay otro, cambian de lugar.
function moverAcorde(paso) {
  const cs = celdas(), i = cs.findIndex((c) => c.id === celda().id), a = marcado(), destino = cs[i + paso];
  if (!a || !destino || destino.suelto) return;
  const otro = compas().acordes[destino.k];
  cambiar(() => { reacomodar(() => { if (otro) otro.t = cs[i].id; a.t = destino.id; }); cual = destino.id; });
}

function ponerNota(letra) {
  const a = marcado();
  if (pendienteBajo && a) {
    pendienteBajo = false;
    cambiar(() => { const p = partir(a.txt); p.bajo = letra; a.txt = juntar(p); });
    return mensaje("");
  }
  pendienteBajo = false;
  if (a) cambiar(() => { const p = partir(a.txt); a.txt = letra + (p.raiz ? p.calidad : ""); });  // solo cambia la nota; la calidad se queda
  else escribir(letra);
  mensaje("");
}

// Cambia el acorde marcado con fn({ raiz, calidad, bajo }).
function cambiarMarcado(fn) {
  const a = marcado();
  pendienteBajo = false;
  if (!a) return mensaje("Primero escribe una nota (C, D, E…).");
  if (a.txt === "N.C.") return mensaje("El N.C. no lleva eso. Escribe una nota para cambiarlo.");
  cambiar(() => { const p = partir(a.txt); fn(p); a.txt = juntar(p); });
  mensaje("");
}
const anadirCalidad = (codigo) => cambiarMarcado((p) => { p.calidad += codigo; });
const ponerCalidad = (codigo) => cambiarMarcado((p) => { p.calidad = codigo; });

// Pulsar el mismo accidental otra vez lo quita. Si hay bajo, cambia el bajo.
const accidental = (acc) => cambiarMarcado((p) => {
  const parte = p.bajo ? "bajo" : "raiz";
  if (p[parte]) p[parte] = p[parte][0] + (p[parte].slice(1) === acc ? "" : acc);
});

function barra() {
  const a = marcado();
  if (!a || a.txt === "N.C.") return mensaje("Primero escribe una nota (C, D, E…).");
  pendienteBajo = !pendienteBajo;
  mensaje(pendienteBajo ? "Ahora pulsa la nota del bajo (C, D, E…)." : "");
  renderTeclado();
}

function anadirNC() {
  const a = marcado();
  pendienteBajo = false;
  if (a) cambiar(() => { a.txt = "N.C."; }); else escribir("N.C.");
  mensaje("");
}

function quitarMarcado() {
  const a = marcado();
  pendienteBajo = false;
  if (!a) return mensaje("Ese tiempo ya está vacío.");
  cambiar(() => reacomodar((m) => { m.acordes.splice(m.acordes.indexOf(a), 1); }));
  mensaje("");
}

function marcar(id) {
  cual = id;
  pendienteBajo = false;
  mensaje("");
  renderTodo();
}

// ---------- Ritmo: figuras debajo de los acordes. Es opcional: los signos solo salen cuando ya hay una figura ----------
const figuras = () => leerFiguras(compas().ritmo);
const libreEn = (fs, i = sel) => largoCompas(medidaDe(i)) - fs.reduce((n, f) => n + duraFigura(f), 0);
const FIGURAS = [[1, "Redonda"], [2, "Blanca"], [4, "Negra"], [8, "Corchea"], [16, "Semicorchea"], [32, "Fusa"]];
const SIGNOS = [["silencio", "Silencio"], ["puntillo", "Puntillo"], ["liga", "Ligar"], ["calderon", "Calderón"]];
const figuraEnBoton = (f) => sv("svg", { viewBox: "-2 -5 24 44", width: 24, height: 44, "aria-hidden": "true" }, ...dibujarFigura(f));
const cuantos = (redondas) => { const t = milesimas(redondas / largoCompas(medidaDe(sel)) * pulsos()); return `${t === 0.5 ? "medio" : String(t).replace(".", ",")} ${t > 1 ? "tiempos" : "tiempo"}`; };

// ---------- Corte: un tramo con su ritmo exacto; al compás que sigue se le pone «Play» para saber que vuelve lo normal ----------
const CORTES = ["Corte", "Break", "Hits"], VUELTAS = ["Play", "Groove"];
const enCorte = (i) => { while (i > 0 && cancion.compases[i]?.ritmo && !CORTES.includes(cancion.compases[i].sobre)) i--; const m = cancion.compases[i]; return m?.ritmo && CORTES.includes(m.sobre) ? i : -1; };
const vueltaDe = (i) => { while (cancion.compases[i]?.ritmo) i++; return cancion.compases[i]; };  // el primero sin ritmo

function ponerCorte(nombre) {
  cambiar(() => {
    const m = compas(), i = enCorte(sel), vuelta = vueltaDe(sel);
    if (!nombre) {
      if (i >= 0) cancion.compases[i].sobre = "";
      if (VUELTAS.includes(vuelta?.sobre)) vuelta.sobre = "";
      return;
    }
    (i >= 0 ? cancion.compases[i] : m).sobre = nombre;
    if (vuelta && !vuelta.sobre) vuelta.sobre = "Play";
  });
}

// Si el corte se alarga o se acorta, el «Play» se corre al compás que ahora le toca.
function moverVuelta(antes) {
  const m = compas(), vuelta = vueltaDe(sel);
  if (antes === !!m.ritmo) return;
  if (m.ritmo && VUELTAS.includes(m.sobre)) { if (vuelta && !vuelta.sobre) vuelta.sobre = m.sobre; m.sobre = ""; }
  else if (!m.ritmo) {
    const sigue = vueltaDe(sel + 1);
    if (CORTES.includes(m.sobre)) { m.sobre = ""; if (sigue === cancion.compases[sel + 1] && VUELTAS.includes(sigue?.sobre)) sigue.sobre = ""; }
    else if (enCorte(sel - 1) >= 0 && VUELTAS.includes(sigue?.sobre)) { m.sobre = sigue.sobre; sigue.sobre = ""; }
  }
}
function ponerRitmo(ritmo) { cambiar(() => { const antes = !!compas().ritmo; compas().ritmo = ritmo; moverVuelta(antes); }); }

// Guarda las figuras del compás si caben.
function ponerFiguras(fs) {
  const sobra = -libreEn(fs);
  if (sobra > 1e-6) { mensaje(`No cabe: sobra ${cuantos(sobra)}.`); return false; }
  ponerRitmo(escribirFiguras(fs));
  mensaje("");
  return true;
}

function ponerFigura(valor) {
  const fs = figuras(), marcada = fs[fig];
  if (marcada) { ponerFiguras(fs.map((f) => (f === marcada ? { ...f, valor, puntillos: 0 } : f))); return; }
  if (fs.length && libreEn(fs) < 1e-6) return mensaje("Este compás ya está completo. Toca una figura para cambiarla.");
  ponerFiguras([...fs, { silencio: false, valor, puntillos: 0, liga: false, calderon: false }]);
}

// Los signos van a la figura marcada o, si no hay, a la última que escribiste.
function ponerSigno(signo) {
  const fs = figuras(), f = fs[fig ?? fs.length - 1];
  if (!f) return;
  if (signo === "puntillo") f.puntillos = f.puntillos ? 0 : 1; else f[signo] = !f[signo];
  if (f.silencio) f.liga = false;
  ponerFiguras(fs);
}

function quitarFigura() {
  const fs = figuras();
  fs.splice(fig ?? fs.length - 1, 1);
  if (fig !== null) fig = fs.length ? Math.min(fig, fs.length - 1) : null;
  ponerFiguras(fs);
}

function opcionesDeRitmo() {
  const m = compas(), poner = (r) => () => { fig = null; ponerRitmo(r); }, corte = enCorte(sel), nombre = cancion.compases[corte]?.sobre;
  const anterior = cancion.compases[sel - 1]?.ritmo, desde = cancion.compases.slice(0, sel + 1).findLastIndex((x) => x.seccion), i0 = Math.max(0, desde);
  const fin = cancion.compases.findIndex((x, i) => i > sel && x.seccion), hasta = fin < 0 ? cancion.compases.length : fin, cabe = (i) => libreEn(leerFiguras(m.ritmo), i) > -1e-6;
  const cambiarNombre = (lista, donde) => lista.filter((t) => t !== donde.sobre).map((t) => ({ texto: `Decir «${t}» en vez de «${donde.sobre}»`, icono: "editar", accion: () => cambiar(() => { donde.sobre = t; }) }));
  return [...(nombre ? cambiarNombre(CORTES, cancion.compases[corte]) : []), ...(VUELTAS.includes(m.sobre) ? cambiarNombre(VUELTAS, m) : []),
    anterior && anterior !== m.ritmo && { texto: "Igual que el compás anterior", icono: "deshacer", accion: poner(anterior) },
    m.ritmo && hasta - i0 > 1 && { texto: "Usar este ritmo en toda la sección", icono: "lista", accion: () => cambiar(() => { for (let i = i0; i < hasta; i++) if (cabe(i)) cancion.compases[i].ritmo = m.ritmo; }) },
    m.ritmo !== "R" && { texto: "Compás en silencio", icono: "menos", accion: poner("R") },
    m.ritmo && { texto: "Quitar el ritmo", icono: "borrar", peligro: true, accion: poner("") }];
}

function renderRitmo() {
  $("btn-corte").hidden = !compas().ritmo;
  $("btn-corte").setAttribute("aria-pressed", String(enCorte(sel) >= 0));
  const m = compas(), fs = figuras(), libre = libreEn(fs), completo = libre < 1e-6, ultima = fs[fig ?? fs.length - 1];
  if (fig !== null && !fs[fig]) fig = null;
  $("tit-ritmo").textContent = `Compás ${sel + 1} · ` + (m.ritmo === "R" ? "en silencio" : !fs.length ? "toca una figura (es opcional)" : completo ? "completo" : `faltan ${cuantos(libre)}`.replace("faltan medio", "falta medio").replace("faltan 1 tiempo", "falta 1 tiempo"));
  $("figuras-compas").hidden = $("signos").hidden = !fs.length;
  $("figuras-compas").replaceChildren(...fs.map((f, i) => {
    const b = el("button", { type: "button", className: "tecla", ariaPressed: String(i === fig), onclick: () => { fig = i === fig ? null : i; mensaje(""); renderRitmo(); } }, figuraEnBoton(f));
    b.setAttribute("aria-label", nombreFigura(f));
    return b;
  }), ...(completo ? [] : [el("button", { type: "button", className: "tecla libre", ariaPressed: String(fig === null), ariaLabel: "Próxima figura", textContent: "+", onclick: () => { fig = null; renderRitmo(); } })]));
  for (const b of $("signos").querySelectorAll("[data-signo]")) b.setAttribute("aria-pressed", String(!!ultima && (b.dataset.signo === "puntillo" ? ultima.puntillos > 0 : ultima[b.dataset.signo])));
  $("signos").querySelector("[data-signo=liga]").disabled = !!ultima?.silencio;
  for (const b of $("figuras").children) b.setAttribute("aria-pressed", String(fs[fig]?.valor === Number(b.dataset.figura)));
  const marcada = $("figuras-compas").querySelector("[aria-pressed=true]") || $("figuras-compas").lastChild;
  marcada?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// ---------- Compases ----------
function siguiente() {  // Enter
  if (sel < cancion.compases.length - 1) seleccionar(sel + 1); else insertarCompas(1);
}

// donde: 0 = antes del compás escogido, 1 = después. Queda escogido el nuevo.
function insertarCompas(donde) {
  pendienteBajo = false;
  cambiar(() => {
    const nuevo = nuevoCompas(), m = compas();
    if (!donde) for (const k of ["seccion", ...(sel ? [] : ["compas_tiempo"])]) { nuevo[k] = m[k]; m[k] = ""; }  // el nombre de la sección y el tiempo se quedan al principio
    cancion.compases.splice(sel + donde, 0, nuevo);
    sel += donde;
    cual = 1;
    medios = false;
  });
  mensaje("");
  irAlCompas();
}

// Los acordes del compás siguiente pasan a este.
function juntarCompas() {
  const m = compas(), s = cancion.compases[sel + 1];
  if (m.acordes.length + s.acordes.length > MAX_ACORDES) return mensaje(`No caben más de ${MAX_ACORDES} acordes en un compás.`);
  cambiar(() => {
    m.acordes.push(...s.acordes);
    m.acordes.forEach((a) => { delete a.t; });
    m.ritmo = "";
    m.repite = m.repite && !m.acordes.length;
    if (s.der !== "|") m.der = s.der;
    m.comentarios.push(...s.comentarios);
    cancion.compases.splice(sel + 1, 1);
  });
  mensaje("");
}

// El último acorde del compás pasa a un compás nuevo.
function separarCompas() {
  const m = compas();
  cambiar(() => {
    const { t, ...ultimo } = m.acordes.pop();
    m.acordes.forEach((a) => { delete a.t; });
    cancion.compases.splice(sel + 1, 0, { ...nuevoCompas(), acordes: [ultimo], der: m.der });
    m.der = "|";
  });
  mensaje("");
}

function borrarCompas() {
  if (cancion.compases.length <= 1) return mensaje("Debe quedar al menos un compás.");
  cambiar(() => {
    cancion.compases.splice(sel, 1);
    cual = 1;
    sel = Math.min(sel, cancion.compases.length - 1);
  });
  mensaje("");
  irAlCompas();
}

// ---------- Seleccionar varios compases: arrastrando con el mouse, o dejando el dedo puesto y arrastrando ----------
const CONTENIDO = ["acordes", "ritmo", "repite", "sobre", "comentarios", "fermata"];  // lo que se toca; lo demás (sección, barras, casillas) es de la forma
const clonar = (x) => JSON.parse(JSON.stringify(x));
const cuantosCompases = (n) => (n === 1 ? "1 compás" : `${n} compases`);

function ajustarRango() {
  if (rango) rango = rango.map((i) => Math.min(i, cancion.compases.length - 1));
}
function pintarRango() {
  $("cuadricula").classList.toggle("varios", !!rango);
  $("cuadricula").querySelectorAll(".m").forEach((e, i) => e.classList.toggle("en-rango", !!rango && i >= rango[0] && i <= rango[1]));
}
// Fuera de lo seleccionado, crece hasta ahí; adentro, se recorta hasta ahí.
function extender(i) {
  rango ||= [sel, sel];
  rango = i < rango[0] ? [i, rango[1]] : [rango[0], i];
  ancla = rango[0] === i ? rango[1] : rango[0];
  sel = i;
  renderTodo();
}
function salirDeSeleccion(i = sel) {
  rango = null;
  seleccionar(Math.min(i, cancion.compases.length - 1));
}

function conectarSeleccion() {
  const zona = $("cuadricula"), marco = document.querySelector(".partitura"), ESPERA = 380;
  let inicio = null, reloj = 0, arrastrando = false, soltoAhora = false, desliza = 0, punto = null;
  const compasEn = (x, y) => { const e = document.elementFromPoint(x, y)?.closest("#cuadricula .m"); return e ? [...zona.querySelectorAll(".m")].indexOf(e) : -1; };
  const hasta = (i) => { if (i < 0) return; rango = [Math.min(inicio.i, i), Math.max(inicio.i, i)]; pintarRango(); $("tit-seleccion").textContent = textoSeleccion(); };
  function empezar() {  // mientras se arrastra solo se pinta: rehacer la hoja soltaría el dedo
    arrastrando = true;
    zona.querySelectorAll(".marcado").forEach((e) => e.classList.remove("marcado"));
    hasta(inicio.i);
    renderSeleccion();
    navigator.vibrate?.(12);
    // Cerca del borde, la hoja corre sola.
    desliza = setInterval(() => {
      const r = marco.getBoundingClientRect(), d = punto.y < r.top + 44 ? -9 : punto.y > r.bottom - 44 ? 9 : 0;
      if (d) { marco.scrollBy(0, d); hasta(compasEn(punto.x, Math.max(r.top + 4, Math.min(r.bottom - 4, punto.y)))); }
    }, 24);
  }
  function terminar(e) {
    clearTimeout(reloj);
    clearInterval(desliza);
    if (arrastrando) {
      sel = compasEn(punto.x, punto.y) === rango[0] ? rango[0] : rango[1];
      ancla = sel === rango[0] ? rango[1] : rango[0];
      soltoAhora = e.type === "pointerup";
      setTimeout(() => { soltoAhora = false; }, 60);
      renderTodo();
    }
    inicio = null;
    arrastrando = false;
  }
  zona.addEventListener("pointerdown", (e) => {
    const i = compasEn(e.clientX, e.clientY);
    if (e.button || !e.isPrimary || i < 0 || e.shiftKey) return;
    inicio = { i, x: e.clientX, y: e.clientY };
    punto = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== "mouse") reloj = setTimeout(empezar, ESPERA);
  });
  addEventListener("pointermove", (e) => {
    if (!inicio) return;
    punto = { x: e.clientX, y: e.clientY };
    const i = compasEn(e.clientX, e.clientY);
    if (arrastrando) return hasta(i);
    if (e.pointerType === "mouse") { if (i >= 0 && i !== inicio.i) { empezar(); hasta(i); } }
    else if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 10) { clearTimeout(reloj); inicio = null; }  // está bajando la hoja
  });
  addEventListener("pointerup", (e) => { if (inicio) terminar(e); });
  addEventListener("pointercancel", (e) => { if (inicio) terminar(e); });
  zona.addEventListener("touchmove", (e) => { if (arrastrando) e.preventDefault(); }, { passive: false });
  zona.addEventListener("contextmenu", (e) => { if (inicio || arrastrando || soltoAhora) e.preventDefault(); });
  zona.addEventListener("click", (e) => { if (soltoAhora) { e.stopPropagation(); e.preventDefault(); soltoAhora = false; } }, true);
}

// ---------- Copiar, pegar, mover y borrar lo seleccionado ----------
function copiar(que) {
  const [a, b] = rango;
  copia = { que, compases: clonar(cancion.compases.slice(a, b + 1)) };
  salirDeSeleccion(b + 1);  // listo para pegar enseguida, en el compás que sigue
  mensaje(`${cuantosCompases(b - a + 1)}: ${{ todo: "copiado todo", acordes: "copiados los acordes", ritmo: "copiado el ritmo" }[que]}. Toca dónde va.`);
}

function pegar(insertar) {
  if (!copia) return;
  const { que, compases } = copia, desde = insertar ? sel + 1 : sel;
  let noCaben = 0;
  cambiar(() => {
    const todos = cancion.compases;
    if (insertar) todos.splice(desde, 0, ...clonar(compases));
    else compases.forEach((origen, k) => {
      const nuevo = clonar(origen), i = desde + k;
      if (!todos[i]) todos.push(nuevoCompas());
      const m = todos[i];
      if (que === "todo") todos[i] = { ...nuevo, seccion: nuevo.seccion || m.seccion, compas_tiempo: nuevo.compas_tiempo || m.compas_tiempo };
      else if (que === "acordes") Object.assign(m, { acordes: nuevo.acordes, repite: nuevo.repite });
      else if (nuevo.ritmo && libreEn(leerFiguras(nuevo.ritmo), i) < -1e-6) noCaben++;
      else Object.assign(m, { ritmo: nuevo.ritmo || "", sobre: nuevo.sobre || "" });
    });
    sel = Math.min(desde + compases.length, todos.length - 1);  // para seguir pegando
  });
  mensaje(noCaben ? `En ${cuantosCompases(noCaben)} no se pegó: el ritmo no cabe en ese tiempo.` : "Pegado.");
  irAlCompas();
}

// Lleva la selección un compás antes o después: el compás de al lado pasa al otro lado. La forma (secciones, barras) se queda en su sitio.
function moverSeleccion(paso) {
  const [a, b] = rango, vecino = paso < 0 ? a - 1 : b + 1, ms = cancion.compases;
  if (!ms[vecino]) return;
  cambiar(() => {
    const i = Math.min(a, vecino), j = Math.max(b, vecino), piezas = ms.slice(i, j + 1).map((m) => Object.fromEntries(CONTENIDO.map((k) => [k, m[k]])));
    if (paso < 0) piezas.push(piezas.shift()); else piezas.unshift(piezas.pop());
    piezas.forEach((p, k) => Object.assign(ms[i + k], p));
    rango = [a + paso, b + paso];
    sel += paso;
  });
  irAlCompas();
}

// «%»: el compás repite el anterior. Si todos los pedidos ya lo eran, se les quita.
function repetirAnterior([a, b]) {
  const ms = cancion.compases.slice(a, b + 1), poner = !ms.every((m) => m.repite);
  cambiar(() => ms.forEach((m) => { m.repite = poner; if (poner) m.acordes = []; }));
}

function borrarSeleccion() {
  const [a, b] = rango;
  cambiar(() => {
    const ms = cancion.compases, quitados = ms.splice(a, b - a + 1), nombre = quitados.find((m) => m.seccion)?.seccion, final = quitados.at(-1).der;
    if (!ms.length) ms.push(nuevoCompas());
    if (nombre && ms[a] && !ms[a].seccion) ms[a].seccion = nombre;  // el resto de la sección conserva su nombre
    if (a === ms.length && final === "Z" && ms.at(-1).der === "|") ms.at(-1).der = "Z";
    rango = null;
    sel = Math.min(a, ms.length - 1);
    cual = 1;
  });
  mensaje(`${b > a ? "Borrados" : "Borrado"} ${cuantosCompases(b - a + 1)}. Puedes deshacerlo.`);
}

const textoSeleccion = () => (rango[0] === rango[1] ? `Compás ${rango[0] + 1} · toca otro para llegar hasta ahí` : `${cuantosCompases(rango[1] - rango[0] + 1)}: del ${rango[0] + 1} al ${rango[1] + 1}`);
function renderSeleccion() {
  document.querySelector(".muelle").classList.toggle("seleccionando", !!rango);
  $("pegado").hidden = !copia || !!rango;
  if (copia) {
    $("tit-pegado").textContent = `${cuantosCompases(copia.compases.length)} · ${{ todo: "todo", acordes: "acordes", ritmo: "ritmo" }[copia.que]}`;
    $("pegar-insertar").hidden = copia.que !== "todo";
  }
  if (!rango) return;
  $("tit-seleccion").textContent = textoSeleccion();
  $("sel-antes").disabled = rango[0] === 0;
  $("sel-despues").disabled = rango[1] === cancion.compases.length - 1;
  $("sel-igual").setAttribute("aria-pressed", String(cancion.compases.slice(rango[0], rango[1] + 1).every((m) => m.repite)));
  $("copiar-ritmo").disabled = !cancion.compases.slice(rango[0], rango[1] + 1).some((m) => m.ritmo);
}

// ---------- Guardar y borrar (nube.js decide dónde) ----------
async function guardar() {
  const botones = document.querySelectorAll('[data-accion="guardar"]');
  botones.forEach((b) => { b.disabled = true; });
  estadoTexto("Guardando…");
  try {
    ruta = await guardarCancion(ruta, cancion);
    if (!meta.nueva) meta.editada = true;
    sessionStorage.removeItem("borrador");
    history.replaceState(null, "", "?" + new URLSearchParams({ ruta }));
    guardadoJSON = JSON.stringify(cancion);
    estadoTexto(EN_MAC ? "Guardado. El PDF se está haciendo; la vista «Ver» ya tiene los cambios. " : "Guardado. ",
      el("a", { href: "ver.html?" + new URLSearchParams({ ruta }), textContent: "Ver" }));
    sincronizarGuardado().catch(() => {});  // si no hay internet, se manda al volver a la lista
  } catch (e) {
    estadoTexto(e instanceof ErrorEdicion ? e.message : EN_MAC ? "No se pudo guardar (¿está abierto el servidor?)." : "No se pudo guardar en este equipo.");
    if (!cancion.titulo.trim()) { $("datos").open = true; $("campo-titulo").focus(); }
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
  if (!await confirmar("¿Volver a la versión original?", "Se pierden los cambios de esta canción.", "Volver al original")) return;
  if (await borrarGuardada()) { guardadoJSON = JSON.stringify(cancion); location.reload(); }
}

async function borrarCancion() {
  if (!await confirmar("¿Borrar esta canción?", "No se puede deshacer.", "Borrar")) return;
  if (await borrarGuardada()) { guardadoJSON = JSON.stringify(cancion); location.href = "./"; }
}

async function volverLista() {
  if (cancion && hayCambios() && !await confirmar("¿Salir sin guardar?", "Hay cambios sin guardar en esta canción.", "Salir sin guardar")) return;
  guardadoJSON = JSON.stringify(cancion);
  location.href = "./";
}

const acciones = { deshacer, guardar, volver: volverLista };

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

  const tecla = (cod) => el("button", { type: "button", className: "tecla", textContent: calidad(cod) || "mayor", data: { codigo: cod }, onclick: () => ponerCalidad(cod) });
  $("calidades").replaceChildren(...CALIDADES.map(tecla));
  $("comunes").replaceChildren(...COMUNES.map(tecla));
  for (const b of document.querySelectorAll("[data-vista]")) b.onclick = () => verVista(b.dataset.vista);
  verVista(new URLSearchParams(location.search).get("letra") ? "letra" : "acordes");
  $("btn-otra-seccion").onclick = (e) => agregarParte(partes.length, e.currentTarget);
  addEventListener("resize", () => $("hoja-letra").querySelectorAll("textarea").forEach(ajustarAlto));
  for (const b of document.querySelectorAll("[data-panel-ir]")) b.onclick = () => irAlPanel(b.dataset.panelIr);
  irAlPanel("acordes");
  $("mas-opciones").onclick = (e) => abrirMenu("Esta canción", opciones(), e.currentTarget);

  conectarTexto("campo-titulo", (v) => { cancion.titulo = v; });
  conectarTexto("campo-artista", (v) => { cancion.compositor = v; });
  conectarTexto("campo-estilo", (v) => { cancion.estilo = v; });
  conectarTexto("campo-tempo", (v) => { cancion.tempo = v; });
  $("campo-tono").addEventListener("change", (e) => cambiar(() => { cancion.tono = e.target.value; }));

  for (const b of document.querySelectorAll("[data-nota]")) b.addEventListener("click", () => ponerNota(b.dataset.nota));
  for (const b of document.querySelectorAll("[data-tecla]")) b.addEventListener("click", () => anadirCalidad(b.dataset.tecla));
  $("btn-bemol").addEventListener("click", () => accidental("b"));
  $("btn-sostenido").addEventListener("click", () => accidental("#"));
  $("btn-barra").addEventListener("click", barra);
  $("btn-nc").addEventListener("click", anadirNC);
  $("btn-quitar").addEventListener("click", quitarMarcado);

  conectarTexto("sel-seccion", (v) => { compas().seccion = v; });
  conectarTexto("inp-sobre", (v) => { compas().sobre = v; });
  $("lista-sobre").replaceChildren(...[...CORTES, ...VUELTAS].map((s) => el("option", { value: s })));
  conectarTexto("inp-comentario", (v) => { compas().comentarios = v ? [v] : []; });
  conectarSelect("sel-compas", "compas_tiempo");
  conectarSelect("sel-izq", "izq");
  conectarSelect("sel-der", "der");
  conectarSelect("sel-casilla", "casilla");
  conectarCheck("chk-segno", "segno");
  conectarCheck("chk-coda", "coda");
  conectarCheck("chk-fermata", "fermata");
  $("btn-repite").onclick = $("btn-igual").onclick = () => repetirAnterior([sel, sel]);
  $("sel-igual").onclick = () => repetirAnterior(rango);
  $("mover-antes").onclick = () => moverAcorde(-1);
  $("mover-despues").onclick = () => moverAcorde(1);
  $("btn-medios").onclick = () => { medios = !medios; cual = celda().id; renderTeclado(); };
  $("figuras").replaceChildren(...FIGURAS.map(([valor, nombre]) => el("button", { type: "button", className: "tecla", title: nombre, ariaLabel: nombre, onclick: () => ponerFigura(valor) }, figuraEnBoton({ valor, puntillos: 0 }), el("small", { textContent: valor === 16 ? "Semi" : nombre }))));
  [...$("figuras").children].forEach((b, i) => { b.dataset.figura = FIGURAS[i][0]; });
  const dibujos = { silencio: { valor: 4, puntillos: 0, silencio: true }, puntillo: { valor: 4, puntillos: 1 }, calderon: { valor: 1, puntillos: 0, calderon: true } };
  const liga = sv("svg", { viewBox: "0 0 40 44", width: 34, height: 44, "aria-hidden": "true" }, sv("svg", { x: 0, y: 5, overflow: "visible" }, ...dibujarFigura({ valor: 4, puntillos: 0 })), sv("svg", { x: 25, y: 5, overflow: "visible" }, ...dibujarFigura({ valor: 4, puntillos: 0 })), trazo("M7 38Q19 44 31 38"));
  $("signos").replaceChildren(...SIGNOS.map(([signo, nombre]) => { const b = el("button", { type: "button", className: "tecla", onclick: () => ponerSigno(signo) }, signo === "liga" ? liga : figuraEnBoton(dibujos[signo]), el("small", { textContent: nombre })); b.dataset.signo = signo; return b; }),
    el("button", { type: "button", className: "tecla", title: "Quitar la figura", ariaLabel: "Quitar la figura", textContent: "⌫", onclick: quitarFigura }));
  $("btn-corte").onclick = () => ponerCorte(enCorte(sel) >= 0 ? "" : "Corte");
  $("mas-ritmo").onclick = (e) => abrirMenu("Ritmo del compás", opcionesDeRitmo(), e.currentTarget);
  conectarSeleccion();
  $("btn-varios").onclick = () => { rango = [sel, sel]; renderTodo(); };
  $("sel-listo").onclick = () => salirDeSeleccion();
  for (const que of ["todo", "acordes", "ritmo"]) $("copiar-" + que).onclick = () => copiar(que);
  $("sel-antes").onclick = () => moverSeleccion(-1);
  $("sel-despues").onclick = () => moverSeleccion(1);
  $("sel-borrar").onclick = borrarSeleccion;
  $("pegar-encima").onclick = () => pegar(false);
  $("pegar-insertar").onclick = () => pegar(true);
  $("pegar-cerrar").onclick = () => { copia = null; mensaje(""); renderSeleccion(); };
  $("btn-insertar-antes").addEventListener("click", () => insertarCompas(0));
  $("btn-insertar-despues").addEventListener("click", () => insertarCompas(1));
  $("btn-juntar").addEventListener("click", juntarCompas);
  $("btn-separar").addEventListener("click", separarCompas);
  $("btn-borrar-compas").addEventListener("click", borrarCompas);

  for (const b of document.querySelectorAll("[data-accion]")) {
    b.addEventListener("click", () => acciones[b.dataset.accion]());
  }

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return deshacer();
    }
    if (!cancion || document.querySelector("dialog[open]") || document.body.dataset.vista === "letra" || e.target.closest("input,textarea,select")) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === "c" || k === "x") { e.preventDefault(); rango ||= [sel, sel]; const r = rango; copiar("todo"); if (k === "x") { rango = r; borrarSeleccion(); } }
      else if (k === "v" && copia) { e.preventDefault(); pegar(false); }
      return;
    }
    if (e.altKey) return;
    if (e.shiftKey && /^Arrow/.test(e.key)) {
      e.preventDefault();
      const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key];
      if (!rango) ancla = sel;
      sel = Math.max(0, Math.min(cancion.compases.length - 1, sel + paso));
      rango = [Math.min(ancla, sel), Math.max(ancla, sel)];
      renderTodo();
      return irAlCompas();
    }
    if (rango) {
      if (e.key === "Escape") salirDeSeleccion();
      else if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); borrarSeleccion(); }
      else if (/^Arrow/.test(e.key)) { e.preventDefault(); salirDeSeleccion(); }
      return;
    }
    if (e.target.closest("button")) return;
    if (/^[a-gA-G]$/.test(e.key)) { e.preventDefault(); ponerNota(e.key.toUpperCase()); }
    else if (e.key === " ") { e.preventDefault(); const libre = celdas().find((c) => c.k < 0 && c.id > cual); if (libre) marcar(libre.id); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); mover(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mover(-4); }
    else if (e.key === "ArrowDown") { e.preventDefault(); mover(4); }
    else if (e.key === "Backspace") { e.preventDefault(); quitarMarcado(); }
    else if (e.key === "Enter") { e.preventDefault(); siguiente(); }
  });

  window.addEventListener("beforeunload", (e) => {
    if (cancion && hayCambios()) { e.preventDefault(); e.returnValue = ""; }
  });
}

function noEncontrada() {
  $("editor").hidden = true;
  for (const b of document.querySelectorAll("[data-accion]")) {
    if (b.dataset.accion !== "volver") b.hidden = true;
  }
  estadoTexto("No encontré esa canción. ", el("a", { href: "./", textContent: "Volver a la lista" }));
}

async function iniciar() {
  conectarTodo();
  const q = new URLSearchParams(location.search), r0 = q.get("ruta");
  const borrador = q.get("borrador") && JSON.parse(sessionStorage.getItem("borrador"));  // recién convertida, sin guardar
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
    cancion = borrador?.cancion || nuevaCancion();
  }
  guardadoJSON = borrador ? "" : JSON.stringify(cancion);
  renderTodo();
  pintarPartes();
  $("datos").open = !cancion.titulo || matchMedia("(min-width: 900px)").matches;
  if (!borrador) return;
  const { tonoEscrito, juntos, dudosos, resumidos, sinAcordes } = borrador;
  estadoTexto("Revísala y toca «Guardar»." + (tonoEscrito ? "" : ` El tono (${etiquetaTono(cancion.tono)}) lo saqué de los acordes: confírmalo.`) +
    (juntos ? ` Junté acordes en ${juntos} compases.` : "") + (resumidos ? " Puse repeticiones: confírmalas." : "") +
    (sinAcordes ? ` Hay ${sinAcordes === 1 ? "una estrofa" : sinAcordes + " estrofas"} sin acordes: ponle nombre en «Letra».` : "") +
    (dudosos.length ? ` No entendí: ${dudosos.slice(0, 8).join(", ")}.` : ""));
}

iniciar();
