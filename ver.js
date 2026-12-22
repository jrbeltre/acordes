"use strict";
// Ver canciones fuera de la Mac: ver.html?ruta=…  ·  desde un setlist, ?ruta=…&lista=…&item=…  ·  setlist entero, ?lista=…&todo=1
// Con &pdf=1 abre de una vez la ventana de imprimir, donde también se guarda como PDF.
(async () => {
  const q = new URLSearchParams(location.search), barra = document.getElementById("barra"), hoja = document.getElementById("cancion");
  const volver = el("a", { href: "./", textContent: "← Volver" });
  const boton = (texto, activo, onclick) => el("button", { type: "button", textContent: texto, className: activo ? "si" : "", ariaPressed: String(activo), onclick });
  const imprimir = () => boton("Imprimir o PDF", false, () => window.print());
  const eti = (textContent) => el("span", { className: "eti", role: "status", textContent });
  const canciones = await leerCanciones().catch(() => null);
  let playlists = await leerPlaylists();

  if (q.get("todo")) {
    const lista = playlists.find((p) => p.id === q.get("lista")), porRuta = new Map((canciones || []).map((c) => [c.ruta, c]));
    const hojas = (lista?.items || []).filter((it) => porRuta.has(it.cancion)).map((it) => {
      const { c } = porRuta.get(it.cancion);
      return dibujarCancion(c, corrimiento(c, it), false);
    });
    const faltan = (lista?.items.length || 0) - hojas.length;
    document.title = lista?.nombre || "Setlist";
    barra.append(volver, imprimir(), eti(`${hojas.length} canciones de «${document.title}»` + (faltan ? ` · ${faltan} sin acordes no salen` : "")));
    hoja.replaceChildren(...hojas);
    if (q.get("pdf") && hojas.length) setTimeout(() => window.print(), 300);
    return;
  }

  const entrada = canciones?.find((c) => c.ruta === q.get("ruta"));
  if (!entrada) {
    barra.append(volver);
    hoja.append(el("p", { textContent: canciones ? "No encontré esa canción." : "Todavía no hay canciones en este equipo. Vuelve y pon tu clave." }));
    return;
  }
  const c = entrada.c, t = leerTono(c.tono);
  const buscarItem = () => {
    const lista = playlists.find((p) => p.id === q.get("lista")), it = lista?.items[Number(q.get("item"))];
    return it?.cancion === entrada.ruta ? { lista, it } : null;
  };
  let grados = false, semitonos = buscarItem() ? corrimiento(c, buscarItem().it) : 0, aviso = "";

  async function elegirTono(s) {
    semitonos = s;
    playlists = await leerPlaylists();
    const enLista = buscarItem();
    if (enLista) {
      enLista.it.tono = nombreTono(t.pc + s, t.menor);
      delete enLista.it.semitonos;
      await guardarPlaylists(playlists);
      sincronizarGuardado().then(() => { aviso = ""; pintar(); }, (e) => {
        aviso = "Guardado en este equipo. Falta sincronizar" + (e instanceof ErrorNube ? `: ${e.message}.` : ".");
        pintar();
      });
    }
    pintar();
  }

  function pintar() {
    const enLista = buscarItem();
    barra.replaceChildren(...[volver,
      ...(t ? [
        eti(enLista ? `Setlist «${enLista.lista.nombre}» · el tono queda guardado ahí:` : "Tono:"),
        ...[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((s) => boton(nombreTono(t.pc + s, t.menor), s === semitonos, () => elegirTono(s))),
        el("span", { className: "sep" }),
        boton("Acordes", !grados, () => { grados = false; pintar(); }), boton("Grados", grados, () => { grados = true; pintar(); })] : []),
      imprimir(), aviso ? eti(aviso) : null].filter(Boolean));
    hoja.replaceChildren(dibujarCancion(c, semitonos, grados));
  }
  document.title = `${c.titulo}${t ? ` (${nombreTono(t.pc + semitonos, t.menor)})` : ""}`;
  pintar();
  if (q.get("pdf")) setTimeout(() => window.print(), 300);
})();
