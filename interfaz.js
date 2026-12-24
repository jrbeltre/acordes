"use strict";
// Piezas de la interfaz que comparten las tres páginas: iconos, menús, avisos de confirmar y selector de tono.
// Va después de acordes.js (usa el, div y span).

const ICONOS = {
  mas: "M12 5v14M5 12h14", puntos: "M5 12h.01M12 12h.01M19 12h.01", volver: "M15 5l-7 7 7 7", siguiente: "M9 5l7 7-7 7", menos: "M5 12h14",
  buscar: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5", lista: "M4 6h16M4 12h16M4 18h10", alista: "M4 6h16M4 12h9M4 18h9M18 11v8M14 15h8",
  llave: "M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3", nota: "M9 18V5l10-2v12M9 18a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0zM19 15a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0z",
  pegar: "M9 4h6v3H9zM9 5H6v15h12V5h-3M9 12h6M9 16h4", archivo: "M7 3h7l4 4v14H7zM14 3v4h4", bajar_a: "M12 4v11M7 11l5 5 5-5M5 20h14",
  editar: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", borrar: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5", subir: "M12 19V5M6 11l6-6 6 6", bajar: "M12 5v14M6 13l6 6 6-6",
  mover: "M8 4v16M5 7l3-3 3 3M16 20V4M13 17l3 3 3-3", tocar: "M8 5l11 7-11 7z", imprimir: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z", deshacer: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
  fuera: "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9",
  pdf_una: "M7 4h10v16H7z", pdf_dos: "M3 6h8v12H3zM13 6h8v12h-8z", pdf_seguido: "M5 3h14v8H5zM5 14h14v8H5z",
  pagina_antes: "M19 12H5M11 6l-6 6 6 6", pagina_despues: "M5 12h14M13 6l6 6-6 6",
};

function icono(nombre) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), trazo = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icono");
  svg.setAttribute("aria-hidden", "true");
  trazo.setAttribute("d", ICONOS[nombre]);
  svg.append(trazo);
  return svg;
}
for (const e of document.querySelectorAll("[data-icono]")) e.prepend(icono(e.dataset.icono));

// Tamaño de la letra en este equipo: el mismo en Ver y en el editor.
const TAMANOS_LETRA = [16, 18, 20, 23, 26, 30, 35, 41];
const tamanoLetra = () => local.leer("tamanoLetra") ?? (innerWidth >= 700 ? 4 : 2);

const botonIcono = (nombre, texto, props) => el("button", { type: "button", className: "solo-icono", title: texto, ariaLabel: texto, ...props }, icono(nombre));

// Ventana corta: en el teléfono sube desde abajo; en pantallas anchas sale junto al botón que la abrió.
function abrirFlotante(titulo, hijos, ancla, clase = "") {
  const d = el("dialog", { className: "flotante " + clase, ariaLabel: titulo }, div("flotante-dentro", el("h2", { textContent: titulo }), ...hijos));
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });  // tocar fuera cierra
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  if (ancla?.isConnected && matchMedia("(min-width: 768px)").matches) {
    const r = ancla.getBoundingClientRect(), alto = d.offsetHeight, abajo = r.bottom + 6;
    d.classList.add("junto");
    d.style.left = Math.max(8, Math.min(r.right - d.offsetWidth, innerWidth - d.offsetWidth - 8)) + "px";
    d.style.top = Math.max(8, abajo + alto > innerHeight - 8 ? r.top - alto - 6 : abajo) + "px";
  }
  return d;
}

// opciones: [{ texto, icono, href o accion, nueva (otra pestaña), peligro, apagado }]; las vacías se saltan.
function abrirMenu(titulo, opciones, ancla) {
  const d = abrirFlotante(titulo, opciones.filter(Boolean).map((o) => {
    const props = { className: "opcion" + (o.peligro ? " peligro" : ""), onclick: () => { d.close(); o.accion?.(); } };
    return o.href ? el("a", { ...props, href: o.href, ...(o.nueva && { target: "_blank", rel: "noopener" }) }, icono(o.icono), o.texto)
      : el("button", { ...props, type: "button", disabled: !!o.apagado }, icono(o.icono), o.texto);
  }), ancla, "menu");
}

// Pregunta y devuelve true o false. Empieza en «Cancelar» para que un Enter de más no borre nada.
function confirmar(titulo, detalle, si) {
  return new Promise((listo) => {
    let r = false;
    const d = abrirFlotante(titulo, [detalle ? el("p", { textContent: detalle }) : null, div("botones",
      el("button", { type: "button", textContent: "Cancelar", onclick: () => d.close() }),
      el("button", { type: "button", className: "principal peligro", textContent: si, onclick: () => { r = true; d.close(); } }))], null, "pregunta");
    d.addEventListener("close", () => listo(r));
  });
}

// Pide un dato y devuelve el texto, o null si se cancela.
function pedirDato(titulo, etiqueta, valor, si, props = {}) {
  return new Promise((listo) => {
    let r = null;
    const campo = el("input", { type: "text", maxLength: 120, autocomplete: "off", value: valor, required: true, ...props });
    const forma = el("form", { method: "dialog" }, el("label", {}, etiqueta, campo), div("botones",
      el("button", { type: "button", textContent: "Cancelar", onclick: () => d.close() }), el("button", { type: "submit", className: "principal", textContent: si })));
    forma.addEventListener("submit", () => { r = campo.value.trim() || null; });
    const d = abrirFlotante(titulo, [forma], null, "pregunta arriba");
    d.addEventListener("close", () => listo(r));
    campo.focus();
    campo.select();
  });
}

// Los 12 tonos, siempre en el mismo lugar. Devuelve los semitonos desde el tono original, o null si se cierra.
function pedirTono(titulo, tono, semitonos, ancla) {
  return new Promise((listo) => {
    let r = null;
    const t = leerTono(tono);
    const d = abrirFlotante(titulo, [div("tonos", ...Array.from({ length: 12 }, (_, pc) => {
      const s = entreMenos5y6(pc - t.pc);
      return el("button", { type: "button", ariaPressed: String(s === semitonos), onclick: () => { r = s; d.close(); } },
        nombreTono(pc, t.menor), s === 0 ? el("small", { textContent: "original" }) : null);
    }))], ancla, "ventana-tonos");
    d.querySelector("[aria-pressed=true]")?.focus();
    d.addEventListener("close", () => listo(r));
  });
}
