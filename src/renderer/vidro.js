// The glass of each part of the window. A part keeps the plain blurred glass
// ("Standard", the colours above it in Customize) or takes a look of its own:
// Liquid Glass, which bends the wallpaper at its edges like a lens and catches
// the light on its rim, or a frosted material from ultra thin to ultra thick.
// The bending is an SVG displacement filter over what is behind the element,
// drawn for its size and corners; the looks live in config.visual.vidros.

// part → [name in the menu, what gets the lens, the small things that only get its colour and blur]
const VIDRO_PARTES = {
  composer: ["Message box", ".composer"],
  mensagens: ["Messages", ".msg.claude .corpo, .msg.eu, .boas-cartao", ".sugestoes button, .pensando, .aviso, .resolvido, .acoes, .rac-topo, .rac-texto"],
  lado: ["Sidebar", ".side"],
  topo: ["Top bar", ".top"],
  detalhes: ["Details and side panel", ".info, .lateral"],
  cartoes: ["Tools and approvals", ".ferr, .perm, .pergunta, .limite, .card, .desfaz-card, .na-fila, .plano:not(.solto)"],
  janelas: ["Floating windows and menus", ".janelinha, .picker, .comandos, .menu, .radial-centro, .radial button:not(:hover)", ".clawd-balao, .ir-fim"],
};
// style → name, blur (px), saturation, how much of the glass colour covers the wallpaper (dark, light)
const VIDRO_ESTILOS = {
  padrao: ["Standard (color, opacity and blur above)"],
  liquidoClaro: ["Liquid Glass, clear", 1, 1.35, 0.16, 0.2],
  liquido: ["Liquid Glass, regular", 8, 1.6, 0.36, 0.44],
  ultrafino: ["Ultra thin material", 22, 1.6, 0.24, 0.32],
  fino: ["Thin material", 24, 1.6, 0.38, 0.46],
  medio: ["Regular material", 26, 1.7, 0.52, 0.6],
  grosso: ["Thick material", 28, 1.7, 0.68, 0.74],
  ultragrosso: ["Ultra thick material", 30, 1.7, 0.84, 0.87],
};
const VIDRO_TINTAS = { nenhuma: ["Clear"], destaque: ["Accent"], azul: ["Blue", "#0a84ff"], roxo: ["Purple", "#bf5af2"], ambar: ["Amber", "#ff9f0a"], branco: ["White", "#ffffff"] };
const VIDRO_PADRAO = Object.fromEntries(Object.keys(VIDRO_PARTES).map((p) => [p, { estilo: "padrao", mostra: "sempre", refracao: 0.6, tinta: "nenhuma", forca: 0.2, mistura: "normal" }]));

const vidros = (() => {
  // a docked panel only bends the wallpaper along the edge that faces the conversation
  const BORDAS = { lado: "d", topo: "b", detalhes: "e" };
  const LENTES = { liquidoClaro: 1, liquido: 1 };
  const NS = "http://www.w3.org/2000/svg", ALTO = 1600, QUIETO = 160;
  const svgEl = document.createElementNS(NS, "svg"), folha = document.createElement("style");
  svgEl.setAttribute("aria-hidden", "true"); svgEl.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
  document.body.append(svgEl); document.head.append(folha);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let perfis = {}, cores = { tom: "#110f0e", claro: false, acento: "#d97757" }, previa = "composer";

  // ---- the lens ---------------------------------------------------------------------------
  // How far each point is from the edge, and which way the edge is, become the
  // red and green of a picture: near the edge the glass shows what is further in.
  function mapa(w, h, raios, bordas, banda) {
    const q = Math.min(1, Math.sqrt(150000 / (w * h))), mw = Math.max(2, Math.round(w * q)), mh = Math.max(2, Math.round(h * q));
    const tela = document.createElement("canvas"); tela.width = mw; tela.height = mh;
    const ctx = tela.getContext("2d"), im = ctx.createImageData(mw, mh), d = im.data, longe = 1e4;
    // edges that do not bend are pushed out of the way
    const e = bordas && bordas !== "e" ? -longe : 0, t = bordas ? -longe : 0, r = bordas && bordas !== "d" ? w + longe : w, b = bordas && bordas !== "b" ? h + longe : h;
    const cx = (e + r) / 2, cy = (t + b) / 2, mx = (r - e) / 2, my = (b - t) / 2;
    for (let j = 0, o = 0; j < mh; j++) for (let i = 0; i < mw; i++, o += 4) {
      const x = (i + 0.5) / q - cx, y = (j + 0.5) / q - cy, raio = raios[y < 0 ? (x < 0 ? 0 : 1) : x < 0 ? 3 : 2];
      const qx = Math.abs(x) - mx + raio, qy = Math.abs(y) - my + raio, ox = Math.max(qx, 0), oy = Math.max(qy, 0), l = Math.hypot(ox, oy);
      const dentro = raio - l - Math.min(Math.max(qx, qy), 0);
      d[o] = d[o + 1] = d[o + 2] = 128; d[o + 3] = 255;
      if (dentro >= banda) continue;
      const k = 1 - Math.max(0, dentro) / banda, m = (1 - Math.sqrt(1 - k * k)) * 127;
      const nx = l ? ox / l : qx > qy ? 1 : 0, ny = l ? oy / l : qx > qy ? 0 : 1;
      d[o] = 128 - nx * m * Math.sign(x); d[o + 1] = 128 - ny * m * Math.sign(y);
    }
    ctx.putImageData(im, 0, 0);
    return tela.toDataURL();
  }
  // The light on the rim: bright at the top left, a weaker echo at the bottom
  // right. It is a background of the element, painted once: inside the filter it
  // would be drawn again on every frame of the wallpaper.
  CSS.registerProperty({ name: "--vd-brilho", syntax: "*", inherits: false });
  function brilho(w, h, [a, b, c, d]) {
    const caminho = `M${a} .75H${w - b}A${b} ${b} 0 0 1 ${w - 0.75} ${b}V${h - c}A${c} ${c} 0 0 1 ${w - c} ${h - 0.75}H${d}A${d} ${d} 0 0 1 .75 ${h - d}V${a}A${a} ${a} 0 0 1 ${a} .75Z`;
    const luz = (id, forca) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${w}" y2="${h}">${[[0, 0.8], [0.32, 0.2], [0.68, 0.14], [1, 0.55]].map(([p, o]) => `<stop offset="${p}" stop-color="#fff" stop-opacity="${o * forca}"/>`).join("")}</linearGradient>`;
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${NS}" width="${w}" height="${h}">${luz("a", 0.3)}${luz("b", 1)}<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter><g fill="none"><path d="${caminho}" stroke="url(#a)" stroke-width="9" filter="url(#s)"/><path d="${caminho}" stroke="url(#b)" stroke-width="1.5"/></g></svg>`)}")`;
  }
  const lentes = new Map();                                       // size, corners and strength → filter id
  let serie = 0;
  function lente(w, h, raios, bordas, refracao) {
    const chave = [w, h, raios, bordas, refracao].join("|");
    if (lentes.has(chave)) return lentes.get(chave);
    const id = "lente" + ++serie, f = document.createElementNS(NS, "filter"), lado = Math.min(bordas === "b" ? h * 2 : w, bordas && bordas !== "b" ? w : h);
    const banda = Math.max(6, Math.min(26, lado * 0.34)), caixa = `x="0" y="0" width="${w}" height="${h}"`;
    f.id = id;
    for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" })) f.setAttribute(k, v);
    f.innerHTML = `<feImage href="${mapa(w, h, raios, bordas, banda)}" ${caixa} preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${(banda * 4 * refracao).toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/>`;
    svgEl.append(f); lentes.set(chave, id);
    return id;
  }

  // ---- the looks, as CSS --------------------------------------------------------------------
  const corDaTinta = (p) => (p.tinta === "destaque" ? cores.acento : VIDRO_TINTAS[p.tinta]?.[1]);
  const multiplica = (p) => p.mistura === "multiplica" && corDaTinta(p) && p.forca > 0;
  function filtro(parte, p, idLente = "") {
    const [, blur, satura] = VIDRO_ESTILOS[p.estilo];
    return `blur(${blur}px) saturate(${satura})${idLente ? ` url(#${idLente})` : ""}${multiplica(p) ? ` url(#tinta-${parte})` : ""}`;
  }
  // Normal lays the tint over the glass. Multiply darkens through it: the glass
  // colour here, the wallpaper behind it in a filter.
  function fundo(p) {
    const e = VIDRO_ESTILOS[p.estilo], tinta = corDaTinta(p), cobre = e[cores.claro ? 4 : 3];
    let tom = rgb(cores.tom);
    if (!tinta) return `rgba(${tom}, ${cobre})`;
    const t = rgb(tinta);
    if (multiplica(p)) { tom = tom.map((v, i) => Math.round(v * (1 - p.forca + (p.forca * t[i]) / 255))); return `rgba(${tom}, ${cobre})`; }
    return `linear-gradient(rgba(${t}, ${p.forca}) 0 0), rgba(${tom}, ${cobre})`;
  }
  // Without the glass, what opens over other text or asks for approval turns
  // solid, so it can still be read; the rest leaves the wallpaper bare.
  const SOLIDAS = { janelas: 1, cartoes: 1 };
  const semVidro = (parte) => `{ background: ${SOLIDAS[parte === "previa" ? previa : parte] ? "var(--menu)" : "transparent"}; backdrop-filter: none !important; }`;
  function regras(base, seletor, parte, p) {
    const so = `${base} :is(${seletor})`;
    if (p.mostra === "nunca") return `${so} ${semVidro(parte)}`;
    return `${so} { background: var(--vd-brilho, none) 0 0 / 100% 100% border-box no-repeat, ${fundo(p)}; backdrop-filter: ${filtro(parte, p)}; }` + (p.mostra === "ativa" ? `\n${base}.sem-foco :is(${seletor}) ${semVidro(parte)}` : "");
  }
  const proprio = (p) => p && p.estilo !== "padrao" && VIDRO_ESTILOS[p.estilo];
  function escreve() {
    const linhas = [];
    svgEl.querySelectorAll("[id^=tinta-]").forEach((f) => f.remove());
    for (const [parte, p] of [...Object.entries(perfis), ["previa", perfis[previa]]]) {
      if (!proprio(p)) continue;
      const [, grandes, pequenos] = parte === "previa" ? [, ".vd-amostra"] : VIDRO_PARTES[parte];
      // without a wallpaper, or in the Light performance mode, the window is opaque
      linhas.push(regras(parte === "previa" ? "body" : "body.themed:not(.leve)", [grandes, pequenos].filter(Boolean).join(", "), parte, p));
      if (multiplica(p)) svgEl.insertAdjacentHTML("beforeend", `<filter id="tinta-${parte}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feFlood flood-color="${corDaTinta(p)}" flood-opacity="${p.forca}" result="t"/><feBlend in="t" in2="SourceGraphic" mode="multiply"/></filter>`);
    }
    folha.textContent = linhas.join("\n");
  }

  // ---- which elements have a lens now ----------------------------------------------------------
  // Only what is on screen gets one. While an element changes size (a reply
  // being written, the sidebar closing) it keeps the plain blur, and the lens
  // comes back once it rests.
  const rastro = new Map();                                       // element → { parte, w, h, visivel, pintou, timer, id }
  const solta = (el, s) => { if (s.id) { el.style.backdropFilter = ""; el.style.removeProperty("--vd-brilho"); s.id = ""; } };
  function pinta(el) {
    const s = rastro.get(el), p = s && perfis[s.parte === "previa" ? previa : s.parte];
    if (!s) return;
    clearTimeout(s.timer); s.timer = 0;
    if (!s.visivel || s.w < 8 || s.h < 8 || s.h > ALTO) { solta(el, s); return; }
    const cs = getComputedStyle(el), max = Math.min(s.w, s.h) / 2;
    const raios = ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"].map((k) => Math.max(1, Math.min(max, parseFloat(cs[k]) || 0)));
    s.id = lente(s.w, s.h, raios, BORDAS[s.parte] || "", p.refracao); s.pintou = performance.now();
    el.style.backdropFilter = filtro(s.parte, p, s.id);
    if (!BORDAS[s.parte]) el.style.setProperty("--vd-brilho", brilho(s.w, s.h, raios));
  }
  function mudou(el, s) {
    if (!s.timer && performance.now() - s.pintou > QUIETO * 2) { pinta(el); return; }
    solta(el, s); clearTimeout(s.timer); s.timer = setTimeout(() => pinta(el), QUIETO);
  }
  const tamanho = new ResizeObserver((lista) => { for (const { target: el, borderBoxSize: [c] } of lista) { const s = rastro.get(el), w = Math.ceil(c.inlineSize), h = Math.ceil(c.blockSize); if (s && (w !== s.w || h !== s.h)) { s.w = w; s.h = h; mudou(el, s); } } });
  const naTela = new IntersectionObserver((lista) => { for (const { target: el, isIntersecting } of lista) { const s = rastro.get(el); if (s && s.visivel !== isIntersecting) { s.visivel = isIntersecting; pinta(el); } } }, { rootMargin: "80px" });
  let timerColeta = 0;
  function coleta(repinta) {
    clearTimeout(timerColeta); timerColeta = 0;
    const agora = new Map(), base = document.body.classList.contains("themed") && !document.body.classList.contains("leve");
    for (const [parte, p] of [...Object.entries(perfis), ["previa", perfis[previa]]]) {
      if (!proprio(p) || !LENTES[p.estilo] || (parte !== "previa" && !base)) continue;
      document.querySelectorAll(parte === "previa" ? ".vd-amostra" : VIDRO_PARTES[parte][1]).forEach((el) => agora.set(el, parte));
    }
    for (const [el, s] of rastro) if (agora.get(el) !== s.parte) { solta(el, s); clearTimeout(s.timer); tamanho.unobserve(el); naTela.unobserve(el); rastro.delete(el); }
    for (const [el, parte] of agora) {
      if (rastro.has(el)) { if (repinta) pinta(el); continue; }
      rastro.set(el, { parte, w: 0, h: 0, visivel: false, pintou: -1e4, timer: 0, id: "" }); tamanho.observe(el); naTela.observe(el);
    }
    const usados = new Set([...rastro.values()].map((s) => s.id));
    for (const [chave, id] of lentes) if (!usados.has(id)) { document.getElementById(id)?.remove(); lentes.delete(chave); }
  }
  const algumaLente = () => rastro.size || Object.values(perfis).some((p) => proprio(p) && LENTES[p.estilo]);
  new MutationObserver(() => { if (!timerColeta && algumaLente()) timerColeta = setTimeout(coleta, 120); }).observe(document.body, { childList: true, subtree: true });

  const foco = () => document.body.classList.toggle("sem-foco", !document.hasFocus());
  addEventListener("focus", foco); addEventListener("blur", foco); foco();

  // `novos` comes from the settings; `c` is the glass colour in the shade in use
  let antes = "";
  function aplica(novos, c) {
    const chave = JSON.stringify([novos, c, previa, document.body.className]);
    if (chave === antes) return;
    antes = chave; cores = c;
    perfis = Object.fromEntries(Object.entries(VIDRO_PADRAO).map(([parte, p]) => [parte, { ...p, ...novos?.[parte] }]));
    escreve(); coleta(true);
  }
  return { aplica, mostraPrevia(parte) { previa = VIDRO_PARTES[parte] ? parte : "composer"; antes = ""; }, get lentes() { return lentes.size; } };
})();
