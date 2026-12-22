"use strict";
// Tonos y dibujo de los acordes en el navegador. Hace lo mismo que visor.py e ireal_a_pdf.py en la Mac.

const NOTAS = { C: 0, "B#": 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, Fb: 4, "E#": 5, F: 5, "F#": 6, Gb: 6,
  G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11, Cb: 11 };
const MAYORES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MENORES = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
const BEMOLES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const SOSTENIDOS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const MIXTO = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const ROMANOS_LETRA = ["I", "II", "III", "IV", "V", "VI", "VII"];
const ROMANOS = ["I", "bII", "II", "bIII", "III", "IV", "#IV", "V", "bVI", "VI", "bVII", "VII"];
const LETRAS = "CDEFGAB", NATURALES = [0, 2, 4, 5, 7, 9, 11], ALTERACION = { 0: "", 1: "#", 11: "b" };
const ACORDE = /^[A-GW][b#]?(?:[-+^\dhob#]|sus|add|alt)*(?:\/[A-G][b#]?)?$/;
const ACORDE_PROPIO = /^(\(?)([A-G][#b]?)((?:maj|dim|aug|sus|add|alt|m|[-+^\dhob#ø°])*)(?:\/([A-G][#b]?))?(\)?)$/;
const mod = (n, m) => ((n % m) + m) % m;

function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const h of hijos) if (h != null) e.append(h);
  return e;
}

function leerTono(t) {
  const m = /^\s*([A-G][#b]?)\s*(-|m(?!aj))?/.exec(t || "");
  return m ? { pc: NOTAS[m[1]], menor: !!m[2] } : null;
}

const nombreTono = (pc, menor) => (menor ? MENORES : MAYORES)[mod(pc, 12)];
const entreMenos5y6 = (s) => mod(s + 5, 12) - 5;

// Semitonos (de -5 a +6) para llevar la canción de `tono` a `destino`; mayor y menor van por el relativo.
function semitonosHacia(tono, destino) {
  const a = leerTono(tono), b = leerTono(destino);
  if (!a || !b) return null;
  return entreMenos5y6(b.pc + (a.menor === b.menor ? 0 : b.menor ? 3 : -3) - a.pc);
}

// Cuántos semitonos va una canción en un setlist.
function corrimiento(c, it) {
  if (it.tono) return semitonosHacia(c.tono, it.tono) ?? 0;
  return Number.isInteger(it.semitonos) ? entreMenos5y6(it.semitonos) : 0;
}

function nombresPara(o) {
  const mayor = o.menor ? (o.tonica + 3) % 12 : o.tonica;
  return mayor === 0 ? MIXTO : [7, 2, 9, 4, 11, 6].includes(mayor) ? SOSTENIDOS : BEMOLES;
}

// Datos para escribir las notas en el tono nuevo: cada nota mantiene su distancia en letras.
function ortografia(tono, semitonos) {
  const t = leerTono(tono) || { pc: 0, menor: false }, tonica = mod(t.pc + semitonos, 12);
  return { semitonos, menor: t.menor, tonica, letraAntes: /^\s*([A-G])/.exec(tono || "")?.[1] || "C",
           letraAhora: nombreTono(tonica, t.menor)[0] };
}

function cambiarNota(nota, o, grados) {
  const pc = mod(NOTAS[nota] + o.semitonos, 12);
  const distancia = mod(LETRAS.indexOf(nota[0]) - LETRAS.indexOf(o.letraAntes), 7);
  if (grados) {
    const alt = ALTERACION[mod(pc - o.tonica - NATURALES[distancia], 12)];
    return alt === undefined ? ROMANOS[mod(pc - o.tonica, 12)] : alt + ROMANOS_LETRA[distancia];
  }
  const i = (LETRAS.indexOf(o.letraAhora) + distancia) % 7, alt = ALTERACION[mod(pc - NATURALES[i], 12)];
  const nombre = LETRAS[i] + alt;
  if (alt === undefined || ["Cb", "Fb", "E#", "B#"].includes(nombre)) return nombresPara(o)[pc];
  return nombre === "G#" && nombresPara(o) === BEMOLES ? "Ab" : nombre;
}

function cambiarAcorde(txt, o, grados) {
  const m = /^([A-GW][b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(txt);
  if (!m) return txt;
  return (m[1] === "W" ? "W" : cambiarNota(m[1], o, grados)) + m[2] + (m[3] ? "/" + cambiarNota(m[3], o, grados) : "");
}

function cambiarTextoPropio(texto, o, grados) {
  return texto.split(/(\s+|\|)/).map((tok) => {
    const m = ACORDE_PROPIO.exec(tok);
    return m ? m[1] + cambiarNota(m[2], o, grados) + m[3] + (m[4] ? "/" + cambiarNota(m[4], o, grados) : "") + m[5] : tok;
  }).join("");
}

// ---------- Dibujo ----------
function calidad(q) {
  q = q.replaceAll("-^", "m(maj)").replaceAll("^", "maj").replaceAll("-", "m").replaceAll("h", "ø").replaceAll("o", "°");
  return q === "maj" || q === "ø" ? q + "7" : q;
}

const span = (clase, ...hijos) => el("span", { className: clase }, ...hijos);
const div = (clase, ...hijos) => el("div", { className: clase }, ...hijos);

function dibujarAcorde(txt) {
  const m = txt === "N.C." ? null :
    /^([A-GW][b#]?|[b#]?(?:VII|VI|IV|V|III|II|I))(.*?)(?:\/([A-G][b#]?|[b#]?(?:VII|VI|IV|V|III|II|I)))?$/.exec(txt);
  if (!m) return [span("raiz", txt)];
  return [span("raiz", m[1] === "W" ? "" : m[1]), m[2] ? el("sup", {}, calidad(m[2])) : null,
          m[3] ? span("bajo", "/" + m[3]) : null];
}

function dibujarCompas(m, ultimo, o, grados) {
  const clase = ["m", { "[": "i-doble", "{": "i-rep" }[m.izq], { "]": "d-doble", "}": "d-rep", Z: "d-fin" }[m.der], ultimo && "ult"];
  const marcas = ((m.segno ? "§ " : "") + (m.coda ? "⊕ " : "") + (m.fermata ? "𝄐" : "")).trim();
  const tiempo = m.compas_tiempo && m.compas_tiempo.split("/");
  return div(clase.filter(Boolean).join(" "),
    m.casilla ? div("casilla", m.casilla) : null,
    marcas ? div("marca", marcas) : null,
    tiempo ? div("tiempo", tiempo[0], el("br"), tiempo[1]) : null,
    m.repite && !m.acordes ? span("rep", "%") : null,
    ...(m.acordes || []).map(([txt, alt]) => {
      if (alt && ACORDE.test(alt)) alt = cambiarAcorde(alt, o, grados);
      return span("ac", alt ? span("alt", "(", ...(ACORDE.test(alt) ? dibujarAcorde(alt) : [alt]), ")") : null,
        ...dibujarAcorde(cambiarAcorde(txt, o, grados)));
    }),
    m.comentarios ? div("com", m.comentarios.join(" · ")) : null);
}

function dibujarIreal(c, semitonos, grados) {
  const t = leerTono(c.tono);
  if (!t) { semitonos = 0; grados = false; }
  const o = ortografia(c.tono, semitonos), filas = [];
  for (const m of c.compases) {
    const fila = filas.at(-1);
    if (!fila || fila.length === 4 || m.seccion) filas.push([m]); else fila.push(m);
  }
  // Altura de fila según cuántas haya, para que quepa en una página.
  const gap = filas.length <= 16 ? 8 : 4;
  const alto = Math.max(26, Math.min(52, Math.floor(860 / Math.max(filas.length, 1)) - gap));
  const hoja = div("hoja",
    el("h1", {}, c.titulo), div("sub", c.compositor || ""),
    div("meta", span("tono", "Tono: " + nombreTono(o.tonica, o.menor) + (grados ? " · en grados" : "")),
      c.estilo ? el("span", {}, c.estilo) : null, c.tempo && c.tempo !== "0" ? el("span", {}, "♩ = " + c.tempo) : null),
    ...filas.map((fila) => div("fila", div("sec", fila[0].seccion ? el("b", {}, fila[0].seccion) : null),
      ...fila.map((m, k) => dibujarCompas(m, k === fila.length - 1, o, grados)))),
    div("pie", "§ = segno · ⊕ = coda · % = repetir el compás anterior"));
  hoja.style.setProperty("--alto", alto + "px");
  hoja.style.setProperty("--ac", Math.max(13, Math.min(21, Math.round(alto * 0.42))) + "px");
  hoja.style.setProperty("--gap", gap + "px");
  return hoja;
}

function dibujarPropia(c, semitonos, grados) {
  const o = ortografia(c.tono, semitonos);
  return div("hoja propia",
    el("h1", {}, c.titulo), div("sub", c.artista || ""),
    div("meta", span("tono", "Tono: " + nombreTono(o.tonica, o.menor) + (grados ? " · en grados" : "")),
      c.tempo_ritmo ? el("span", {}, c.tempo_ritmo) : null),
    ...(c.secciones || []).map((s) => div("seccion", el("h2", {}, s.nombre || ""),
      div("compases", ...cambiarTextoPropio(s.acordes || "", o, grados).split("|").map((x) => x.trim()).filter(Boolean)
        .map((x) => el("div", {}, x))),
      s.pista ? div("pista", s.pista) : null)),
    div("pie", [c.estructura && "Estructura: " + c.estructura, c.nota].filter(Boolean).join(" · ")));
}

const dibujarCancion = (c, semitonos, grados) => (c.compases ? dibujarIreal : dibujarPropia)(c, semitonos, grados);
