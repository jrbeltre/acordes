"use strict";
// Convierte una canción escrita como texto (acordes encima de la letra, como en Cifra Club) a los compases de la app.
// La letra se guarda aparte, dividida en las mismas secciones que los acordes.

const SECCION = /^(intro(?:ducci[oó]n)?|verso|estrofa|(?:primera|segunda|tercera|cuarta) parte|parte|pre-?(?:coro|estribillo|refr[aã]o)|coro|estribillo|refr[aã]o|chorus|verse|puente|ponte|bridge|solo|interludio|instrumental|mambo|montuno|final|outro|coda)\b\s*(\d*)/i;
const SECCION_CORTA = { introduccion: "Intro", estrofa: "Verso", verse: "Verso", estribillo: "Coro", refrao: "Coro", chorus: "Coro", ponte: "Puente",
  bridge: "Puente", interludio: "Inter", instrumental: "Inst", outro: "Final", "primera parte": "1a", "segunda parte": "2a", "tercera parte": "3a", "cuarta parte": "4a" };
const SOLFEO = { do: "C", re: "D", mi: "E", fa: "F", sol: "G", la: "A", si: "B" };
const SIN_ACORDES = "Sin acordes";  // así se llama en la letra una estrofa que la página trae sin acordes
const TABLATURA = /^\s*[A-Ga-g]?[#b]?\s*[|:]?[-\dhpbrsx~/\\|()\s]*-{3,}[-\dhpbrsx~/\\|()\s]*$/;

// «Am7(b5)/G», «C7M», «B°», «Lam»… → la notación de la app. null si no es un acorde.
function leerAcorde(t, solfeo = false) {
  if (/^N\.?C\.?$/.test(t)) return "N.C.";
  t = t.replace(/♯/g, "#").replace(/♭/g, "b").replace(/[º°]/g, "o").replace(/ø/g, "h").replace(/[Δ△]/g, "^");
  if (solfeo) t = t.replace(/(^|\/)(do|re|mi|fa|sol|la|si)(?![a-ln-z])/gi, (_, a, n) => a + SOLFEO[n.toLowerCase()]);
  const m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(t);
  if (!m) return null;
  const q = m[2].replace(/[(),]+/g, "/").replace(/^\/|\/$/g, "")
    .replace(/maj|ma(?=\d)/gi, "M").replace(/min|mi(?=\d|$)/g, "m")
    .replace(/([57]|9|11|13)([-+])(?![\d])/g, (x, n, s) => (n === "7" ? (s === "+" ? "M7" : x) : (s === "+" ? "#" : "b") + n))
    .replace(/[-](?=5)/g, "b").replace(/\+(?=5|9|11)/g, "#")
    .replace(/7M/g, "M7").replace(/^m7\/?b5$/, "h7").replace(/dim/g, "o").replace(/aug/g, "+")
    .replace(/^M$/, "").replace(/M/g, "^").replace(/m/g, "-")
    .replace(/6\/?9/, "69").replace(/^(-?)(?:7\/?4|4\/?7)$/, "$17sus").replace(/^(-?\^?)7\/(9|11|13)$/, "$1$2")
    .replace(/^4$/, "sus4").replace(/^2$/, "add2").replace(/\//g, "");
  const r = m[1] + q + (m[3] ? "/" + m[3] : "");
  return ACORDE.test(r) ? r : null;
}

// Lee una línea de acordes. null si es letra. Con «|» respeta los compases escritos.
function leerLinea(linea, solfeo) {
  let veces = 1;
  const limpia = linea.replace(/\(?\b(?:x\s?(\d)|(\d)\s?x|(bis))\b\)?/gi, (t, a, b) => { veces = Number(a || b || 2); return " ".repeat(t.length); });
  const acordes = [], dudosos = [];
  let suelto = false, otras = 0;
  for (const m of limpia.matchAll(/[^\s|]+|\|/g)) {
    let t = m[0];
    if (t === "|" || t === "%") { acordes.push({ marca: t }); continue; }
    if (/^[-–—/.,:;~>*()]+$/.test(t)) { suelto ||= /[-–—]/.test(t); continue; }
    if (t.startsWith("(") && !t.includes(")")) t = t.slice(1);
    if (t.endsWith(")") && !t.includes("(")) t = t.slice(0, -1);
    const uno = leerAcorde(t, solfeo), partes = uno ? [uno] : t.split(/[-–—,]/).map((x) => leerAcorde(x, solfeo));
    if (partes.length > 1 && partes.every(Boolean)) suelto = true;
    if (partes.every(Boolean)) partes.forEach((txt) => acordes.push({ txt, col: m.index }));
    else { otras++; if (/^[A-G]/.test(t)) dudosos.push(t); }
  }
  const n = acordes.filter((a) => a.txt).length;
  if (!n || (otras && (n < 2 || dudosos.length < otras || n < otras * 1.5))) return null;
  return { acordes, veces, dudosos, suelto, barras: acordes.some((a) => a.marca === "|"), letra: false };
}

function leerSeccion(linea) {
  const corta = (nombre) => {
    const m = SECCION.exec(nombre.trim());
    if (!m) return nombre.trim().slice(0, 8);
    const k = m[1].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return (SECCION_CORTA[k] || (k.startsWith("pre") ? "Pre" : k[0].toUpperCase() + k.slice(1))) + (m[2] ? " " + m[2] : "");
  };
  let m = /^\s*\[([^\]]{1,40})\]\s*:?(.*)$/.exec(linea);
  if (m && !leerAcorde(m[1])) return { nombre: corta(m[1]), resto: m[2] };
  if ((m = /^\s*([A-H])\s?\)(.*)$/.exec(linea))) return { nombre: m[1], resto: m[2] };
  const s = linea.trim(), k = SECCION.exec(s);
  if (!k) return null;
  const resto = s.slice(k[0].length);
  return /^\s*[:)]/.test(resto) ? { nombre: corta(k[0]), resto: resto.replace(/^\s*[:)]/, "") }
    : !resto.trim() ? { nombre: corta(k[0]), resto: "" } : null;
}

// [Am]letra [F]letra → los acordes con su lugar.
function leerDentro(linea, solfeo) {
  const acordes = [...linea.matchAll(/\[([^\]\s]+)\]/g)].map((m) => ({ txt: leerAcorde(m[1], solfeo), col: m.index }));
  return acordes.length && acordes.every((a) => a.txt) ? { acordes, veces: 1, dudosos: [], suelto: false, barras: false, letra: true } : null;
}

// Distancia normal entre acordes en las líneas que van sobre la letra (la mediana).
function distanciaNormal(filas) {
  const d = filas.filter((f) => f.letra && !f.suelto).flatMap((f) => f.acordes.slice(1).map((a, i) => a.col - f.acordes[i].col)).sort((a, b) => a - b);
  return d.length < 4 ? 0 : d[Math.floor(d.length / 2)];
}

function aCompasesDeFila(f, modo, normal) {
  if (f.barras) {
    const r = [[]];
    for (const a of f.acordes) if (a.marca === "|") r.push([]); else r.at(-1).push(a);
    return r.filter((c) => c.length).map((c) => (c.some((a) => a.txt) ? c.filter((a) => a.txt).map((a) => a.txt) : "%"));
  }
  const r = [];
  let inicio = 0, antes = 0;
  for (const a of f.acordes) {
    if (a.marca) { r.push("%"); continue; }
    const c = r.at(-1), cabe = Array.isArray(c) && c.length < (modo === "dos" ? 2 : 4);
    const cerca = modo === "auto" && f.letra && !f.suelto && a.col - antes <= normal * 0.45 && a.col - inicio <= normal * 0.75;
    if (cabe && (modo === "dos" || cerca)) c.push(a.txt); else { r.push([a.txt]); inicio = a.col; }
    antes = a.col;
  }
  return r;
}

// Líneas en blanco antes de cada línea de acordes, y cuántas son lo normal en esta canción (el cuarto más bajo):
// hay páginas que dejan un espacio entre todas las líneas y dos entre secciones.
function leerHuecos(lineas, solfeo) {
  const huecos = new Map();
  let blancas = 0, mayor = 0;
  lineas.forEach((l, i) => {
    if (!l.trim()) { blancas++; return; }
    mayor = Math.max(mayor, blancas);
    blancas = 0;
    if (leerLinea(leerSeccion(l)?.resto ?? l, solfeo) || leerDentro(l, solfeo)) { huecos.set(i, mayor); mayor = 0; }
  });
  const orden = [...huecos.values()].slice(1).sort((a, b) => a - b);
  return { huecos, normal: orden[Math.floor(orden.length / 4)] ?? 0 };
}

// ---------- Repeticiones, casillas y saltos entre secciones (dentro de una sección se escribe todo) ----------
// Un compás aquí es { m, real }: `m` como lo usa el editor y `real` sus acordes, aunque esté escrito «%».
const MIN_IGUALES = 4;     // compases iguales para que valga la pena usar casillas
const MIN_SALTO = 8;       // compases que debe ahorrar un salto, y también un cuarto de la canción
const MAX_CODA = 8;        // si después de volver falta más que esto, es más claro escribirlo todo
const claveDe = (cs) => JSON.stringify(cs.map(({ m, real }) => [real, m.izq, m.der, m.comentarios]));
const conSignos = (cs) => cs.some(({ m }) => m.izq !== "|" || m.der !== "|");
const copiar = (cs) => cs.map((c) => ({ ...c, m: { ...c.m, comentarios: [...c.m.comentarios] } }));

function repetir(cs, veces) {
  const r = copiar(cs);
  r[0].m.izq = "{";
  r.at(-1).m.der = "}";
  if (veces > 2) r[0].m.comentarios.push(`x${veces}`);
  return r;
}

// Pasadas seguidas iguales salvo el final → casillas 1., 2. y 3. null si no se parecen lo suficiente.
function conCasillas(pasadas) {
  if (pasadas.some(conSignos)) return null;
  let n = 0;
  while (pasadas.every((p) => n < p.length && p[n].real === pasadas[0][n].real)) n++;
  const finales = pasadas.map((p) => copiar(p.slice(n)));
  if (n < MIN_IGUALES || finales.some((f) => !f.length || f.length > Math.min(4, n / 2))) return null;
  if (new Set(finales.map((f) => claveDe(f))).size < finales.length) return null;
  finales.forEach((f, i) => {
    f[0].m.casilla = `${i + 1}.`;
    if (i < finales.length - 1) f.at(-1).m.der = "}";
  });
  const cuerpo = copiar(pasadas[0].slice(0, n));
  cuerpo[0].m.izq = "{";
  return [...cuerpo, ...finales.flat()];
}

// Maneras de escribir lo que empieza en la sección p: sola, o un tramo de una o más secciones con barras de repetición
// (y casillas si solo cambia el final del tramo). Cada una: { avanza, secs, partes: compases de cada sección }.
function maneras(secs, p) {
  const lista = [{ avanza: 1, secs: [secs[p]], partes: [copiar(secs[p].cs)] }];
  for (let largo = 1; p + 2 * largo <= secs.length; largo++) {
    const unidad = secs.slice(p, p + largo), compases = unidad.flatMap((s) => s.cs), partir = (cs) => unidad.map((s, k) => cs.splice(0, k < largo - 1 ? s.cs.length : cs.length));
    if (conSignos(compases)) break;
    const pasada = (v) => secs.slice(p + v * largo, p + (v + 1) * largo), base = unidad.map((s) => ({ ...s, nombre: s.base }));
    const igual = (v, hasta) => pasada(v).length === largo && unidad.slice(0, hasta).every((s, k) => s.clave === pasada(v)[k].clave);
    let n = 1;
    while (igual(n, largo)) n++;
    if (n > 1 && compases.length > 1) lista.push({ avanza: largo * n, secs: base, partes: partir(repetir(compases, n)) });
    for (const v of [2, 3]) {
      const pasadas = Array.from({ length: v }, (_, k) => pasada(k)), ultimas = pasadas.map((x) => x.at(-1));
      if (!pasadas.every((_, k) => igual(k, largo - 1)) || ultimas.some((s) => s.base !== ultimas[0].base)) break;
      const final = conCasillas(ultimas.map((s) => s.cs));
      if (!final) continue;
      const antes = copiar(unidad.slice(0, -1).flatMap((s) => s.cs));
      if (antes.length) { final[0].m.izq = "|"; antes[0].m.izq = "{"; }
      lista.push({ avanza: largo * v, partes: partir([...antes, ...final]),
        secs: base.map((s, k) => (k < largo - 1 ? s : { ...s, claves: ultimas.map((u) => u.clave) })) });
    }
  }
  return lista;
}

// Escoge las agrupaciones que dejan la canción más corta (mirando desde el final).
function agruparSecciones(secs) {
  const mejores = Array(secs.length + 1);
  mejores[secs.length] = { largo: 0, grupos: [] };
  for (let p = secs.length - 1; p >= 0; p--) for (const g of maneras(secs, p)) {
    const resto = mejores[p + g.avanza], largo = g.partes.flat().length + resto.largo;
    if (!mejores[p] || largo < mejores[p].largo) mejores[p] = { largo, grupos: [g, ...resto.grupos] };
  }
  return mejores[0].grupos;
}

// Un salto solo si queda claro: el tramo al que se vuelve no tiene repeticiones, y después la canción termina (Fine)
// o le falta una sola sección corta (Coda). En los demás casos se escribe todo otra vez.
function ponerSalto(grupos) {
  const compases = (g) => g.partes.flat(), clave = (g) => g.secs[0].clave;
  const limpio = (g) => !conSignos(compases(g)), minimo = Math.max(MIN_SALTO, grupos.flatMap(compases).length / 4);
  let mejor = null;
  for (const coda of [0, 1]) {
    const cola = coda ? compases(grupos.at(-1)) : [], hasta = grupos.length - coda;
    if (coda && (cola.length > MAX_CODA || conSignos(cola))) continue;
    for (let j = 2; j < hasta; j++) for (let i = 0, n = hasta - j; i + n < j; i++) {
      const tramo = grupos.slice(i, i + n), ahorro = tramo.flatMap(compases).length;
      if (ahorro < minimo || ahorro <= (mejor?.ahorro || 0)) continue;
      if (tramo.every((g, k) => limpio(g) && limpio(grupos[j + k]) && clave(g) === clave(grupos[j + k]))) mejor = { ahorro, i, fin: i + n - 1, j, coda };
    }
  }
  if (!mejor) return grupos;
  const { i, fin, j, coda } = mejor, sale = compases(grupos[fin]).at(-1).m, vuelve = compases(grupos[j - 1]).at(-1).m;
  if (i) compases(grupos[i])[0].m.segno = true;
  if (coda) sale.coda = compases(grupos.at(-1))[0].m.coda = true;
  else { sale.comentarios.push("Fine"); sale.der = "Z"; }
  vuelve.comentarios.push(`${i ? "D.S." : "D.C."} al ${coda ? "Coda" : "Fine"}`);
  if (vuelve.der === "|") vuelve.der = "]";
  return [...grupos.slice(0, j), ...grupos.slice(grupos.length - coda)];
}

// A, B, C… a las secciones sin nombre; las que tienen los mismos acordes llevan la misma letra.
function ponerLetras(secs) {
  const usadas = new Set(secs.map((s) => s.nombre)), letras = new Map();
  if (secs.length < 2) return letras;
  for (const s of secs) {
    if (s.nombre) continue;
    const claves = s.claves || [s.clave];
    let letra = claves.map((k) => letras.get(k)).find(Boolean);
    if (!letra) usadas.add(letra = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((l) => !usadas.has(l)) || "");
    for (const k of claves) letras.set(k, letra);
    s.nombre = letra;
  }
  return letras;
}

// El tono cuya escala contiene más acordes; el primero y el último pesan más.
function adivinarTono(acordes) {
  const lista = acordes.filter((a) => a !== "N.C.").map((a) => {
    const m = /^([A-G][#b]?)(.*)$/.exec(a);
    return { pc: NOTAS[m[1]], menor: /^(-|h|o)/.test(m[2]), siete: /^(7|9|13)/.test(m[2]) };
  });
  let mejor = "C", puntos = -1;
  for (const menor of [false, true]) for (let pc = 0; pc < 12; pc++) {
    const grados = menor ? { 0: "m", 2: "m", 3: "M", 5: "m", 7: "Mm", 8: "M", 10: "M" } : { 0: "M", 2: "m", 4: "m", 5: "M", 7: "M", 9: "m", 11: "m" };
    const es = (a) => (grados[mod(a.pc - pc, 12)] || "").includes(a.menor ? "m" : "M");
    const tonica = (a) => a && a.pc === pc && a.menor === menor;
    let p = lista.filter(es).length / lista.length * 10 + (tonica(lista[0]) ? 1 : 0) + (tonica(lista.at(-1)) ? 1.5 : 0);
    p += lista.filter(tonica).length / lista.length * 2 + (lista.some((a) => mod(a.pc - pc, 12) === 7 && !a.menor && a.siete) ? 0.7 : 0);
    if (p > puntos + 1e-9) { puntos = p; mejor = nombreTono(pc, menor).replace("m", "-"); }
  }
  return mejor;
}

// resumir = poner repeticiones, casillas y saltos en vez de escribir otra vez lo mismo.
// modo: «auto» junta en un compás los acordes que van muy cerca; «uno» = un acorde por compás; «dos» = dos por compás.
function convertirTexto(texto, modo = "auto", resumir = true) {
  const lineas = texto.replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/\u00a0/g, " ").replace(/\t/g, "    ").split(/\r?\n/);
  const solfeo = !lineas.some((l) => (leerLinea(l)?.acordes.length || 0) > 1 || leerDentro(l));
  let tono = null, actual = { nombre: "", filas: [], letra: [] }, anterior = null;
  const secciones = [actual], { huecos, normal: huecoNormal } = leerHuecos(lineas, solfeo);
  const abrir = (nombre, filas = [], enLinea = false) => secciones.push(actual = { nombre, filas, enLinea, letra: [] });
  // Una estrofa sin acordes, separada de lo anterior, queda en espera: si enseguida vienen acordes, es de esa sección.
  let blancas = 0, suelta = null, empezo = false;
  const limpiar = (t) => t.replace(/\[[^\]\s]+\]/g, (x) => (leerAcorde(x.slice(1, -1), solfeo) ? "" : x)).replace(/\s+/g, " ").trim();
  const cerrarSuelta = () => {
    if (suelta && empezo) secciones.push({ nombre: SIN_ACORDES, filas: [], letra: suelta });  // antes de empezar es el encabezado de la página
    suelta = null;
  };
  function ponerLetra(linea) {
    const texto = limpiar(linea), corte = !anterior && blancas > (actual.enLinea ? 0 : huecoNormal);
    if (!texto) return;
    if (suelta && corte) cerrarSuelta();
    if (suelta) suelta.push(texto);
    else if (!empezo || (corte && (!actual.nombre || actual.enLinea))) suelta = [texto];
    else actual.letra.push(...(corte && actual.letra.length ? ["", texto] : [texto]));
  }
  for (let [i, linea] of lineas.entries()) {
    if (!linea.trim()) { blancas++; continue; }
    if (TABLATURA.test(linea)) continue;
    const k = /^\s*(?:tom|tono|tonalidad|key)\b\s*:?\s*(\S+)\s*$/i.exec(linea), kt = k && leerAcorde(k[1], solfeo);
    if (kt && /^[A-G][#b]?-?$/.test(kt)) { tono ||= kt; blancas = 0; continue; }
    const s = leerSeccion(linea);
    if (s) {
      cerrarSuelta();
      empezo = true;
      const fila = leerLinea(s.resto, solfeo);
      // «A) letra» debajo de sus acordes: la sección empieza en esa línea de acordes.
      if (!fila && s.resto.trim() && anterior) { actual.filas.pop(); anterior.letra = true; abrir(s.nombre, [anterior]); anterior = null; ponerLetra(s.resto); blancas = 0; continue; }
      abrir(s.nombre, [], !!fila);  // «Intro: C - G»: dura hasta el próximo espacio
      linea = s.resto;
      blancas = 0;
      if (!linea.trim()) { anterior = null; continue; }
    }
    const fila = leerLinea(linea, solfeo) || leerDentro(linea, solfeo);
    // Un espacio más grande que el normal empieza otra sección, si la página no les puso nombre.
    if (fila && actual.filas.length && (actual.enLinea ? huecos.get(i) > 0 : !actual.nombre && huecos.get(i) > huecoNormal)) {
      if (blancas > huecoNormal) cerrarSuelta();
      abrir("");
    }
    if (fila) {
      if (suelta && blancas > (empezo ? huecoNormal : 0)) cerrarSuelta();
      if (suelta) actual.letra.push(...suelta);
      suelta = null;
      empezo = true;
      actual.filas.push(fila);
      if (!leerLinea(linea, solfeo)) { actual.letra.push(limpiar(linea)); anterior = null; blancas = 0; continue; }  // [Am]letra
    } else {
      ponerLetra(linea);
      if (anterior) anterior.letra = true;
    }
    anterior = fila;
    blancas = 0;
  }
  cerrarSuelta();
  // Una sección sin acordes repite los de la primera con ese nombre.
  for (const s of secciones) if (!s.filas.length && s.nombre) s.filas = secciones.find((x) => x.nombre === s.nombre && x.filas.length)?.filas || [];


  const filas = secciones.flatMap((s) => s.filas), normal = distanciaNormal([...new Set(filas)]);
  let real = "", juntos = 0;
  const secs = secciones.filter((s) => s.filas.length).map((de) => {
    const { nombre, filas: suyas } = de;
    const cs = suyas.flatMap((f) => {
      const nuevos = aCompasesDeFila(f, modo, normal).map((c) => {
        if (c !== "%") real = JSON.stringify(c.slice(0, 8));
        if (!f.barras && c.length > 1) juntos++;
        return { real, m: alargar(c === "%" ? { repite: true } : { acordes: c.slice(0, 8).map((a) => [a]) }) };
      });
      return nuevos.length && f.veces > 1 ? repetir(nuevos, f.veces) : nuevos;
    });
    const base = nombre.replace(/ \d+$/, "");
    de.clave = base + claveDe(cs);
    return { nombre, base, cs, clave: de.clave };
  }).filter((s) => s.cs.length);
  if (!secs.length) return null;

  const enteros = secs.flatMap((s) => s.cs);
  let grupos = resumir ? ponerSalto(agruparSecciones(secs)) : secs.map((s) => ({ secs: [s], partes: [copiar(s.cs)] }));
  const letras = ponerLetras(grupos.flatMap((g) => g.secs));
  const escritos = grupos.flatMap((g) => g.partes.flatMap((cs, k) => { cs[0].m.seccion = g.secs[k].nombre; return cs; }));
  // «%» se queda solo donde el compás de al lado es de verdad el anterior.
  escritos.forEach(({ m, real: r }, i) => {
    if (!m.repite || (i && r === escritos[i - 1].real && m.izq === "|" && !m.casilla && !m.segno && !m.coda && !m.seccion)) return;
    m.repite = false;
    m.acordes = r ? JSON.parse(r).map((txt) => ({ txt, alt: "" })) : [];
  });
  const compases = escritos.map((c) => c.m);
  if (compases.at(-1).der === "|") compases.at(-1).der = "Z";
  // La letra va completa y en el orden en que se canta, aunque los acordes estén resumidos.
  const letra = !secciones.some((s) => s.letra.length) ? "" : secciones.filter((s) => s.filas.length || s.letra.length).map((s) => {
    const nombre = s.nombre || letras.get(s.clave);
    return [...(nombre ? [`[${nombre}]`] : []), ...s.letra].join("\n");
  }).filter(Boolean).join("\n\n");
  const dudosos = [...new Set(filas.flatMap((f) => f.dudosos))];
  return { tono: tono || adivinarTono(enteros.flatMap((c) => (c.real ? JSON.parse(c.real) : []))), tonoEscrito: !!tono, compases, juntos, dudosos,
    resumidos: enteros.length - compases.length, letra, sinAcordes: secciones.filter((s) => s.nombre === SIN_ACORDES).length };
}
