"use strict";
// Ver canciones: ver.html?ruta=…  ·  desde un setlist, ?ruta=…&lista=…&item=…  ·  setlist entero, ?lista=…&todo=1
// Con &pdf=1 abre de una vez la ventana de imprimir, donde también se guarda como PDF.
(async () => {
  const q = new URLSearchParams(location.search), barra = document.getElementById("barra"), hoja = document.getElementById("cancion"), controles = document.getElementById("controles");
  const canciones = await leerCanciones().catch(() => null), porRuta = new Map((canciones || []).map((c) => [c.ruta, c]));
  let playlists = await leerPlaylists();

  const volver = () => el("a", { href: "./", className: "boton solo-icono", title: "Volver a la lista", ariaLabel: "Volver a la lista" }, icono("volver"));
  const imprimir = () => botonIcono("imprimir", "Imprimir o PDF", { onclick: () => window.print() });
  function encabezar(titulo, detalle, ...botones) {
    barra.replaceChildren(volver(), div("cab-texto", el("h1", { textContent: titulo }), el("p", { id: "detalle", className: "sutil", role: "status", textContent: detalle || "" })), ...botones.filter(Boolean));
  }

  async function dibujarArchivo({ ruta, titulo, tipo }) {
    const datos = await abrirArchivo(ruta);
    if (!datos) return el("p", { textContent: "Ese archivo todavía no ha llegado a este equipo. Vuelve a la lista con internet." });
    const src = URL.createObjectURL(datos);
    if (tipo === "PDF") return el("iframe", { src, title: titulo, className: "archivo" });
    const img = el("img", { src, alt: titulo, className: "archivo hoja" });
    await img.decode().catch(() => {});  // para que esté lista al imprimir
    return img;
  }

  if (q.get("todo")) {
    const lista = playlists.find((p) => p.id === q.get("lista"));
    const hojas = (await Promise.all((lista?.items || []).map(async (it) => {
      const entrada = porRuta.get(it.cancion);
      if (!entrada || entrada.tipo === "PDF") return null;  // un PDF guardado no se puede meter dentro de otro
      await completar(entrada);
      return entrada.archivo ? dibujarArchivo(entrada) : dibujarCancion(entrada.vista, corrimiento(entrada.vista, it), false);
    }))).filter(Boolean);
    const faltan = (lista?.items.length || 0) - hojas.length;
    document.title = lista?.nombre || "Setlist";
    encabezar(document.title, `${hojas.length} canciones` + (faltan ? ` · ${faltan} no salen (sin acordes o guardadas como PDF)` : ""), hojas.length && imprimir());
    hoja.replaceChildren(...hojas);
    if (q.get("pdf") && hojas.length) setTimeout(() => window.print(), 300);
    return;
  }

  // ---------- Una canción, sola o dentro de un setlist ----------
  hoja.className = "una";
  let entrada, item, grados = false, semitonos = 0, turno = 0, visor = null;
  // Acordes o letra: se recuerda en este equipo, para que quien canta siga viendo letras al pasar de canción.
  const pdf = !!q.get("pdf");
  let enLetra = !pdf && !q.get("hoja") && local.leer("verLetra") === true, tamano = tamanoLetra();
  const lista = () => playlists.find((p) => p.id === q.get("lista"));
  const enLista = () => { const it = lista()?.items[item]; return it?.cancion === entrada.ruta ? it : null; };

  // La canción de al lado en el setlist; se salta las que todavía no tienen acordes.
  function vecina(paso) {
    const items = enLista() ? lista().items : [];
    for (let i = item + paso; items[i]; i += paso) if (porRuta.has(items[i].cancion)) return i;
    return -1;
  }

  function botonVecina(paso) {
    const i = vecina(paso), c = i >= 0 && porRuta.get(lista().items[i].cancion), texto = paso < 0 ? "Anterior" : "Siguiente";
    const nombre = el("span", { textContent: c ? c.titulo : paso < 0 ? "Es la primera" : "Es la última" });
    return el("button", { type: "button", className: "paso " + (paso < 0 ? "antes" : "despues"), disabled: !c, ariaLabel: c ? `${texto}: ${c.titulo}` : texto, onclick: () => pasar(paso) },
      ...(paso < 0 ? [icono("volver"), nombre] : [nombre, icono("siguiente")]));
  }

  async function pasar(paso) {
    const i = vecina(paso);
    if (i < 0) return;
    await abrir(lista().items[i].cancion, i);
    // Reemplaza en vez de sumar: «atrás» sigue llevando a la lista.
    history.replaceState(null, "", "?" + new URLSearchParams({ ruta: entrada.ruta, lista: lista().id, item: i }));
    scrollTo(0, 0);
    controles.querySelector(paso < 0 ? ".antes" : ".despues").focus({ preventScroll: true });
  }

  const detalle = (c) => (enLista() ? `${item + 1} de ${lista().items.length} · ${lista().nombre}` : c.artista || c.compositor || "");

  async function abrir(ruta, i) {
    const mio = ++turno, nueva = porRuta.get(ruta), partitura = nueva.tipo === "PDF" ? await abrirPartitura(nueva) : null;
    const vista = partitura?.vista || (nueva.archivo ? await dibujarArchivo(nueva) : null);
    const fallo = await completar(nueva).then(() => false, () => true);
    if (mio !== turno) return partitura?.cerrar();  // mientras cargaba, pasaste a otra
    visor?.cerrar();
    visor = partitura;
    hoja.classList.toggle("con-pdf", !!visor);
    const anterior = hoja.querySelector(".archivo");
    if (anterior) URL.revokeObjectURL(anterior.src);
    entrada = nueva;
    item = i;
    vuelta = null;
    semitonos = entrada.vista && enLista() ? corrimiento(entrada.vista, enLista()) : entrada.vista && q.get("tono") ? semitonosHacia(entrada.vista.tono, q.get("tono")) ?? 0 : 0;  // &tono=: el PDF de la Mac
    if (fallo) {
      encabezar(entrada.titulo, "");
      controles.replaceChildren(...(enLista() ? [botonVecina(-1), botonVecina(1)] : []));
      hoja.replaceChildren(el("p", { textContent: "No se pudo abrir esta canción. Revisa que la app de la Mac esté encendida." }));
      return;
    }
    if (!entrada.archivo) return pintar();
    document.title = entrada.titulo;
    if (visor) return pintarVisor();
    encabezar(entrada.titulo, detalle(entrada), entrada.tipo === "PDF" && vista.src
      ? el("a", { href: vista.src, target: "_blank", rel: "noopener", className: "boton", title: "Abrir el PDF completo" }, icono("fuera"), "Abrir PDF") : imprimir());
    controles.replaceChildren(...(enLista() ? [botonVecina(-1), botonVecina(1)] : []));
    hoja.replaceChildren(vista);
  }

  // null si el PDF no está en este equipo o el visor no puede con él: entonces se abre como lo muestre el navegador.
  async function abrirPartitura({ ruta }) {
    const datos = await abrirArchivo(ruta);
    return datos ? abrirVisor(datos, () => pintarPagina()).catch(() => null) : null;
  }

  function pintarVisor() {
    const modos = MODOS_PDF.filter(([m]) => m !== "dos" || visor.total > 1).map(([m, texto]) => {
      const b = el("button", { type: "button", title: texto, ariaLabel: texto, onclick: () => visor.ponerModo(m) }, icono("pdf_" + m));
      b.dataset.modo = m;
      return b;
    });
    const grupo = div("modos", ...modos);
    grupo.setAttribute("role", "group");
    grupo.setAttribute("aria-label", "Cómo ver el PDF");
    encabezar(entrada.titulo, detalle(entrada), grupo);
    const pasarPagina = (paso, texto, dibujo) => el("button", { type: "button", id: paso < 0 ? "pagina-antes" : "pagina-despues", title: texto, ariaLabel: texto, onclick: () => visor.ir(paso) }, icono(dibujo));
    const cual = el("div", { id: "pagina-actual", className: "pagina-actual" });
    cual.setAttribute("role", "status");
    controles.replaceChildren(...[enLista() && botonVecina(-1), ...(visor.total > 1 ? [pasarPagina(-1, "Página anterior", "pagina_antes"), cual, pasarPagina(1, "Página siguiente", "pagina_despues")] : []), enLista() && botonVecina(1)].filter(Boolean));
    hoja.replaceChildren(visor.vista);
    pintarPagina();
  }

  function pintarPagina() {
    if (!visor) return;
    for (const b of barra.querySelectorAll("[data-modo]")) b.ariaPressed = String(b.dataset.modo === visor.modo);
    const cual = document.getElementById("pagina-actual");
    if (!cual) return;
    const n = visor.pagina + 1, dos = visor.modo === "dos" && n < visor.total;
    cual.replaceChildren(`${n}${dos ? "–" + (n + 1) : ""} de ${visor.total}`, el("small", { textContent: dos ? "páginas" : "página" }));
    document.getElementById("pagina-antes").disabled = !visor.pagina;
    document.getElementById("pagina-despues").disabled = visor.ultima;
  }

  async function ponerTono(s) {
    semitonos = entreMenos5y6(s);
    const c = entrada.vista, t = leerTono(c.tono), tono = nombreTono(t.pc + semitonos, t.menor);
    pintar();
    playlists = await leerPlaylists();
    const it = enLista();
    if (!it) return;
    it.tono = tono;
    delete it.semitonos;
    await guardarPlaylists(playlists);
    const avisar = (texto) => { const e = document.getElementById("detalle"); if (e) e.textContent = texto; };
    avisar(`${tono} queda guardado en «${lista().nombre}»`);
    clearTimeout(ponerTono.t);  // si vas tocando + varias veces, se manda una sola vez
    ponerTono.t = setTimeout(() => sincronizarGuardado().catch((e) => avisar("Guardado en este equipo. Falta sincronizar" + (e instanceof ErrorNube ? `: ${e.message}.` : "."))), 1500);
  }

  // Al cambiar entre acordes y letra se queda en la sección que estabas viendo; si vuelves sin moverte, en el mismo lugar.
  let vuelta = null;
  function cambiarVista() {
    const nombres = () => [...hoja.querySelectorAll(".sec b, .estrofa h2")], tope = barra.getBoundingClientRect().bottom + 48;
    const viendo = scrollY > 40 && nombres().filter((e) => e.getBoundingClientRect().top <= tope).at(-1)?.textContent;
    const y = scrollY, regreso = vuelta && Math.abs(vuelta.llegue - y) < 3 ? vuelta.salida : null;
    enLetra = !enLetra;
    local.guardar("verLetra", enLetra);
    pintar();
    const misma = viendo && nombres().find((e) => mismaSeccion(e.textContent, viendo));
    scrollTo(0, regreso ?? (misma ? misma.getBoundingClientRect().top + scrollY - barra.offsetHeight - 8 : 0));
    vuelta = { salida: y, llegue: scrollY };
  }

  function ponerTamano(n) {
    tamano = Math.max(0, Math.min(TAMANOS_LETRA.length - 1, n));
    local.guardar("tamanoLetra", tamano);
    pintar();
  }

  function vistaLetra(c) {
    if (c.letra) {
      const vista = dibujarLetra(c, semitonos);
      vista.style.setProperty("--letra", TAMANOS_LETRA[tamano] + "px");
      return vista;
    }
    return div("hoja vacia", el("p", { textContent: "Esta canción todavía no tiene letra." }),
      el("a", { className: "boton", href: "editor.html?" + new URLSearchParams({ ruta: entrada.ruta, letra: 1 }) }, icono("editar"), "Agregar la letra"));
  }

  function pintar() {
    const c = entrada.vista, t = leerTono(c.tono), tono = t && nombreTono(t.pc + semitonos, t.menor), foco = document.activeElement?.dataset?.foco;
    document.title = c.titulo + (t ? ` (${tono})` : "");
    const botonVista = el("button", { type: "button", textContent: enLetra ? "Acordes" : "Letra", title: enLetra ? "Ver los acordes" : "Ver la letra", onclick: cambiarVista });
    botonVista.dataset.foco = "vista";
    encabezar(c.titulo, detalle(c), botonVista, !enLetra && t && el("button", { type: "button", textContent: "Grados", ariaPressed: String(grados), title: "Ver los acordes como grados", onclick: () => { grados = !grados; pintar(); } }), imprimir());
    barra.querySelector("[aria-pressed]")?.setAttribute("data-foco", "grados");
    controles.replaceChildren(...[enLista() && botonVecina(-1), ...(t ? [
      enLetra ? el("button", { type: "button", textContent: "A−", title: "Letra más chica", ariaLabel: "Letra más chica", disabled: !c.letra || !tamano, onclick: () => ponerTamano(tamano - 1) })
        : botonIcono("menos", "Bajar medio tono", { className: "", onclick: () => ponerTono(semitonos - 1) }),
      el("button", { type: "button", className: "tono-actual", title: "Escoger el tono", ariaLabel: `Tono ${tono}. Tocar para escoger otro`, onclick: async (e) => {
        const s = await pedirTono("Tono de la canción", c.tono, semitonos, e.currentTarget);
        if (s !== null && s !== semitonos) ponerTono(s);
      } }, tono, el("small", { textContent: semitonos ? "original " + nombreTono(t.pc, t.menor) : "original" })),
      enLetra ? el("button", { type: "button", textContent: "A+", title: "Letra más grande", ariaLabel: "Letra más grande", disabled: !c.letra || tamano === TAMANOS_LETRA.length - 1, onclick: () => ponerTamano(tamano + 1) })
        : botonIcono("mas", "Subir medio tono", { className: "", onclick: () => ponerTono(semitonos + 1) })] : []), enLista() && botonVecina(1)].filter(Boolean));
    ["menos", "tono", "mas"].forEach((n, k) => { const b = controles.querySelectorAll("button:not(.paso)")[k]; if (b) b.dataset.foco = n; });
    if (foco) document.querySelector(`[data-foco=${foco}]`)?.focus({ preventScroll: true });
    hoja.replaceChildren(enLetra ? vistaLetra(c) : dibujarCancion(c, semitonos, grados));
  }

  if (!porRuta.has(q.get("ruta"))) {
    encabezar("Canción", "");
    hoja.append(el("p", { textContent: canciones ? "No encontré esa canción." : "Todavía no hay canciones en este equipo. Vuelve y pon tu clave." }));
    return;
  }
  await abrir(q.get("ruta"), Number(q.get("item")));
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
    // Con un PDF, las flechas (y los pedales que las imitan) pasan la página; al llegar al final, la canción.
    const enPaginas = visor && visor.modo !== "seguido" && { PageUp: -1, ArrowUp: -1, PageDown: 1, ArrowDown: 1 }[e.key];
    if (enPaginas) { e.preventDefault(); visor.ir(enPaginas); return; }
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (paso && !visor?.ir(paso)) pasar(paso);
  });
  if (pdf) setTimeout(() => window.print(), 300);
})();
