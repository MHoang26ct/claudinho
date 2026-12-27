// The message navigator: a column of dots at the left edge of the
// conversation, one per message the person sent. The dot of the message being
// read stays lit; pointing at one shows what was asked and when, a click goes
// there. It follows the conversation through the DOM, so nothing has to tell
// it when a message is sent or another conversation opens.

(() => {
  const area = document.querySelector("main"), nav = document.createElement("nav"), trilha = document.createElement("div"), previa = document.createElement("div");
  nav.className = "navegador"; nav.setAttribute("aria-label", "Message navigation"); nav.hidden = true;
  trilha.className = "nav-trilha"; nav.append(trilha);
  previa.className = "nav-previa"; previa.id = "navPrevia"; previa.setAttribute("role", "tooltip"); previa.hidden = true;
  previa.innerHTML = '<div class="nav-texto" dir="auto"></div><div class="nav-meta"><span></span><time></time></div>';
  // right after the conversation: the dock and its menus come later and paint over it
  scroll.after(nav); area.append(previa);

  const TOPO = 18, VAO = 28;                                      // space above the column; the gutter it needs (4 + 20 + a little air)
  const quando = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
  const semMovimento = matchMedia("(prefers-reduced-motion: reduce)");
  const pontos = new Map();                                       // message → its dot
  let meus = [], atual = null, aberto = null, topoNosso = 0, medida = "";

  // ---- the card -------------------------------------------------------------------------
  // the message's own text, without its undo button and attachments
  const textoDe = (m) => [...m.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data).join("").trim();
  function mostra(m) {
    const ponto = pontos.get(m), d = new Date(m.dataset.quando || NaN), hora = previa.querySelector("time");
    if (aberto !== m) esconde();
    aberto = m;
    previa.querySelector(".nav-texto").textContent = textoDe(m) || "Attachment";
    previa.querySelector(".nav-meta span").textContent = `${meus.indexOf(m) + 1} of ${meus.length}`;
    hora.hidden = isNaN(d); hora.textContent = isNaN(d) ? "" : quando.format(d); hora.dateTime = isNaN(d) ? "" : d.toISOString();
    ponto.setAttribute("aria-describedby", previa.id);
    previa.hidden = false;
    const p = ponto.getBoundingClientRect(), a = area.getBoundingClientRect();
    previa.style.left = p.right - a.left + 8 + "px";
    previa.style.top = Math.max(8, Math.min(p.top + p.height / 2 - a.top - previa.offsetHeight / 2, a.height - previa.offsetHeight - 8)) + "px";
  }
  function esconde() {
    if (!aberto) return;
    pontos.get(aberto)?.removeAttribute("aria-describedby");
    aberto = null; previa.hidden = true;
  }

  // ---- the column -----------------------------------------------------------------------
  // Only the column scrolls: scrollIntoView would move the conversation too. Our
  // own scrolling is remembered, so that it does not close the card.
  const rola = (y) => { trilha.scrollTop = y; topoNosso = trilha.scrollTop; };
  const centra = () => { const p = pontos.get(atual); if (p && !trilha.matches(":hover")) rola(p.offsetTop + p.offsetHeight / 2 - trilha.clientHeight / 2); };
  function vai(m) {
    esconde();
    scroll.scrollTo({ top: m.offsetTop - 16, behavior: semMovimento.matches ? "auto" : "smooth" });
    m.classList.remove("piscando"); void m.offsetWidth; m.classList.add("piscando");
  }
  function foca(m) {
    const p = pontos.get(m);
    p.focus({ preventScroll: true });
    rola(Math.max(p.offsetTop + p.offsetHeight + 4 - trilha.clientHeight, Math.min(trilha.scrollTop, p.offsetTop - 4)));
    mostra(m);
  }
  function criaPonto(m) {
    const p = document.createElement("button");
    p.type = "button"; p.className = "nav-ponto"; p.tabIndex = -1; p.innerHTML = '<i aria-hidden="true"></i>';
    p.onpointerenter = p.onfocus = () => mostra(m);
    p.onclick = () => vai(m);
    p.onkeydown = (e) => {
      const i = meus.indexOf(m), alvo = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: meus.length - 1 }[e.key];
      if (alvo === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      foca(meus[Math.max(0, Math.min(alvo, meus.length - 1))]);
    };
    return p;
  }
  // new messages get a dot, the ones that are gone lose theirs; a reply changes nothing here
  function atualiza() {
    const agora = [...col.querySelectorAll(".msg.eu")];
    if (agora.length === meus.length && agora.every((m, i) => m === meus[i])) return;
    const ficam = new Set(agora);
    if (aberto && !ficam.has(aberto)) esconde();
    for (const [m, p] of pontos) if (!ficam.has(m)) { p.remove(); pontos.delete(m); }
    for (const m of agora) if (!pontos.has(m)) { const p = criaPonto(m); pontos.set(m, p); trilha.append(p); }
    meus = agora; medida = ""; if (!ficam.has(atual)) atual = null;
    meus.forEach((m, i) => pontos.get(m).setAttribute("aria-label", `Go to message ${i + 1}`));
    mede();
  }

  // ---- where it fits and which message is being read ----------------------------------------
  // The last message at or above the top of the view; at the very end, the last one.
  function acha() {
    if (!meus.length) return;
    let i = 0, fim = meus.length - 1;
    if (scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2) i = fim;
    else for (const y = scroll.scrollTop + 24; i < fim;) { const meio = (i + fim + 1) >> 1; if (meus[meio].offsetTop <= y) i = meio; else fim = meio - 1; }
    if (meus[i] === atual) return;
    const antes = pontos.get(atual), p = pontos.get(meus[i]);
    if (antes) { antes.removeAttribute("aria-current"); antes.tabIndex = -1; }
    atual = meus[i]; p.setAttribute("aria-current", "location"); p.tabIndex = 0;
    centra();
  }
  // It ends where the conversation ends (interface.js keeps that just above the
  // dock), and leaves when the gutter is too narrow for it to clear the text.
  function mede() {
    const vao = col.getBoundingClientRect().left - area.getBoundingClientRect().left, altura = scroll.offsetHeight - TOPO;
    const cabe = meus.length > 0 && vao >= VAO && altura >= 40, nova = `${cabe} ${altura} ${meus.length}`;
    if (nova !== medida) {
      medida = nova; nav.hidden = !cabe; nav.style.top = TOPO + "px"; nav.style.height = altura + "px";
      if (!cabe) esconde();
      centra();
      if (aberto) mostra(aberto);
    }
    acha();
  }

  trilha.addEventListener("pointerleave", () => { esconde(); centra(); });
  trilha.addEventListener("focusout", (e) => { if (!trilha.contains(e.relatedTarget)) esconde(); });
  trilha.addEventListener("scroll", () => { if (trilha.scrollTop !== topoNosso) { topoNosso = trilha.scrollTop; esconde(); } });
  // the card takes the first Escape, before anything else that listens for it
  addEventListener("keydown", (e) => { if (e.key === "Escape" && aberto) { e.stopPropagation(); esconde(); } }, true);
  scroll.addEventListener("scroll", acha, { passive: true });
  new MutationObserver(atualiza).observe(col, { childList: true });
  // (the window and the conversation by size; the dock through the inline `bottom` it leaves on
  // #scroll, since watching that size too makes the browser report a ResizeObserver loop)
  const tamanho = new ResizeObserver(mede); tamanho.observe(area); tamanho.observe(col);
  new MutationObserver(mede).observe(scroll, { attributes: true, attributeFilter: ["style"] });
  atualiza();
})();
