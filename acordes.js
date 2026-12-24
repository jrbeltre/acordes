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

// Ancho aproximado de un acorde escrito, en letras: en pantalla decide el tamaño y cuánto espacio lleva cada compás.
const anchoAcorde = (ac) => 0.35 + [...ac.children].reduce((n, x) =>
  n + (x.matches(".alt") ? 0 : x.textContent.length * (x.matches("sup") ? 0.38 : x.matches(".bajo") ? 0.52 : 0.72)), 0);

// ---------- En qué tiempo entra cada acorde ----------
// Cuántos tiempos se cuentan: 6/8, 9/8 y 12/8 van de tres en tres; 2/2 se cuenta en 4, para poder ponerle más acordes.
function pulsosDe(compas) {
  const [n, d] = (compas || "4/4").split("/").map(Number);
  return d === 8 && n > 3 && n % 3 === 0 ? n / 3 : d === 2 ? n * 2 : n;
}
// En cuántas partes se divide un tiempo: 3 corcheas en 6/8, 9/8 y 12/8; 2 en los demás.
const partesDe = (compas) => { const [n, d] = (compas || "4/4").split("/").map(Number); return d === 8 && n > 3 && n % 3 === 0 ? 3 : 2; };
const milesimas = (t) => Math.round(t * 1000) / 1000;
// Si los acordes no dicen su tiempo, van repartidos parejo (dividiendo el tiempo si no caben). null: son demasiados.
function repartidos(n, pulsos, partes = 2) {
  const paso = n <= pulsos ? 1 : n <= partes * pulsos ? 1 / partes : 0;
  return paso ? Array.from({ length: n }, (_, k) => milesimas(1 + Math.floor(k * pulsos / paso / n + 1e-9) * paso)) : null;
}
const conTiempos = (ts, pulsos) => ts.length > 0 && ts.every((t, k) => t >= 1 && t < pulsos + 1 && (!k || t > ts[k - 1]));

// medida = el tiempo del compás (4/4…) que rige aquí; ligado = la última figura del anterior sigue sonando.
function dibujarCompas(m, ultimo, o, grados, medida, ligado) {
  const pulsos = pulsosDe(medida), partes = partesDe(medida), n = (m.acordes || []).length, figuras = leerFiguras(m.ritmo);
  // Con tiempos propios, cada acorde empieza en el suyo y ocupa lo que dura. Las figuras van en la misma escala, debajo.
  const propios = (m.acordes || []).map((a) => a[2]), puestos = conTiempos(propios, pulsos);
  const ts = puestos ? propios : (figuras.length && repartidos(n, pulsos, partes)) || [];
  const cortes = [...ts.map((t) => (t - 1) / pulsos), 1];
  const durar = (e, parte) => { e.style.flex = `${milesimas(parte)} 1 0px`; return e; };
  const clase = ["m", { "[": "i-doble", "{": "i-rep" }[m.izq], { "]": "d-doble", "}": "d-rep", Z: "d-fin" }[m.der], ultimo && "ult"];
  const marcas = ((m.segno ? "§ " : "") + (m.coda ? "⊕ " : "") + (m.fermata ? "𝄐" : "")).trim();
  const tiempo = m.compas_tiempo && m.compas_tiempo.split("/");
  if (ts.length) clase.push("con-tiempo");
  const compas = div(clase.filter(Boolean).join(" "),
    m.casilla ? div("casilla", m.casilla) : null,
    marcas ? div("marca", marcas) : null,
    m.sobre ? div("sobre", m.sobre) : null,
    tiempo ? div("tiempo", tiempo[0], el("br"), tiempo[1]) : null,
    m.repite && !m.acordes ? span("rep", "%") : null,
    ...(cortes[0] > 0 && ts.length ? [durar(span("antes"), cortes[0])] : []),
    ...(m.acordes || []).map(([txt, alt], k) => {
      if (alt && ACORDE.test(alt)) alt = cambiarAcorde(alt, o, grados);
      const ac = span("ac", alt ? span("alt", "(", ...(ACORDE.test(alt) ? dibujarAcorde(alt) : [alt]), ")") : null,
        ...dibujarAcorde(cambiarAcorde(txt, o, grados)));
      return ts.length ? durar(ac, cortes[k + 1] - cortes[k]) : ac;
    }),
    m.ritmo ? dibujarRitmo(m, medida, ligado) : null,
    m.comentarios ? div("com", m.comentarios.join(" · ")) : null);
  // Todos los compases miden lo mismo: si hay mucho escrito, se achica la letra (ver ver.css). compas.ancho = lo que ocupa, en letras.
  const acordes = [...compas.querySelectorAll(".ac")], cada = acordes.map(anchoAcorde), escrito = cada.reduce((a, b) => a + b, 0);
  const justo = Math.max(0, ...cada.map((w, k) => w * (ts.length ? 1 / (cortes[k + 1] - cortes[k]) : n)));
  compas.ancho = Math.max(1.6, Math.min(justo, escrito * 1.06));
  // En el teléfono, si ni achicando se lee, la segunda mitad del compás va en otro renglón, dentro del mismo cuadro.
  const inicio = cada.map((_, k) => (ts.length ? cortes[k] : k / n)), mitad = inicio.findIndex((x) => x >= 0.499);
  if (compas.ancho > (puestos ? 7.7 : 6.3) && mitad > 0 && !m.ritmo) {
    compas.classList.add("lleno");
    acordes[mitad].before(span("corte"));  // aquí empieza el segundo renglón
    acordes.forEach((ac, k) => {
      const base = k < mitad ? 0 : 0.5, fin = k === mitad - 1 || k === n - 1 ? base + 0.5 : inicio[k + 1];
      ac.style.setProperty("--w", cada[k].toFixed(2));
      ac.style.setProperty("--w2", milesimas(fin - inicio[k]));
      if (k === 0 || k === mitad) ac.style.setProperty("--m2", (inicio[k] - base) * 199.8 + "%");
    });
    compas.style.setProperty("--ancho2", Math.max(...[cada.slice(0, mitad), cada.slice(mitad)].map((x) => x.reduce((a, b) => a + b, 0))).toFixed(2));
  }
  compas.style.setProperty("--ancho", compas.ancho.toFixed(2));
  return compas;
}

// La letra por secciones. El tono va arriba solo al imprimir; en pantalla está en la barra.
function dibujarLetra(c, semitonos) {
  const t = leerTono(c.tono);
  return div("hoja letra", el("h1", {}, c.titulo), div("sub", c.compositor || c.artista || ""),
    t ? div("meta", span("tono", "Tono: " + nombreTono(t.pc + semitonos, t.menor))) : null,
    ...partirLetra(c.letra).map((s) => el("section", { className: "estrofa" }, s.nombre ? el("h2", {}, s.nombre) : null,
      ...s.lineas.map((l) => el("p", { textContent: l || "\u00a0" })))));
}

// El único dibujo de los acordes: lo usan Ver, el editor y la hoja impresa.
function dibujarCancion(c, semitonos, grados) {
  const t = leerTono(c.tono);
  if (!t) { semitonos = 0; grados = false; }
  const o = ortografia(c.tono, semitonos), filas = [];
  let medida = "", ligado = false;
  for (const m of c.compases) {
    const fila = filas.at(-1);
    if (!fila || fila.length === 4 || m.seccion) filas.push([m]); else fila.push(m);
  }
  // Altura de fila según cuántas haya, para que quepa en una página.
  const figuras = !c.compases.some((m) => m.ritmo) ? 0 : c.compases.some((m) => m.ritmo && m.comentarios?.length) ? 52 : 40;  // lo que ocupan debajo (ver.css)
  const gap = filas.length <= 16 ? 8 : 4;
  const alto = Math.max(26, Math.min(52, Math.floor(860 / Math.max(filas.length, 1)) - gap - figuras));
  const hoja = div("hoja",
    el("h1", {}, c.titulo), div("sub", c.compositor || ""),
    div("meta", span("tono", "Tono: " + nombreTono(o.tonica, o.menor) + (grados ? " · en grados" : "")),
      c.estilo ? el("span", {}, c.estilo) : null, c.tempo && c.tempo !== "0" ? el("span", {}, "♩ = " + c.tempo) : null),
    ...filas.map((fila) => {
      const sec = div("sec", fila[0].seccion ? el("b", {}, fila[0].seccion) : null), compases = fila.map((m, k) => {
        const e = dibujarCompas(m, k === fila.length - 1, o, grados, medida = m.compas_tiempo || medida, ligado);
        ligado = !!leerFiguras(m.ritmo).at(-1)?.liga;
        return e;
      });
      const nota = (fila[0].comentarios || []).join(" · ");
      if (fila[0].seccion && nota.length > 14) {  // no cabe en un compás: en pantalla va al lado del nombre de la sección
        sec.append(span("nota", nota));
        compases[0].classList.add("nota-arriba");
      }
      return div("fila", sec, ...compases);
    }),
    c.pie ? div("pie", c.pie) : null,
    div("pie", "§ = segno · ⊕ = coda · % = repetir el compás anterior"));
  hoja.style.setProperty("--alto", alto + "px");
  hoja.style.setProperty("--ac", Math.max(13, Math.min(21, Math.round(alto * 0.42))) + "px");
  hoja.style.setProperty("--gap", gap + "px");
  // Un mismo tamaño de letra para casi toda la canción: el que le sirve a 8 de cada 10 compases. Solo los más cargados van más chicos.
  const anchos = [...hoja.querySelectorAll(".m")].map((e) => e.ancho).sort((a, b) => a - b);
  hoja.style.setProperty("--tipico", Math.min(4.6, anchos[Math.floor(anchos.length * 0.8)] || 2).toFixed(2));
  hoja.style.setProperty("--filas", filas.length);  // en pantalla, el alto sale de lo que quede libre (ver.css)
  hoja.style.setProperty("--secciones", filas.filter((f) => f[0].seccion).length);
  return hoja;
}
