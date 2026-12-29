// Outside Electron (the page opened in a plain browser) there is no bridge:
// this stands in for it with a canned reply, so the interface can be looked
// at and tried without Claude Code. Inside the app `window.vivo` already
// exists and this does nothing.
if (!window.vivo) {
  const ouvintes = [], ouvintesTerm = [];
  const emite = (ev) => ouvintes.forEach((f) => f(ev));
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const resposta = "Sure! I looked at the project and found **three things** to improve:\n\n1. `index.html` loads the fonts without `preconnect`.\n2. The images have no `loading=\"lazy\"`.\n3. Two images are missing an `alt`.\n\n```js\nconst img = document.querySelector('img');\nimg.loading = 'lazy';\n```\n\nWant me to apply the fixes?";

  async function simula(texto) {
    emite({ tipo: "inicio" });
    await espera(600);
    if (/question/i.test(texto)) {
      emite({ tipo: "pergunta", id: "q1", perguntas: [{ header: "Style", question: "Which style do you prefer for the page?", multiSelect: false, options: [{ label: "Minimalist", description: "Little color, lots of space" }, { label: "Colorful", description: "Gradients and illustrations" }] }] });
      return;
    } else if (/\bcat|ocean|background|library/i.test(texto)) {
      emite({ tipo: "ferramenta", id: "b1", nome: "mcp__claudinho__buscar_fundo", entrada: { busca: "ocean night" } });
      await espera(300);
      emite({ tipo: "ferramenta_fim", id: "b1", erro: false, saida: "moonlit-sea — Moonlit Sea (landscapes): A full moon over a calm night sea." });
      emite({ tipo: "texto_inicio" });
      for (const p of "I found one in the library that fits: a night sea under a full moon.".split(/(?<= )/)) { emite({ tipo: "texto", delta: p }); await espera(25); }
      emite({ tipo: "ferramenta", id: "b2", nome: "mcp__claudinho__sugerir_fundo", entrada: { peca: "moonlit-sea" } });
      emite({ tipo: "cartao_arte", chave: "magia:moonlit-sea" });
      emite({ tipo: "ferramenta_fim", id: "b2", erro: false, saida: "Card shown." });
    } else if (/theme|lagoon|honu|fireplace|sakura/i.test(texto)) {
      emite({ tipo: "texto_inicio" });
      for (const p of "Here is a theme for this chat. It changes the background and turns the panels into frosted glass.".split(/(?<= )/)) { emite({ tipo: "texto", delta: p }); await espera(25); }
      emite({ tipo: "ferramenta", id: "t1", nome: "mcp__claudinho__sugerir_tema", entrada: { tema: "lagoon" } });
      emite({ tipo: "cartao_tema", tema: "lagoon" });
      emite({ tipo: "ferramenta_fim", id: "t1", erro: false, saida: "Honu Lagoon theme card shown." });
    } else {
      emite({ tipo: "raciocinio_inicio" });
      for (const p of "The user wants improvements to the project. First I will list the HTML files, then read the index and see what can be better in performance and accessibility.".split(/(?<= )/)) { emite({ tipo: "raciocinio", delta: p }); await espera(30); }
      emite({ tipo: "ferramenta", id: "td", nome: "TodoWrite", entrada: { todos: [{ content: "Read index.html", status: "completed" }, { content: "Find problems", activeForm: "Finding problems", status: "in_progress" }, { content: "Suggest fixes", status: "pending" }] } });
      emite({ tipo: "ferramenta", id: "t2", nome: "Glob", entrada: { pattern: "**/*.html" } });
      await espera(400);
      emite({ tipo: "ferramenta_fim", id: "t2", erro: false, saida: "index.html\nabout.html" });
      emite({ tipo: "ferramenta", id: "t3", nome: "Read", entrada: { file_path: "/Users/you/projects/example/index.html" } });
      await espera(400);
      emite({ tipo: "ferramenta_fim", id: "t3", erro: false, saida: "<!doctype html>…" });
      emite({ tipo: "texto_inicio" });
      for (const p of resposta.split(/(?<= )/)) { emite({ tipo: "texto", delta: p }); await espera(18); }
      emite({ tipo: "ferramenta", id: "e1", nome: "Edit", entrada: { file_path: "/Users/you/projects/example/index.html", old_string: '<img src="a.png">\n<p>Hi</p>', new_string: '<img src="a.png" alt="Logo" loading="lazy">\n<p>Hi</p>' } });
      emite({ tipo: "ferramenta_fim", id: "e1", erro: false, saida: "ok" });
      emite({ tipo: "marca", uuid: "u1" });
      emite({ tipo: "uso", contexto: 41200, janela: 200000, saida: 860 });
      emite({ tipo: "permissao", id: "p1", ferramenta: "Edit", entrada: { file_path: "/Users/you/projects/example/index.html", old_string: "<img src=\"a.png\">", new_string: "<img src=\"a.png\" alt=\"Logo\" loading=\"lazy\">" }, motivo: null, temSempre: true });
    }
    emite({ tipo: "fim", ok: true, duracao: 4200, detalhe: "success" });
    emite({ tipo: "parado" });
  }

  window.vivo = {
    estado: async () => ({ cwd: "/Users/you/projects/example", model: "", modo: "default", sessionId: null }),
    enviar: async (t, anexos) => { if (anexos?.length) console.log("[simulator] attachments", anexos.map((a) => a.nome)); simula(t); return true; },
    parar: async () => {},
    permissao: async () => {},
    nova: async () => true,
    sessoes: async (o) => [
      ...(o?.todas ? [{ id: "x", titulo: "Refactor the payments API", quando: Date.now() - 7200e3, cwd: "/Users/you/projects/shop", projeto: "shop" }] : []),
      { id: "a", titulo: "Bakery landing page", quando: Date.now() - 3600e3 },
      { id: "b", titulo: "Fix the cart bug", quando: Date.now() - 86400e3 },
      { id: "c", titulo: "Animated chat themes", quando: Date.now() - 2 * 86400e3 },
    ],
    abrirSessao: async () => [{ papel: "eu", texto: "hi, can you help me with the cart?" }, { papel: "claude", texto: "Sure! What is the problem?" }],
    pasta: async () => null,
    renomear: async () => true,
    apagar: async () => true,
    config: async () => ({}),
    link: async () => {},
    comandos: async () => { await espera(500); return [
      { nome: "compact", descricao: "Summarizes the conversation to free up context", dica: "[instructions]" },
      { nome: "review", descricao: "Reviews a pull request", dica: "" },
      { nome: "init", descricao: "Creates a CLAUDE.md with the project documentation", dica: "" },
      { nome: "security-review", descricao: "Security review of the pending changes", dica: "" },
    ]; },
    anexar: async () => ["/Users/you/projects/example/notes.md"],
    caminhoDe: () => "",
    motionImportar: async () => null,
    motionLista: async () => [],
    motionLer: async () => null,
    motionApagar: async () => true,
    ramificar: async (id, uuid, titulo) => ({ id: "r" + Date.now(), titulo }),
    exportar: async () => "/Users/you/Documents/conversation.md",
    buscar: async (t) => (/cart/i.test(t) ? [] : [{ id: "c", trecho: `…the ${t} theme looks great in the chat…` }]),
    focar: async () => {},
    btw: async (p) => { await espera(900); return { texto: `About “${p}”: the cart keeps its items in localStorage, so a reload does not empty it.` }; },
    btwParar: async () => {},
    mudancas: async () => ({ raiz: "/Users/you/projects/example", ramo: "cart", total: 2, arquivos: [{ caminho: "src/cart.js", antigo: null, mais: 12, menos: 3, estado: "" }, { caminho: "src/cart.test.js", antigo: null, mais: 40, menos: 0, estado: "new" }] }),
    diff: async () => ({ linhas: [{ s: "@", t: "function load()" }, { s: " ", t: "const key = 'cart';", de: 4, para: 4 }, { s: "-", t: "return [];", de: 5, para: null }, { s: "+", t: "return JSON.parse(localStorage[key] || '[]');", de: null, para: 5 }] }),
    pr: async () => ({ numero: 12, titulo: "Keep the cart after a reload", url: "https://github.com/you/example/pull/12", estado: "open", checks: { ok: 3, falhou: 0, espera: 1 } }),
    tarefaParar: async () => true,
    tarefaSaida: async () => null,
    memoriaLer: async () => ({ texto: "# Example\n\nRun npm test before you finish.\n", quando: 1 }),
    memoriaSalvar: async () => ({ quando: 2 }),
    pastaLista: async (rel) => ({ total: 2, itens: rel ? [{ nome: "cart.js", pasta: false }, { nome: "cart.test.js", pasta: false }] : [{ nome: "src", pasta: true }, { nome: "package.json", pasta: false }] }),
    arquivoBusca: async (t) => ["src/cart.js", "src/cart.test.js", "package.json"].filter((c) => c.includes(t.toLowerCase())),
    arquivoLer: async (rel) => ({ raiz: "/Users/you/projects/example", caminho: rel.startsWith("/") ? rel : "/Users/you/projects/example/" + rel, texto: "const key = 'cart';\n", quando: 1 }),
    arquivoVer: async () => ({ erro: "this works only in the app." }),
    arquivoSalvar: async () => ({ quando: 2 }),
    termAbre: async (id) => { setTimeout(() => ouvintesTerm.forEach((f) => f({ id, dados: "example % " })), 200); return { shell: "zsh" }; },
    termEscreve: async (id, dados) => ouvintesTerm.forEach((f) => f({ id, dados: dados === "\r" ? "\r\nexample % " : dados })),
    termMede: async () => {}, termLido: async () => {}, termFecha: async () => {}, termOcupado: async () => null,
    aoTerminal: (f) => ouvintesTerm.push(f),
    webFoto: async () => null, aoWeb: () => {}, aoFecharFrente: () => {},
    abrirNoClaude: async () => ({ ok: true }),
    janelaNova: async () => {},
    painel: async () => ({ ambiente: { computador: "My Mac", pasta: "/Users/you/projects/example", ramo: "main", modelo: "claude-opus-5-5" }, contexto: { total: 98000, max: 1000000, pct: 9.8, categorias: [{ nome: "Messages", tokens: 52000, tipo: "used" }, { nome: "System tools", tokens: 25500, tipo: "used" }, { nome: "MCP tools", tokens: 9000, tipo: "used" }, { nome: "System prompt", tokens: 9800, tipo: "used" }, { nome: "Skills", tokens: 1700, tipo: "used" }, { nome: "Free space", tokens: 869000, tipo: "free" }, { nome: "MCP tools (deferred)", tokens: 330000, tipo: "deferred" }] }, conectores: [{ nome: "claudinho", estado: "connected" }, { nome: "outframe-assets", estado: "connected" }, { nome: "vercel", estado: "needs-auth" }] }),
    abrirArquivo: async () => true,
    uso: async () => ({ plano: "max", disponivel: true, janelas: [{ id: "five_hour", uso: +(localStorage.getItem("simUso") || 64), renova: new Date(Date.now() + 5400e3).toISOString() }, { id: "seven_day", uso: 17, renova: new Date(Date.now() + 5 * 864e5).toISOString() }], sessao: null }),
    visual: async () => JSON.parse(localStorage.getItem("simVisual") || "{}"),
    visualSalvar: async (v) => { localStorage.setItem("simVisual", JSON.stringify(v)); return v; },
    pessoalLista: async () => [],
    pessoalImportar: async () => ({ itens: [] }),
    pessoalApagar: async () => true,
    conta: async () => ({ entrar: "login", temChave: false, claude: "/Users/you/.local/bin/claude" }),
    contaSalvar: async (d) => ({ ...(d.entrar ? { entrar: d.entrar } : {}), ...("chave" in d ? { temChave: !!d.chave } : {}) }),
    novidades: async () => [],
    modelos: async () => ({ semWorkflows: false, modelos: [["", "Default", "Opus · For complex work"], ["opus", "Opus", "For complex work"], ["haiku", "Haiku", "Fastest for quick answers"], ["old", "An older model", "For complex work", true]].map(([valor, nome, descricao, antigo]) => ({ valor, resolve: valor, nome, descricao, antigo: !!antigo, esforcos: ["low", "medium", "high", "xhigh", "max"] })) }),
    responder: async () => { emite({ tipo: "fim", ok: true }); emite({ tipo: "parado" }); },
    desfazer: async (u, simular) => ({ canRewind: true, filesChanged: ["/Users/you/projects/example/index.html"], insertions: 3, deletions: 1 }),
    aoEvento: (f) => ouvintes.push(f),
  };
}
