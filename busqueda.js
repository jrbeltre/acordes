"use strict";
// Búsqueda como la de cualquier buscador: sin acentos ni signos, por principio de palabra, en cualquier
// orden, con algún error de dedo, y lo que más se parece sale primero. Se usa en el navegador y en las pruebas.

const normalizar = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const palabrasDe = (s) => normalizar(s).replace(/['’`´]/g, "").split(/[^a-z0-9ñ]+/).filter(Boolean);

// Distancia entre dos palabras (letras cambiadas, de más, de menos o volteadas), con tope para ir rápido.
function distancia(a, b, tope) {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  let ant2 = null, ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(ant[j] + 1, fila[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (ant2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, ant2[j - 2] + 1);
      fila.push(d);
      menor = Math.min(menor, d);
    }
    if (menor > tope) return tope + 1;
    ant2 = ant; ant = fila;
  }
  return ant[b.length];
}

const errores = (largo) => (largo >= 7 ? 2 : largo >= 4 ? 1 : 0);

// Qué tan bien casa la palabra buscada `q` con la palabra `w`: 4 igual, 3 principio, 1 con error de dedo, 0 nada.
function casar(q, w) {
  if (w === q) return 4;
  if (w.startsWith(q)) return 3;
  const tope = errores(q.length);
  if (!tope) return 0;
  // con error: contra la palabra entera, o contra su principio si escribiste solo el comienzo
  return distancia(q, w, tope) <= tope || (w.length > q.length && distancia(q, w.slice(0, q.length), tope) <= tope) ? 1 : 0;
}

function preparar(c) {
  c._titulo = palabrasDe(c.titulo);
  c._artista = palabrasDe(c.artista);
  return c;
}

// Puntos de la canción para las palabras buscadas, o null si alguna no aparece (y `todas` es true).
function puntuar(c, qs, todas = true) {
  let puntos = 0, halladas = 0;
  const usadas = new Set();
  for (const q of qs) {
    let mejor = 0, cual = -1;  // la palabra del título que mejor casa, sin repetir una ya usada
    c._titulo.forEach((w, i) => { const p = usadas.has(i) ? 0 : casar(q, w) * 3; if (p > mejor) { mejor = p; cual = i; } });
    for (const w of c._artista) { const p = casar(q, w) * 2; if (p > mejor) { mejor = p; cual = -1; } }
    if (!mejor) { if (todas) return null; continue; }
    if (cual >= 0) usadas.add(cual);
    puntos += mejor; halladas++;
  }
  const sobran = c._titulo.length - usadas.size;  // palabras del título que no escribiste: menos parecido
  return { puntos: puntos - sobran, halladas, sobran };
}

// Canciones que tienen todas las palabras, de la que más se parece a la que menos (empate: el orden de `lista`).
function buscarEn(lista, texto) {
  const qs = palabrasDe(texto);
  if (!qs.length) return lista.slice();
  const hallados = [];
  lista.forEach((c, i) => { const r = puntuar(c, qs); if (r) hallados.push([r.puntos, i, c]); });
  return hallados.sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((h) => h[2]);
}

// Una línea de una lista pegada, sin numeración ni viñetas: "3. Bésame mucho" -> "Bésame mucho".
const limpiarLinea = (s) => s.replace(/^\s*(?:[-*•·]+|\d+\s*[.)\-:]?)\s*/, "").trim();

// Las mejores canciones para una línea pegada. `completa` = la primera tiene todas las palabras que escribiste;
// `seguro` = además no le sobran palabras al título.
function emparejar(lista, linea, cuantas = 5) {
  const qs = palabrasDe(linea);
  if (!qs.length) return { candidatas: [], completa: false, seguro: false };
  const hallados = [];
  lista.forEach((c, i) => {
    const r = puntuar(c, qs, false);
    if (r.halladas && r.halladas * 2 >= qs.length) hallados.push([r.puntos, i, c, r]);
  });
  hallados.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const mejor = hallados[0];
  return { candidatas: hallados.slice(0, cuantas).map((h) => h[2]),
           completa: !!mejor && mejor[3].halladas === qs.length,
           seguro: !!mejor && mejor[3].sobran === 0 && mejor[3].halladas === qs.length };
}

if (typeof module !== "undefined") module.exports = { normalizar, palabrasDe, preparar, buscarEn, emparejar, limpiarLinea };
