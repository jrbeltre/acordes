"use strict";
// Leer canciones de iReal Pro en el navegador (lo mismo que ireal_a_pdf.py) y revisar lo que guarda el editor.
// Un compás «corto» trae solo lo que no está vacío, y sus acordes son [txt], [txt, alt] o [txt, alt, t] (t = tiempo en que entra).

const ENLACE = /irealb(?:ook)?:\/\/[^\s"'<>]+/g;
const COMPAS_VACIO = { izq: "|", der: "|", seccion: "", compas_tiempo: "", casilla: "", segno: false, coda: false, fermata: false, repite: false, ritmo: "", sobre: "" };

function acortar(m) {
  const r = {};
  for (const [k, vacio] of Object.entries(COMPAS_VACIO)) if (m[k] && m[k] !== vacio) r[k] = m[k];
  if (m.comentarios?.length) r.comentarios = [...m.comentarios];
  if (m.acordes?.length) r.acordes = m.acordes.map((a) => (a.t ? [a.txt, a.alt || "", a.t] : a.alt ? [a.txt, a.alt] : [a.txt]));
  return r;
}

const alargar = (m) => ({ ...COMPAS_VACIO, ...m, comentarios: [...(m.comentarios || [])],
  acordes: (m.acordes || []).map(([txt, alt = "", t]) => ({ txt, alt, ...(t && { t }) })) });

// Como unquote de Python: no se cae si hay un «%» suelto.
const descifrar = (s) => s.replace(/(?:%[0-9a-f]{2})+/gi, (t) => new TextDecoder("utf-8", { ignoreBOM: true })
  .decode(Uint8Array.from(t.slice(1).split("%"), (h) => parseInt(h, 16))));

function desordenar(musica) {
  const s = Array.from(musica), r = [];
  let i = 0;
  for (; s.length - i > 50; i += 50) {
    const t = s.slice(i, i + 50), u = [...t];
    if (s.length - i - 50 >= 2) for (let k = 0; k < 24; k++) if (k < 5 || k >= 10) { u[49 - k] = t[k]; u[k] = t[49 - k]; }
    r.push(...u);
  }
  return r.concat(s.slice(i)).join("");
}

function cancionesDeEnlace(enlace) {
  const [esquema, cuerpo] = enlace.split(/:\/\/(.*)/s), salida = [];
  if (esquema === "irealbook") {
    const f = descifrar(cuerpo).split("=");
    for (let i = 0; i < f.length - 5; i += 6)
      salida.push({ titulo: f[i].trim(), compositor: f[i + 1].trim(), estilo: f[i + 2], tono: f[i + 3], musica: f[i + 5], tempo: "" });
    return salida;
  }
  for (const p of descifrar(cuerpo).split("===")) {
    const f = p.split("=");
    if (f.length < 7) continue;  // nombre de la lista
    const musica = f[6].startsWith("1r34LbKcu7") ? desordenar(f[6].slice(10)) : f[6];
    salida.push({ titulo: f[0].trim(), compositor: f[1].trim(), estilo: f[3], tono: f[4], musica, tempo: f[8] || "" });
  }
  return salida;
}

function nombreDeLista(enlace) {
  if (!enlace.startsWith("irealb://")) return "";
  const partes = descifrar(enlace.slice(9)).split("===");
  return partes.length > 1 && partes.at(-1).split("=").length < 7 ? partes.at(-1).trim() : "";
}

const tonoLegible = (t) => (t.endsWith("-") ? t.slice(0, -1) + "m" : t);
const nombreArchivo = (c) => `${c.titulo} (${tonoLegible(c.tono)})`.replace(/[\\/:*?"<>|]/g, "").trim().normalize("NFC") + ".pdf";

function aCompases(musica) {
  const s = musica.replaceAll("XyQ", "   ").replaceAll("LZ", " |").replaceAll("Kcl", "| x");
  const fuerza = { "|": 0, "]": 1, "}": 2, Z: 3 }, compases = [];
  const nuevo = () => ({ izq: "|", der: "|", acordes: [], comentarios: [] });
  const acorde = /[A-GW][b#]?(?:[-+^\dhob#]|sus|add|alt)*(?:\/[A-G][b#]?)?/y, escrita = /\*([^*<>|]{0,8})\*/y;
  let actual = nuevo(), llenar = null, i = 0;

  function cerrar(barra) {
    let tiene = actual.acordes.length || actual.repite;
    if (!tiene && llenar) { actual.acordes = llenar; llenar = null; tiene = true; }
    if (tiene) { actual.der = barra; compases.push(actual); actual = nuevo(); }
    else if (compases.length && fuerza[barra] > fuerza[compases.at(-1).der]) compases.at(-1).der = barra;
  }
  const hasta = (c) => { const fin = s.indexOf(c, i); return fin < 0 ? s.length : fin; };

  while (i < s.length) {
    const c = s[i];
    if (c === "*" && i + 1 < s.length) {
      const k = String.fromCodePoint(s.codePointAt(i + 1));
      actual.seccion = { i: "Intro", v: "Verso" }[k] || k;
      i += 1 + k.length;
    } else if (/^T\d\d/.test(s.slice(i, i + 3))) {
      actual.compas_tiempo = s.slice(i + 1, i + 3) === "12" ? "12/8" : `${s[i + 1]}/${s[i + 2]}`;
      i += 3;
    } else if (c === "N" && /\d/.test(s[i + 1] || "")) { actual.casilla = s[i + 1] + "."; i += 2; }
    else if (c === "<") {
      const fin = hasta(">"), com = s.slice(i + 1, fin).split(/[\s\x1c-\x1f]+/).filter(Boolean).join(" ");
      if (com) actual.comentarios.push(com);
      i = fin + 1;
    } else if (c === "[" || c === "{") { actual.izq = c; i++; }
    else if (c in fuerza) { cerrar(c); i++; }
    else if (c === "S") { actual.segno = true; i++; }
    else if (c === "Q") { actual.coda = true; i++; }
    else if (c === "f") { actual.fermata = true; i++; }
    else if (c === "x") { actual.repite = true; i++; }
    else if (c === "r") {  // repetir los 2 compases anteriores: se escriben completos
      if (compases.length >= 2) {
        actual.acordes = compases.at(-2).acordes.map((a) => ({ ...a }));
        llenar = compases.at(-1).acordes.map((a) => ({ ...a }));
      }
      i++;
    } else if (c === "n") { actual.acordes.push({ txt: "N.C.", alt: "" }); i++; }
    else if (c === "(") {
      const fin = hasta(")"), alt = s.slice(i + 1, fin).trim();
      if (actual.acordes.length && alt) actual.acordes.at(-1).alt = alt;
      i = fin + 1;
    } else {
      acorde.lastIndex = i;
      const m = acorde.exec(s);
      if (!m) { i++; continue; }  // espacios, comas, Y, U, l, s, p: solo afectan la presentación
      let txt = m[0];
      i = acorde.lastIndex;
      escrita.lastIndex = i;
      const propia = escrita.exec(s);  // "A*m*": calidad escrita a mano (Am)
      if (propia && /^.[b#]*$/.test(txt)) {
        const q = propia[1].trim().replaceAll("maj", "^").replaceAll("M7", "^7").replaceAll("m7b5", "h7")
          .replaceAll("dim", "o").replaceAll("min", "-").replaceAll("m", "-");
        if (ACORDE.test(txt + q)) { txt += q; i = escrita.lastIndex; }
      }
      actual.acordes.push({ txt, alt: "" });
    }
  }
  cerrar("Z");
  return compases.map(acortar);
}

// ---------- Letra: texto normal, con el nombre de cada sección en su línea, entre corchetes ----------
function partirLetra(texto) {
  const secciones = [];
  for (const linea of (texto || "").split("\n")) {
    const m = /^\s*\[([^\]]+)\]\s*$/.exec(linea);
    if (m) secciones.push({ nombre: m[1].trim(), lineas: [] });
    else if (secciones.length || linea.trim()) {
      if (!secciones.length) secciones.push({ nombre: "", lineas: [] });
      secciones.at(-1).lineas.push(linea.trim());
    }
  }
  for (const s of secciones) while (s.lineas.length && !s.lineas.at(-1)) s.lineas.pop();
  return secciones;
}

// «Verso 2» se canta con los acordes de «Verso».
const mismaSeccion = (a, b) => a.replace(/ \d+$/, "").toLowerCase() === b.replace(/ \d+$/, "").toLowerCase();

// ---------- Editor: las mismas reglas que ediciones.py ----------
// Figuras rítmicas: «4 8 8~ r4», «R» (ver ritmo.js).
const RITMO = /^(?:R|r?(?:1|2|4|8|16|32)\.{0,2}~?\^?(?: r?(?:1|2|4|8|16|32)\.{0,2}~?\^?){0,63})$/;
class ErrorEdicion extends Error {}

function revisarCancion(d) {
  const texto = (v, largo, nombre) => {
    if (typeof v !== "string" || v.length > largo) throw new ErrorEdicion(`Revisa el campo «${nombre}».`);
    return v.trim();
  };
  const titulo = texto(d.titulo, 120, "Título");
  if (!titulo) throw new ErrorEdicion("Revisa el campo «Título».");
  if (!/^[A-G][b#]?-?$/.test(d.tono)) throw new ErrorEdicion("Elige el tono raíz de la canción.");
  if (!d.compases.length) throw new ErrorEdicion("La canción necesita al menos un compás.");
  if (d.compases.length > 500) throw new ErrorEdicion("Son demasiados compases (máximo 500).");
  if ((d.letra || "").length > 20000) throw new ErrorEdicion("La letra es demasiado larga (máximo 20,000 caracteres).");
  const letra = (d.letra || "").replace(/\r\n?/g, "\n").trim();
  return { titulo, ...(letra && { letra }), compositor: texto(d.compositor, 120, "Artista"), estilo: texto(d.estilo, 60, "Estilo"),
    tempo: texto(d.tempo, 10, "Tempo"), tono: d.tono, compases: d.compases.map((m, i) => {
      const n = i + 1;
      const conTiempo = m.acordes.every((a) => typeof a.t === "number" && a.t >= 1 && a.t < 17);  // todos o ninguno
      m = { ...m, sobre: texto(m.sobre || "", 12, `indicación del compás ${n}`) };  // «Corte», «Play»…: va arriba del compás
      if (m.ritmo && !RITMO.test(m.ritmo)) throw new ErrorEdicion(`Revisa el ritmo del compás ${n}.`);
      if (m.acordes.length > 8) throw new ErrorEdicion(`El compás ${n} tiene demasiados acordes (máximo 8).`);
      return acortar({ ...m, seccion: texto(m.seccion, 20, `sección del compás ${n}`),
        comentarios: m.comentarios.map((c) => texto(c, 120, `comentario del compás ${n}`)).filter(Boolean),
        acordes: m.acordes.map((a) => {
          if (a.txt !== "N.C." && !ACORDE.test(a.txt)) throw new ErrorEdicion(`El compás ${n} tiene un acorde que no entiendo: «${a.txt.slice(0, 20)}».`);
          return { txt: a.txt, alt: texto(a.alt, 20, `acorde alterno del compás ${n}`), ...(conTiempo && { t: milesimas(a.t) }) };
        }) });
    }) };
}
