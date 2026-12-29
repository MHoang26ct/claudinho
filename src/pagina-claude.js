// What Claude does inside a page of the Browser: read it, click, type, press a
// key, scroll. claude-web.js sends this function to the page as text and runs
// it in a JavaScript world of its own, which the page can't see or change, so
// it can use nothing from outside itself.
//
// Everything happens through the page's own events. A real click or key would
// take the cursor from the message box, and what is typed would land there.
//
// `site` is where Claude may act: if the page is somewhere else by now, nothing
// is done. A ref names an element of one document only: `serie` is new in each
// call, and the first one a document gets stays in all its refs.
//
// An answer keeps the page's words apart from ours: `erro` is ours, `diz`,
// `feito` and `valor` are the page's, and claude-web.js puts those in a fence.
export function pagina(op, a, site, serie) {
  if (a.ate && Date.now() > a.ate) return { tarde: true };   // the page was busy, and Claude was told this failed
  if (site && location.host.replace(/^www\./, "") !== site) return { mudou: location.href };
  const M = (globalThis.__claudinho ??= { doc: serie, n: 0, refs: new WeakMap(), els: new Map() });
  const refDe = (el) => {
    let r = M.refs.get(el);
    if (!r) { r = `e${M.doc}_${++M.n}`; M.refs.set(el, r); M.els.set(r, new WeakRef(el)); }
    return r;
  };
  const curto = (t, n = 160) => { t = String(t ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
  const TEXTO = /^(text|search|url|tel|email|password|number)$/, VALOR = /^(date|time|datetime-local|month|week|color|range)$/;
  const ehCampo = (el) => el.localName === "textarea" || (el.localName === "input" && TEXTO.test(el.type));
  // what must never leave the page: passwords and card numbers
  const secreto = (el) => el.type === "password" || /(^|\s)(cc-|current-password|new-password|one-time-code)/.test(el.autocomplete || "");
  const valorDe = (el) => (secreto(el) ? (el.value ? "(filled, not shown)" : "") : curto(el.value, 300));

  function papel(el, cs, pai) {
    const tag = el.localName, r = el.getAttribute("role");
    if (tag === "a" && el.hasAttribute("href")) return "link";
    if (tag === "button" || tag === "summary") return r && r !== "button" ? r : "button";
    if (tag === "select") return el.multiple ? "listbox" : "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      if (el.type === "hidden") return null;
      return { checkbox: r === "switch" ? "switch" : "checkbox", radio: "radio", submit: "button", button: "button", reset: "button", image: "button", file: "file chooser", range: "slider", search: "searchbox", number: "spinbutton" }[el.type] || (VALOR.test(el.type) ? el.type : r || "textbox");
    }
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return "textbox";
    if (PAPEIS.includes(r)) return r;
    if (tag === "label" || tag === "body" || tag === "html") return null;
    // no role, but made to be clicked
    if (el.hasAttribute("onclick") || (cs.cursor === "pointer" && pai !== "pointer")) return "clickable";
    return null;
  }
  function nome(el) {
    const por = el.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).filter(Boolean).join(" ");
    const dentro = () => el.innerText || [...el.querySelectorAll("img[alt], svg title, [aria-label]")].map((x) => x.alt || x.getAttribute("aria-label") || x.textContent).join(" ");
    const campo = /^(input|textarea|select)$/.test(el.localName);
    return curto(por || el.getAttribute("aria-label") || (campo ? [...(el.labels || [])].map((l) => l.innerText).join(" ") || el.placeholder || (/^(submit|button|reset)$/.test(el.type) ? el.value || el.type : el.alt) : dentro()) || el.title || el.getAttribute("name") || el.id);
  }
  function linhaDe(el, r, alvo = el) {   // `alvo`: what to click for it
    let s = `[${refDe(alvo)}] ${r} "${nome(el)}"`;
    const estado = [], tag = el.localName;
    if (tag === "a") { const u = el.href; s += ` → ${curto(u.startsWith(location.origin + "/") ? u.slice(location.origin.length) : u, 200)}`; }
    if (ehCampo(el) || VALOR.test(el.type || "")) { const v = valorDe(el); if (v) s += ` = "${v}"`; }
    else if (tag === "select") { const o = [...el.options]; s += ` = "${[...el.selectedOptions].map((x) => curto(x.text, 60)).join(", ")}" (options: ${o.slice(0, 40).map((x) => curto(x.text, 60)).join(" | ")}${o.length > 40 ? ` | … ${o.length - 40} more` : ""})`; }
    else if (r === "textbox" && el.isContentEditable) s += ` = "${curto(el.innerText, 300)}"`;
    if (el.type === "checkbox" || el.type === "radio") estado.push(el.checked ? "checked" : "not checked");
    if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true") estado.push("disabled");
    if (el.readOnly) estado.push("read-only");
    if (el.required) estado.push("required");
    for (const k of ["checked", "selected", "expanded", "pressed", "invalid", "current"]) { const v = el.getAttribute("aria-" + k); if (v && v !== "false") estado.push(v === "true" ? k : `${k}: ${v}`); else if (v && k === "expanded") estado.push("collapsed"); }
    return s + (estado.length ? ` (${estado.join(", ")})` : "");
  }

  const PAPEIS = ["button", "link", "checkbox", "radio", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox", "textbox", "searchbox", "slider", "spinbutton", "treeitem"];
  const CONTROLES = "a[href], button, input, select, textarea, summary, [onclick], " + PAPEIS.map((p) => `[role=${p}]`).join(", ");

  // The page as text, top to bottom, with a ref on each thing that can be used.
  // What is hidden stays out: it isn't what the person sees, and it is where a page would hide orders to Claude.
  function le(raiz) {
    const linhas = []; let texto = "";
    const solta = (antes = "") => { const t = curto(texto, 4000); if (t) linhas.push(antes + t); texto = ""; };
    const filhos = (el) => (el.shadowRoot ? el.shadowRoot.childNodes : el.localName === "slot" && el.assignedNodes().length ? el.assignedNodes() : el.childNodes);
    const anda = (no, visivel, cursor, pre) => {
      if (no.nodeType === 3) {
        if (!visivel) return;
        if (pre && no.data.includes("\n")) no.data.split("\n").forEach((l, i) => { if (i) solta(); texto += l; }); else texto += no.data;
        return;
      }
      if (no.nodeType !== 1) return;
      const tag = no.localName;
      if (/^(script|style|noscript|template|head|link|meta|svg|datalist)$/.test(tag)) return;
      const cs = getComputedStyle(no);
      if (cs.display === "none") return;
      const some = cs.opacity === "0", apagado = some || visivel === null, ve = !apagado && cs.visibility === "visible";   // null: inside something with no opacity
      const desce = () => { for (const f of filhos(no)) anda(f, apagado ? null : ve, cs.cursor, cs.whiteSpaceCollapse === "preserve"); };
      const r = papel(no, cs, cursor);
      // (styled checkboxes and file inputs are often there with no opacity)
      if (r && (ve || (some && visivel !== null && tag === "input")) && (cs.display === "contents" || no.getClientRects().length)) {
        solta(); linhas.push(linhaDe(no, r));
        // one line isn't enough for a card that is all one link, or for a branch of a tree
        if (!ehCampo(no) && !/^(input|select)$/.test(tag) && !no.isContentEditable && (no.querySelector(CONTROLES) || no.innerText?.length > 160)) { desce(); solta(); }
        return;
      }
      // a checkbox that isn't drawn, only its label is: the label is what to click
      if (tag === "label" && ve && /^(checkbox|radio|file)$/.test(no.control?.type || "") && !no.control.getClientRects().length) {
        solta(); linhas.push(linhaDe(no.control, papel(no.control, cs, cursor), no));
        if (no.querySelector("a[href], button")) { desce(); solta(); }
        return;
      }
      if (tag === "br") { solta(); return; }
      if (!ve && !no.children.length && !no.shadowRoot) return;
      if (tag === "img") { if (ve && no.alt) texto += ` (image: ${curto(no.alt)}) `; return; }
      if (/^(iframe|frame|canvas|video|embed|object)$/.test(tag)) {
        if (ve) { solta(); linhas.push(tag === "iframe" || tag === "frame" ? `(embedded page ${curto(no.src, 200)}: what is in it is not listed here)` : `(${tag} ${no.clientWidth}x${no.clientHeight}${nome(no) ? `: ${nome(no)}` : ""})`); }
        return;
      }
      if (/^(td|th)$/.test(tag)) { if (texto.trim()) texto += " | "; desce(); return; }
      const bloco = !/^(inline|contents)/.test(cs.display);
      if (bloco) solta();
      if ((tag === "dialog" && no.open) || /^(alert)?dialog$/.test(no.getAttribute("role") || "")) if (ve) linhas.push(`(dialog "${curto(no.getAttribute("aria-label") || "", 80)}")`);
      desce();
      if (bloco) solta(/^h[1-6]$/.test(tag) ? "#".repeat(+tag[1]) + " " : tag === "li" ? "- " : "");
    };
    anda(raiz, true, "", false); solta();
    return linhas;
  }

  // ---- finding what to act on ---------------------------------------------------------------
  const dentro = (pai, el) => { for (let n = el; n; n = n.assignedSlot || n.parentNode || n.host) if (n === pai) return true; return false; };
  const descreve = (el) => { const t = curto(el.getAttribute?.("aria-label") || el.labels?.[0]?.innerText || (el.localName === "select" ? "" : el.innerText) || el.placeholder || el.alt || el.id, 60); return `<${el.localName}>${t ? ` "${t}"` : ""}`; };
  function noPonto(x, y) {
    let e = document.elementFromPoint(x, y);
    while (e?.shadowRoot) { const d = e.shadowRoot.elementFromPoint(x, y); if (!d || d === e) break; e = d; }
    return e;
  }
  const SUMIU = "That ref is not on this page any more. Read the page again to get new ones.";
  function acha() { const el = M.els.get(a.ref)?.deref(); return el?.isConnected ? el : null; }
  // The middle of the element, scrolled into view
  function meio(el) {
    const caixa = () => [...el.getClientRects()].find((r) => r.width > 0 && r.height > 0);
    let r = caixa(); if (!r) return null;
    const fora = () => { const x = r.x + r.width / 2, y = r.y + r.height / 2; return x < 0 || y < 0 || x >= innerWidth || y >= innerHeight; };
    if (fora() || !dentro(el, noPonto(r.x + r.width / 2, r.y + r.height / 2))) { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); r = caixa(); if (!r || fora()) return null; }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  const FOCAVEL = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]';
  const travado = (el) => el.matches(":disabled") || el.getAttribute("aria-disabled") === "true" || (el.localName === "label" && !!el.control?.disabled);

  function clica() {
    let el, p;
    if (a.ref) {
      el = acha(); if (!el) return { erro: SUMIU };
      if (travado(el)) return { erro: "That element is disabled.", diz: descreve(el) };
      p = meio(el); if (!p) return { erro: "That element can't be seen on the page now.", diz: descreve(el) };
      const cima = noPonto(p.x, p.y);
      if (cima && !dentro(el, cima) && !dentro(cima, el) && ![...(el.labels || [])].some((l) => dentro(l, cima))) return { erro: "Something covers that element. Deal with it first.", diz: `${descreve(cima)} covers ${descreve(el)}` };
      if (cima && dentro(el, cima)) el = cima;
    } else {
      p = { x: a.x, y: a.y }; el = noPonto(p.x, p.y);
      if (!el) return { erro: `There is nothing at ${p.x}, ${p.y}: the visible page is ${innerWidth}x${innerHeight}.` };
    }
    if (/^i?frame$/.test(el.localName)) return { erro: "That is an embedded page. Open its address to use it.", diz: curto(el.src, 200) };
    if (el.localName === "input" && el.type === "file") return { erro: "Only the person can choose files. Ask them to do it." };
    if (el.localName === "select") return { erro: "To choose in this list, use type with the option's text." };
    const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y, button: 0 };
    const pt = { ...o, pointerId: 1, isPrimary: true, pointerType: "mouse" };
    for (const [T, tipo] of [[PointerEvent, "pointerover"], [MouseEvent, "mouseover"], [PointerEvent, "pointermove"], [MouseEvent, "mousemove"]]) el.dispatchEvent(new T(tipo, T === PointerEvent ? pt : o));
    const quem = descreve(el);
    for (let vez = 1; vez <= (a.double ? 2 : 1); vez++) {
      const b = { buttons: 1, detail: vez };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...pt, ...b }));
      if (el.dispatchEvent(new MouseEvent("mousedown", { ...o, ...b }))) { const f = el.closest(FOCAVEL); if (f) f.focus({ preventScroll: true }); else document.activeElement?.blur?.(); }
      el.dispatchEvent(new PointerEvent("pointerup", { ...pt, detail: vez })); el.dispatchEvent(new MouseEvent("mouseup", { ...o, detail: vez }));
      el.dispatchEvent(new PointerEvent("click", { ...pt, detail: vez }));
    }
    if (a.double) el.dispatchEvent(new MouseEvent("dblclick", { ...o, detail: 2 }));
    return { feito: quem, ...p };
  }

  // ---- typing and keys ------------------------------------------------------------------------
  const CODIGOS = { Enter: 13, Escape: 27, Backspace: 8, Delete: 46, Tab: 9, " ": 32, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34 };
  function evento(tipo, el, key, mods = []) {
    const keyCode = CODIGOS[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const code = key === " " ? "Space" : /^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : /^\d$/.test(key) ? "Digit" + key : key;
    return el.dispatchEvent(new KeyboardEvent(tipo, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true, view: window, shiftKey: mods.includes("shift"), ctrlKey: mods.includes("control"), altKey: mods.includes("option"), metaKey: mods.includes("command") }));
  }
  const ativo = () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e || document.body; };
  const mudaValor = (el, v) => {
    // through the prototype: React and others watch the element's own property
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
    for (const t of ["input", "change"]) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
  };
  // The key goes to the page as events; what a browser does by itself with it is done here.
  function aperta(el, key, mods) {
    if (!evento("keydown", el, key, mods)) { evento("keyup", ativo(), key, mods); return; }
    const so = !mods.some((m) => m !== "shift"), edita = ehCampo(el) || el.isContentEditable;
    if (so && (key === "Enter" || key.length === 1)) evento("keypress", el, key, mods);
    let nada = false;   // a browser would do something here that this can't
    if (!so) nada = true;
    else if (key === "Tab") anda(el, mods.includes("shift"));
    else if (key === "Enter" && el.localName === "input" && el.form) {
      const b = [...el.form.elements].find((x) => (x.type === "submit" || x.type === "image") && x.form === el.form);
      el.dispatchEvent(new Event("change", { bubbles: true }));
      if (b) { if (!travado(b)) b.click(); } else el.form.requestSubmit();
    }
    else if ((key === "Enter" && el.matches("a[href], button, summary")) || (key === " " && el.matches("button, summary, input[type=checkbox], input[type=radio]"))) el.click();
    else if (key === "Enter" && edita && el.localName !== "input") document.execCommand(el.localName === "textarea" ? "insertText" : "insertParagraph", false, "\n");
    else if (key === "Backspace" && edita) document.execCommand("delete");
    else if (key === "Delete" && edita) document.execCommand("forwardDelete");
    else if (key.length === 1 && edita) document.execCommand("insertText", false, key);
    else if (key === "Escape") [...document.querySelectorAll("dialog:modal")].pop()?.requestClose?.();
    else if (/^(Arrow|Home$|End$|Page)/.test(key)) nada = true;
    evento("keyup", key === "Tab" ? ativo() : el, key, mods);
    return nada;
  }
  // Tab: the focus goes to the next thing that takes it, in the order a browser follows
  function anda(de, volta) {
    const raiz = [...document.querySelectorAll("dialog:modal")].pop() || document;
    const todos = [...raiz.querySelectorAll(FOCAVEL)].filter((e) => e.tabIndex >= 0 && !e.matches(":disabled") && !e.closest("[inert]") && e.getClientRects().length && e.checkVisibility({ visibilityProperty: true })
      && !(e.type === "radio" && e.name && !e.checked && [...document.getElementsByName(e.name)].some((o) => o !== e && o.form === e.form && o.type === "radio" && (o.checked || o === de))));
    const lista = [...todos.filter((e) => e.tabIndex > 0).sort((x, y) => x.tabIndex - y.tabIndex), ...todos.filter((e) => !e.tabIndex)];
    if (!lista.length) return;
    let i = lista.indexOf(de);
    if (i < 0) { const depois = lista.findIndex((e) => de.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING); i = volta ? (depois < 0 ? lista.length : depois) : (depois < 0 ? lista.length : depois) - 1; }
    lista[(i + (volta ? -1 : 1) + lista.length) % lista.length].focus({ focusVisible: true });
  }
  function digita() {
    let el = acha(); if (!el) return { erro: SUMIU };
    if (!/^(input|textarea|select)$/.test(el.localName) && !el.isContentEditable) el = el.querySelector("input:not([type=hidden]), textarea, select, [contenteditable='true'], [contenteditable='']") || el;
    const p = meio(el), quem = descreve(el), t = a.text;
    if (travado(el) || el.readOnly) return { erro: `That field can't be changed: it is ${el.readOnly ? "read-only" : "disabled"}.`, diz: quem };
    if (el.localName === "select") {
      const n = (x) => curto(x, 500).toLowerCase(), op = [...el.options].find((x) => n(x.text) === n(t)) || [...el.options].find((x) => x.value === t);
      if (!op) return { erro: `There is no option "${curto(t, 80)}". The options are:`, diz: [...el.options].slice(0, 60).map((x) => curto(x.text, 60)).join(" | ") };
      el.focus({ preventScroll: true });
      if (el.multiple) op.selected = true; else el.selectedIndex = op.index;
      for (const x of ["input", "change"]) el.dispatchEvent(new Event(x, { bubbles: true, composed: true }));
      return { feito: quem, valor: curto(op.text, 100), ...p };
    }
    if (el.type === "file") return { erro: "Only the person can choose files. Ask them to do it." };
    if (el.localName === "input" && VALOR.test(el.type)) {
      el.focus({ preventScroll: true }); mudaValor(el, t);
      if (el.value !== t) return { erro: `This ${el.type} field did not take "${curto(t, 80)}". Write it the way HTML does, like 2026-01-31, 14:30 or #ff8800.` };
      return { feito: quem, valor: el.value, ...p };
    }
    if (!ehCampo(el) && !el.isContentEditable) return { erro: "That is not a field to type in.", diz: quem };
    el.focus({ preventScroll: true });
    if (ativo() !== el && !dentro(el, ativo())) return { erro: "That field did not take the cursor.", diz: quem };
    const s = getSelection();
    let inteiro = false;   // email and number fields don't let the cursor be moved: they get the whole value
    if (ehCampo(el)) { if (a.append) try { el.setSelectionRange(el.value.length, el.value.length); } catch { inteiro = true; } else el.select(); }
    else { s.selectAllChildren(el); if (a.append) s.collapseToEnd(); }
    const ultima = [...t].pop() || "Backspace";
    evento("keydown", el, ultima);
    const antes = ehCampo(el) ? el.value : "";
    if (inteiro) mudaValor(el, antes + t);
    else if (!(t ? document.execCommand("insertText", false, t) : document.execCommand("delete")) && ehCampo(el) && el.value !== (a.append ? antes + t : t)) mudaValor(el, a.append ? antes + t : t);
    evento("keyup", el, ultima);
    const r = { feito: quem, valor: ehCampo(el) ? valorDe(el) : curto(el.innerText, 300), ...p };
    if (a.enter) aperta(el, "Enter", []);
    return r;
  }
  function tecla() {
    let el = ativo();
    if (a.ref) { el = acha(); if (!el) return { erro: SUMIU }; el.focus({ preventScroll: true }); }
    const quem = descreve(el), nada = aperta(el, a.key, a.modifiers || []);
    return { feito: quem, nada, foco: a.key === "Tab" ? descreve(ativo()) : "" };
  }
  function rola() {
    if (a.ref) { const el = acha(); if (!el) return { erro: SUMIU }; el.scrollIntoView({ block: "center", behavior: "instant" }); }
    else {
      // what scrolls in the middle of the page: often a list or a panel, not the page itself
      let el = noPonto(innerWidth / 2, innerHeight / 2);
      while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement || el.getRootNode().host;
      el ||= document.scrollingElement || document.documentElement;
      const passo = Math.round((el === document.scrollingElement ? innerHeight : el.clientHeight) * 0.85);
      el.scrollTo({ top: { up: el.scrollTop - passo, down: el.scrollTop + passo, top: 0, bottom: el.scrollHeight }[a.to], behavior: "instant" });
      return { y: Math.round(el.scrollTop), fim: Math.round(el.scrollHeight - el.clientHeight), ...onde() };
    }
    return { y: Math.round(scrollY), fim: Math.round(document.documentElement.scrollHeight - innerHeight), ...onde() };
  }
  const onde = () => ({ url: location.href, titulo: curto(document.title, 200), vw: innerWidth, vh: innerHeight });

  if (op === "onde") return onde();
  if (op === "tem") return { tem: (document.body?.innerText || "").toLowerCase().includes(a.text.toLowerCase()) };
  if (op === "le") { const el = a.ref ? acha() : document.body; return !el ? { erro: a.ref ? SUMIU : "The page is empty." } : { ...onde(), y: Math.round(scrollY), alto: document.documentElement.scrollHeight, linhas: le(el) }; }
  return { clica, digita, tecla, rola }[op]();
}
