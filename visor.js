"use strict";
// Visor de PDF: una página, dos páginas o todas seguidas. Lo dibuja pdf.js (Mozilla, licencia Apache 2.0), que va guardado con la app.

const MODOS_PDF = [["una", "1 página"], ["dos", "2 páginas"], ["seguido", "Todas seguidas"]];
const MAX_PIXELES = 16e6;  // más grande que esto, el iPhone deja la página en blanco
let motorPdf;

const cargarMotorPdf = () => (motorPdf ||= import("./pdf.min.mjs").then((m) => {
  m.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", location.href).href;
  return m;
}).catch((e) => { motorPdf = null; throw e; }));

// Hay escaneos con imágenes que este motor dejaría en blanco sin avisar (JBIG2 y JPEG 2000).
const traeImagenRara = (bytes) => /\/(JBIG2|JPX)Decode/.test(new TextDecoder("latin1").decode(bytes));

// Devuelve { vista, total, modo, pagina, ultima, ponerModo, ir, cerrar }. Falla si el PDF no se puede dibujar aquí.
async function abrirVisor(archivo, alCambiar) {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (traeImagenRara(bytes)) throw new Error("PDF con imágenes que el visor no sabe leer");
  const carga = (await cargarMotorPdf()).getDocument({ data: bytes }), doc = await carga.promise;
  const paginas = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
  const medidas = paginas.map((p) => p.getViewport({ scale: 1 }));
  const vista = div("visor-pdf"), cajas = paginas.map((_, i) => el("div", { className: "pagina", role: "img", ariaLabel: `Página ${i + 1} de ${doc.numPages}` }));
  const hechas = new Map();  // página → { ancho, lienzo, tarea }
  let modo = MODOS_PDF.some(([m]) => m === local.leer("modoPdf")) ? local.leer("modoPdf") : "una", pagina = 0, cerca = null, ancho = 0;
  if (modo === "dos" && doc.numPages < 2) modo = "una";

  const porVista = () => (modo === "dos" ? 2 : 1);
  const visibles = () => cajas.map((_, i) => i).slice(pagina, pagina + porVista());

  function soltar(i) {
    hechas.get(i)?.tarea.cancel();
    hechas.delete(i);
    cajas[i].replaceChildren();
  }

  // Dibuja la página al ancho pedido. Mientras tanto se queda el dibujo anterior, para que no parpadee.
  async function dibujar(i, px) {
    if (hechas.get(i)?.ancho === px) return;
    hechas.get(i)?.tarea.cancel();
    const escala = px / medidas[i].width, fina = Math.min(devicePixelRatio || 1, 3, Math.sqrt(MAX_PIXELES / (px * medidas[i].height * escala)));
    const viewport = paginas[i].getViewport({ scale: escala * fina }), lienzo = el("canvas", { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    const tarea = paginas[i].render({ canvas: lienzo, viewport }), esta = { ancho: px, tarea };
    hechas.set(i, esta);
    try {
      await tarea.promise;
      if (hechas.get(i) === esta) cajas[i].replaceChildren(lienzo);
    } catch (e) {
      if (e?.name === "RenderingCancelledException") return;
      if (hechas.get(i) === esta) hechas.delete(i);
      cajas[i].textContent = "No se pudo mostrar esta página.";
    }
  }

  function medir(i, px) {
    cajas[i].style.width = px + "px";
    cajas[i].style.height = px * medidas[i].height / medidas[i].width + "px";
  }

  // Una o dos páginas: enteras, lo más grandes que quepan entre las dos barras.
  function mostrarPaginas() {
    vista.replaceChildren();  // si se mide con todas las páginas puestas, el teléfono da un alto que no es
    const ver = visibles(), alto = Math.max(160, innerHeight - (vista.getBoundingClientRect().top + scrollY) - (document.getElementById("controles")?.offsetHeight || 0) - 8);
    const tope = (i) => Math.min((ancho - 8 * (porVista() - 1)) / porVista(), alto * medidas[i].width / medidas[i].height);
    vista.replaceChildren(...ver.map((i) => cajas[i]));
    ver.forEach((i) => medir(i, Math.floor(tope(i))));
    const vecinas = [pagina - porVista(), pagina + porVista()].flatMap((n) => [n, n + porVista() - 1]).filter((i) => cajas[i]);
    for (const i of hechas.keys()) if (!ver.includes(i) && !vecinas.includes(i)) soltar(i);
    // Las vecinas quedan listas para pasar la página al instante.
    Promise.all(ver.map((i) => dibujar(i, Math.floor(tope(i))))).then(() => { if (cajas[ver[0]].isConnected && modo !== "seguido") vecinas.forEach((i) => dibujar(i, Math.floor(tope(i)))); });
  }

  function mostrarSeguidas() {
    const px = Math.floor(Math.min(ancho, 1000));
    if (vista.children.length !== cajas.length) vista.replaceChildren(...cajas);
    cajas.forEach((_, i) => medir(i, px));
    cerca?.disconnect();
    cerca = new IntersectionObserver((es) => es.forEach((e) => { const i = cajas.indexOf(e.target); if (e.isIntersecting) dibujar(i, px); else soltar(i); }), { rootMargin: "100% 0px" });
    cajas.forEach((c) => cerca.observe(c));
  }

  const tapado = () => document.getElementById("barra")?.offsetHeight || 0;  // lo que cubre la barra de arriba
  const llevarA = (i, suave) => scrollTo({ top: i ? cajas[i].getBoundingClientRect().top + scrollY - tapado() - 4 : 0, behavior: suave && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });

  function mostrar() {
    vista.dataset.modo = modo;
    if (modo === "seguido") return mostrarSeguidas();
    cerca?.disconnect();
    mostrarPaginas();
  }

  function ponerModo(m) {
    modo = m;
    local.guardar("modoPdf", m);
    if (m === "dos") pagina -= pagina % 2;
    if (m !== "seguido") scrollTo(0, 0);
    mostrar();
    if (m === "seguido") llevarA(pagina);
    alCambiar();
  }

  // Pasa una vista. Devuelve false si ya no hay más para ese lado.
  function ir(paso) {
    const n = pagina + paso * porVista();
    if (n < 0 || n >= doc.numPages) return false;
    pagina = n;
    if (modo === "seguido") llevarA(n, true); else mostrar();
    alCambiar();
    return true;
  }

  // En «Todas seguidas», la página actual es la que está a media pantalla.
  function alRodar() {
    if (modo !== "seguido") return;
    const n = Math.max(0, cajas.findLastIndex((c) => c.getBoundingClientRect().top <= innerHeight / 2));
    if (n !== pagina) { pagina = n; alCambiar(); }
  }

  function alCambiarTamano() {
    const nuevo = vista.clientWidth;
    if (!nuevo) return;
    const i = pagina;
    ancho = nuevo;
    mostrar();
    if (modo === "seguido" && i) llevarA(i);
  }
  const mira = new ResizeObserver(() => { if (vista.clientWidth !== ancho) alCambiarTamano(); });
  mira.observe(vista);  // también avisa la primera vez, al ponerlo en la página
  const girar = () => { if (modo !== "seguido") alCambiarTamano(); };
  addEventListener("resize", girar);
  addEventListener("scroll", alRodar, { passive: true });

  // Tocar la mitad derecha o izquierda, o deslizar el dedo, pasa la página.
  let toque = null;
  const sinZoom = () => (window.visualViewport?.scale || 1) < 1.05;
  vista.addEventListener("click", (e) => { if (modo !== "seguido" && sinZoom()) ir(e.clientX > innerWidth / 2 ? 1 : -1); });
  vista.addEventListener("touchstart", (e) => { toque = e.touches.length === 1 && sinZoom() ? e.touches[0] : null; }, { passive: true });
  vista.addEventListener("touchend", (e) => {
    if (!toque || modo === "seguido") return;
    const x = e.changedTouches[0].clientX - toque.clientX, y = e.changedTouches[0].clientY - toque.clientY;
    toque = null;
    if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) ir(x < 0 ? 1 : -1);
  }, { passive: true });

  return {
    vista, total: doc.numPages, ponerModo, ir,
    get modo() { return modo; },
    get pagina() { return pagina; },
    get ultima() { return pagina + porVista() >= doc.numPages; },
    cerrar() {
      removeEventListener("resize", girar);
      removeEventListener("scroll", alRodar);
      mira.disconnect();
      cerca?.disconnect();
      for (const { tarea } of hechas.values()) tarea.cancel();
      carga.destroy();
    },
  };
}
