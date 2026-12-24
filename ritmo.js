"use strict";
// Figuras rítmicas de un compás, debajo de los acordes. Va después de acordes.js.
// Se guardan en un texto corto, m.ritmo: «4 8 8~ r4 2.^» = negra, corchea, corchea ligada a la siguiente, silencio de negra,
// blanca con puntillo y calderón. «R» = compás en silencio.

const FIGURA = /^(r?)(1|2|4|8|16|32)(\.{0,2})(~?)(\^?)$/;

// [{ silencio, valor, puntillos, liga, calderon }]; [] si no hay figuras.
const leerFiguras = (texto) => (!texto || texto === "R" ? [] : texto.split(" ").map((t) => {
  const [, r, valor, puntillos, liga, calderon] = FIGURA.exec(t);
  return { silencio: !!r, valor: Number(valor), puntillos: puntillos.length, liga: !!liga, calderon: !!calderon };
}));
const escribirFiguras = (fs) => fs.map((f) => (f.silencio ? "r" : "") + f.valor + ".".repeat(f.puntillos) + (f.liga && !f.silencio ? "~" : "") + (f.calderon ? "^" : "")).join(" ");
const duraFigura = (f) => (2 - 1 / 2 ** f.puntillos) / f.valor;  // en redondas: negra = 1/4
const largoCompas = (compas) => { const [n, d] = (compas || "4/4").split("/").map(Number); return n / d; };

// En qué momento empieza cada figura, de 0 a 1 en el compás. El último número es donde termina la última.
function tiemposDeFiguras(figuras, largo) {
  const ts = [0];
  for (const f of figuras) ts.push(ts.at(-1) + duraFigura(f) / largo);
  return ts;
}

// Cada figura va en el lugar de su tiempo. Solo si chocan se corren, lo menos posible, y si aun así tendrían que correrse
// mucho, se achican. ancho = px del compás. Devuelve x (de 0 a 1) y escala (1 = tamaño normal).
function acomodarFiguras(figuras, largo, ancho) {
  const meta = tiemposDeFiguras(figuras, largo).slice(0, -1).map((t) => t * ancho), justo = figuras.map((f) => 13 + f.puntillos * 4.5), MAXIMO = ancho * 0.05;
  for (let escala = 1; ; escala -= 0.05) {
    // Mover lo mínimo sin que se toquen: se juntan en grupos las que chocan y cada grupo se centra en su lugar.
    const pide = justo.map((w) => w * escala), antes = [0];
    pide.forEach((w, i) => antes.push(antes[i] + w));
    const tope = ancho - antes.at(-1), grupos = [];
    meta.forEach((m, i) => {
      grupos.push({ suma: m - antes[i], n: 1 });
      while (grupos.length > 1 && grupos.at(-2).suma / grupos.at(-2).n > grupos.at(-1).suma / grupos.at(-1).n) { const g = grupos.pop(); grupos.at(-1).suma += g.suma; grupos.at(-1).n += g.n; }
    });
    const x = grupos.flatMap((g) => Array(g.n).fill(Math.max(0, Math.min(tope, g.suma / g.n)))).map((d, i) => d + antes[i]);
    if (escala < 0.35 || (tope >= 0 && x.every((v, i) => Math.abs(v - meta[i]) <= MAXIMO))) return { x: x.map((v) => v / ancho), escala };
  }
}

const NS = "http://www.w3.org/2000/svg";
function sv(tag, props = {}, ...hijos) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...hijos.filter(Boolean));
  return e;
}
const trazo = (d, ancho = 1.6, props = {}) => sv("path", { d, fill: "none", stroke: "currentColor", "stroke-width": ancho, "stroke-linecap": "round", ...props });
const lleno = (d) => sv("path", { d, fill: "currentColor" });
const CORCHETES = { 8: 1, 16: 2, 32: 3 };

// Una figura suelta, en px: la cabeza queda en y = 27 y la plica sube hasta 6. unida = sus corchetes van en barra con las vecinas.
function dibujarFigura(f, unida = false) {
  const n = CORCHETES[f.valor] || 0, piezas = [];
  if (f.silencio) {
    if (f.valor <= 2) piezas.push(trazo("M-1 17H13", 1.2), lleno(f.valor === 1 ? "M1 17h10v5H1z" : "M1 12h10v5H1z"));
    else if (f.valor === 4) piezas.push(lleno("M4.5 6.500 9.600 13Q6 16.500 10.300 21.600 5 19.600 5.700 23.800 6 25.800 8.200 27.800 1.800 25.600 3 21.800 4 19.400 6.900 20L3 14.600Q6.700 11.200 4.500 6.500Z"));
    else {
      piezas.push(trazo(`M${8.5 + n} ${15 - n * 3}L${5.500 - n * 0.3} 27.500`, 1.5));
      for (let k = 0; k < n; k++) { const y = 15 - n * 3 + k * 5.2 + 1, x = 8.300 + n - k * 1.7; piezas.push(sv("circle", { cx: x - 5.6, cy: y, r: 1.9, fill: "currentColor" }), trazo(`M${x - 5.6} ${y + 1.500}Q${x - 2} ${y + 3} ${x} ${y - 0.5}`, 1.2)); }
    }
  } else {
    piezas.push(sv("ellipse", { cx: 6, cy: 27, rx: f.valor === 1 ? 5.4 : f.valor === 2 ? 4.5 : 5, ry: f.valor === 1 ? 3.3 : f.valor === 2 ? 2.9 : 3.5, transform: f.valor === 1 ? "" : "rotate(-22 6 27)",
      ...(f.valor <= 2 ? { fill: "none", stroke: "currentColor", "stroke-width": 1.9 } : { fill: "currentColor" }) }));
    if (f.valor > 1) piezas.push(trazo("M10.500 25.500V6", 1.5));
    if (!unida) for (let k = 0; k < n; k++) piezas.push(lleno(`M10.500 ${5.500 + k * 5}q.7 3.900 4 5.800 3.600 2.500 1.600 7.400 .3-4.400-5.600-6.200z`));
  }
  for (let k = 0; k < f.puntillos; k++) piezas.push(sv("circle", { cx: 14.5 + k * 4.500, cy: f.silencio ? 18 : 25.500, r: 1.6, fill: "currentColor" }));
  if (f.calderon) piezas.push(trazo("M.5 2.500a5.500 5.500 0 0 1 11 0", 1.5), sv("circle", { cx: 6, cy: 1.300, r: 1.300, fill: "currentColor" }));
  return piezas;
}

const nombreFigura = (f) => (f.silencio ? "Silencio de " : "") + { 1: "redonda", 2: "blanca", 4: "negra", 8: "corchea", 16: "semicorchea", 32: "fusa" }[f.valor] +
  ["", " con puntillo", " con doble puntillo"][f.puntillos] + (f.liga ? ", ligada" : "") + (f.calderon ? ", con calderón" : "");

// Las figuras del compás. ligado = la última del compás anterior viene ligada a la primera de este.
function dibujarRitmo(m, compas, ligado) {
  if (m.ritmo === "R") return div("ritmo entero", sv("svg", { viewBox: "-2 8 16 18", width: 30, height: 34, role: "img", "aria-label": "Compás en silencio" }, ...dibujarFigura({ silencio: true, valor: 1, puntillos: 0 })));
  // Dos versiones, una para compases angostos (teléfono) y otra para anchos: ver.css muestra la que toca.
  return div("ritmo", ...[[74, "angosta"], [165, "ancha"]].map(([ancho, clase]) => trazarFiguras(leerFiguras(m.ritmo), compas, ligado, ancho, clase)));
}

function trazarFiguras(fs, compas, ligado, ancho, clase) {
  const largo = largoCompas(compas), tiempos = tiemposDeFiguras(fs, largo), { x, escala } = acomodarFiguras(fs, largo, ancho), pc = (n) => `${(n * 100).toFixed(2)}%`;
  const pulsos = pulsosDe(compas), pulso = (i) => Math.floor(tiempos[i] * pulsos + 1e-6), n = (i) => (fs[i] && !fs[i].silencio && CORCHETES[fs[i].valor]) || 0;
  const juntas = (i) => n(i) && n(i + 1) && pulso(i) === pulso(i + 1), piezas = [];  // corcheas del mismo tiempo: unidas con barra
  fs.forEach((f, i) => {
    const unida = juntas(i) || (i > 0 && juntas(i - 1));
    piezas.push(sv("svg", { x: pc(x[i]), overflow: "visible" }, sv("g", { class: "fig" }, ...dibujarFigura(f, unida))));
    for (let k = 0; k < n(i) && unida; k++) {
      const y = 7.300 + k * 4.800;
      if (juntas(i) && n(i + 1) > k) piezas.push(sv("line", { x1: pc(x[i]), x2: pc(x[i + 1]), y1: y, y2: y, stroke: "currentColor", "stroke-width": 3, class: "barra-union" }));
      else if (!(i > 0 && juntas(i - 1) && n(i - 1) > k)) piezas.push(sv("svg", { x: pc(x[i]), overflow: "visible" }, sv("path", { d: `M10.500 ${y}h${i > 0 && juntas(i - 1) ? -6 : 6}`, stroke: "currentColor", "stroke-width": 3, class: "fig" })));
    }
    if (f.liga && !fs[i + 1]?.silencio) piezas.push(sv("svg", { x: pc(x[i]), y: 32, width: pc((x[i + 1] ?? 1) - x[i]), height: 6, viewBox: "0 0 100 6", preserveAspectRatio: "none", overflow: "visible" },
      trazo("M0 0Q50 8 100 0", 1.6, { "vector-effect": "non-scaling-stroke" })));
  });
  if (ligado && fs[0] && !fs[0].silencio) piezas.push(trazo("M-9 34.500Q-1 36.500 5 32", 1.6));
  const dibujo = sv("svg", { class: clase, width: "100%", height: 40, overflow: "visible", role: "img", "aria-label": fs.map(nombreFigura).join("; ") }, sv("g", { transform: "translate(0 2)" }, ...piezas));
  dibujo.style.setProperty("--px", (ancho / escala).toFixed(1) + "px");
  return dibujo;
}
