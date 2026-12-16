import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leitorDasContas } from "../../mod/jsmd-herdr/lib/contas-do-mod.js";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { SECOES, todasAsSecoes } from "../../mod/jsmd-herdr/vistas/config.js";
import { SECOES_DO_NUCLEO } from "../../mod/jsmd-herdr/lib/plugins.js";
import { resumoDasRegras } from "../../mod/jsmd-herdr/vistas/pecas-config.js";
import { botaoDeTexto } from "../../mod/jsmd-herdr/vistas/ui.js";
import { SECAO } from "../../mod/jsmd-herdr/lib/teclas.js";
import { Elemento, achar, clicar, div, estilo, texto, todos } from "../calco/gpui-kit.js";
import { contagem, definirChecando, definirJanela, definirLayout, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { TODOS } from "../plugins.ts";
import { espaco } from "./cena.ts";

const KEYS = "/casa/.config/herdr-app/keys.json";
const PASTAS = "jsmd-herdr.pastas";
const pasta = (id: string, nome: string, extra = {}) => ({ id, nome, cor: "ansi4", dobrada: false, regras: [], ...extra });
const ORIGINAL = {
  global: { "alt-left": "pane.go:left", "ctrl-shift-n": "space.new" },
  terminal: { "ctrl-shift-c": "terminal.copy", "ctrl-left": "send:\u001bb" },
  [SECAO]: { "ctrl-,": "jsmd-herdr.topo.config", "ctrl-alt-g": "jsmd-herdr.topo.geral" },
};
const abrir = (secao?: string) => montar(JsmdHerdr, { props: { view: "config", overlay: "o1", ...(secao ? { secao } : {}) } });
const vista = (m: any) => m.vista.vista;
const teclasLidas = () => fx.chamadas.readTextFile.filter((c: any) => c.caminho === KEYS).length;
const gravado = () => JSON.parse(fx.arquivos[KEYS]);

beforeEach(() => {
  zerar();
  fx.espacos = [];
  fx.arquivos = { [KEYS]: JSON.stringify(ORIGINAL, null, 2) };
  fx.conferirEsperado = true;
  fx.comandosDoApp = [{ name: "space.new", args: [], about: "Make a space." }, { name: "pane.go", args: [], about: "Move focus." }];
  fx.temas = [
    { name: "graphite", light: false, colors: { background: "#111111", foreground: "#eeeeee", accent: "#7aa2f7" } },
    { name: "paper", light: true, colors: { background: "#ffffff", foreground: "#222222", accent: "#3366cc" } },
  ];
  fx.layouts = ["main", "jsmd-herdr-mod", "terminals"];
});

const seccao = (m: any) => vista(m).secao;

describe("config: abertura", () => {
  it("sem props desenha a primeira seção e não lê nem grava nada parada", async () => {
    const m = montar(JsmdHerdr, { props: { view: "config" } });
    expect(texto(m.render())).toContain("Aparência");
    expect(seccao(m)).toBe("aparencia");
    await m.avancar(10 * 60_000);
    expect(contagem("readTextFile") + contagem("writeTextFile") + contagem("setShared") + contagem("exec")).toBe(0);
  });

  // as do núcleo e as dos plugins ligados nos testes (a "Gestor e equipe" é do plugin fluxo)
  it.each(todasAsSecoes().map((s: any) => s.id))("props().secao = %s abre nela", (id) => {
    const m = abrir(id);
    expect(seccao(m)).toBe(id);
    expect(texto(m.render())).toContain(`jsmd-herdr: ${todasAsSecoes().find((s: any) => s.id === id)!.nome}`);
  });

  it("a seção Gestor e equipe é do plugin fluxo, na posição de antes (entre Agentes e Agentes próprios)", () => {
    expect(SECOES.map((s) => s.id)).not.toContain("gestor");
    const ids = todasAsSecoes().map((s: any) => s.id);
    expect(ids.slice(ids.indexOf("contas"), ids.indexOf("contas") + 3)).toEqual(["contas", "gestor", "proprios"]);
    expect(todasAsSecoes().find((s: any) => s.id === "gestor")).toMatchObject({ plugin: "fluxo", nome: "Gestor e equipe" });
  });

  it("seção que não existe cai na primeira", () => {
    expect(seccao(abrir("nao-existe"))).toBe("aparencia");
  });

  it("a navegação tem ícone e nome de cada seção, e clicar troca o corpo", () => {
    const m = abrir();
    let a = m.render();
    for (const s of SECOES) {
      const item = achar(a, `secao-${s.id}`);
      expect(texto(item)).toContain(s.nome);
      expect(item.filhos.some((f: any) => f instanceof Elemento && f.tipo === "svg")).toBe(true);
    }
    clicar(a, "secao-pastas", m.cx);
    a = m.render();
    expect(seccao(m)).toBe("pastas");
    expect(texto(a)).toContain("Nova pasta");
  });

  it("Esc fecha o overlay; o botão close também, com a dica do Esc", () => {
    const m = abrir();
    const a = m.render();
    a.tratadores.on_key_down({ key: "escape", modifiers: {} }, m.cx);
    expect(fx.fechados).toEqual(["o1"]);
    expect(achar(a, "close").estilos).toContainEqual(["tooltip", "Fechar (Esc)"]);
    clicar(a, "close", m.cx);
    expect(fx.fechados).toEqual(["o1", "o1"]);
  });

  it("sem janela nem checagem não quebra (herdr-app check)", () => {
    definirChecando(true);
    const m = abrir("teclas");
    expect(texto(m.render())).toContain("indisponíveis");
    expect(contagem("readTextFile")).toBe(0);
  });
});

describe("config: Aparência", () => {
  it("lista os temas com amostra, marca o atual e aplica com app.theme", () => {
    fx.ajustes = { theme: "paper" };
    const m = abrir();
    const a = m.render();
    expect(texto(achar(a, "tema-paper"))).toContain("em uso");
    expect(texto(achar(a, "tema-graphite"))).not.toContain("em uso");
    expect(achar(a, "tema-graphite").filhos[0].filhos).toHaveLength(3); // as amostras de cor
    clicar(a, "tema-graphite", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "app.theme", args: { name: "graphite" } }]);
  });

  it("tema por aparência no layout marca os dois nomes", () => {
    fx.ajustes = { theme: { light: "paper", dark: "graphite" } };
    const a = abrir().render();
    expect(texto(achar(a, "tema-paper"))).toContain("em uso");
    expect(texto(achar(a, "tema-graphite"))).toContain("em uso");
  });

  it("lista os layouts, marca o atual e troca com layout.switch; avisa onde o jsmd-herdr aparece", () => {
    fx.compartilhado.layout = "jsmd-herdr-mod";
    const m = abrir();
    const a = m.render();
    expect(texto(achar(a, "layout-jsmd-herdr-mod"))).toContain("em uso");
    expect(texto(achar(a, "layout-main"))).not.toContain("em uso");
    expect(texto(a)).toContain("só aparece no layout jsmd-herdr-mod");
    clicar(a, "layout-terminals", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.switch", args: { name: "terminals" } }]);
  });

  it("sem temas nem layouts diz isso, sem quebrar", () => {
    fx.temas = [];
    fx.layouts = undefined;
    const t = texto(abrir().render());
    expect(t).toContain("não informou temas");
    expect(t).toContain("não informou layouts");
  });
});

describe("config: Pastas", () => {
  beforeEach(() => {
    fx.espacos = [espaco("s1", "um", { folder: "/casa/a/1" }), espaco("s2", "dois", { folder: "/b" })];
    fx.compartilhado[PASTAS] = { v: 1, atribuicoes: {}, migrados: [], pastas: [
      pasta("p-aaaa", "Alfa", { cor: "ansi2", regras: [{ tipo: "caminho", caminho: "/casa/a", maquina: null }] }),
      pasta("p-bbbb", "Beta", { cor: "ansi5" }),
    ] };
  });

  it("lista nome, regras e número de espaços; Nova pasta e Editar abrem o diálogo da pasta", () => {
    const m = abrir("pastas");
    const a = m.render();
    const alfa = texto(achar(a, "pasta-p-aaaa"));
    expect(alfa).toContain("Alfa");
    expect(alfa).toContain("~/a");
    expect(alfa).toContain("1 espaço");
    expect(texto(achar(a, "pasta-p-bbbb"))).toContain("Sem regras");
    expect(texto(achar(a, "pasta-p-bbbb"))).toContain("0 espaços");
    clicar(a, "nova-pasta", m.cx);
    clicar(a, "editar-p-bbbb", m.cx);
    expect(fx.overlays.map((o: any) => o.props)).toEqual([{ view: "pasta", pasta: null }, { view: "pasta", pasta: "p-bbbb" }]);
  });

  it("subir e descer mudam a ordem gravada; as pontas ficam sem ação", () => {
    const m = abrir("pastas");
    let a = m.render();
    expect(() => clicar(a, "subir-p-aaaa", m.cx)).toThrow(/on_click/);
    expect(() => clicar(a, "descer-p-bbbb", m.cx)).toThrow(/on_click/);
    clicar(a, "descer-p-aaaa", m.cx);
    expect(fx.compartilhado[PASTAS].pastas.map((p: any) => p.id)).toEqual(["p-bbbb", "p-aaaa"]);
    a = m.render();
    clicar(a, "subir-p-aaaa", m.cx);
    expect(fx.compartilhado[PASTAS].pastas.map((p: any) => p.id)).toEqual(["p-aaaa", "p-bbbb"]);
  });

  it("sem pastas explica", () => {
    fx.compartilhado[PASTAS] = undefined;
    expect(texto(abrir("pastas").render())).toContain("Nenhuma pasta");
  });

  it("resumo das regras: caminho, repositório e máquina", () => {
    const p = pasta("p", "P", { regras: [{ tipo: "caminho", caminho: "/x", maquina: null }, { tipo: "repo", repo: "r1" }, { tipo: "maquina", maquina: "srv" }] });
    expect(resumoDasRegras(p, { repos: { r1: { nome: "api" } } }, "/casa")).toBe("/x · repo api · máquina srv");
  });
});

describe("config: Painel", () => {
  // O herdr lembra sozinho, por layout, o que está escondido e o filho de cada stack: a seção age no layout na hora
  // e marca o que o layout diz agora (não grava nada nosso).
  const layoutCom = (janela: string, escondido = false) => definirLayout({ id: "root", children: [
    { id: "painel", hidden: escondido, children: [{ id: "janelas", type: "stack", active: janela, children: ["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"].map((id) => ({ id })) }] },
  ] });

  it("marca a janela e a visibilidade do layout; escolher muda o layout na hora", () => {
    layoutCom("git");
    const m = abrir("painel");
    let a = m.render();
    expect(texto(achar(a, "janela-git"))).toContain("à mostra");
    expect(texto(achar(a, "painel-visivel"))).toContain("agora");
    expect(estilo(achar(a, "janela-git"), "tooltip")).toBe("Mostrar Git no painel (ctrl-alt-1)");
    expect(estilo(achar(a, "janela-portas"), "tooltip")).toBe("Mostrar Portas no painel (ctrl-alt-6)");
    clicar(a, "janela-arquivos", m.cx);
    expect(fx.chamadas.run.slice(-2)).toEqual([
      { nome: "layout.show", args: { id: "painel" } },
      { nome: "layout.select", args: { stack: "janelas", child: "arquivos" } },
    ]);
    clicar(a, "painel-escondido", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.hide", args: { id: "painel" } });
    layoutCom("arquivos", true);
    a = m.render();
    expect(texto(achar(a, "janela-arquivos"))).toContain("à mostra");
    expect(texto(achar(a, "painel-escondido"))).toContain("agora");
    expect(contagem("setShared")).toBe(0);
  });
});

describe("config: Painel, janelas que aparecem", () => {
  const CH = "jsmd-herdr.ordemJanelas";
  const layoutCom = (janela: string) => definirLayout({ id: "root", children: [
    { id: "painel", children: [{ id: "janelas", type: "stack", active: janela, children: ["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"].map((id) => ({ id })) }] },
  ] });

  it("cada janela tem um liga/desliga; Arquivos e Git ficam travados, com dica dizendo por quê", () => {
    layoutCom("git");
    const m = abrir("painel");
    const a = m.render();
    for (const id of ["arquivos", "git"]) {
      expect(estilo(achar(a, `liga-${id}`), "tooltip")).toMatch(/sempre aparece/);
      clicar(a, `liga-${id}`, m.cx);
    }
    expect(fx.chamadas.setShared).toEqual([]);
    expect(texto(achar(a, "liga-portas"))).toContain("ligada");
    expect(estilo(achar(a, "liga-portas"), "tooltip")).toBe("Desligar a janela Portas: some da faixa e da lista do painel");
  });

  it("desligar grava, preserva a ordem, some da lista de escolha e ligar volta", () => {
    fx.compartilhado[CH] = { v: 1, ordem: ["git", "arquivos"] };
    layoutCom("git");
    const m = abrir("painel");
    clicar(m.render(), "liga-portas", m.cx);
    expect(fx.compartilhado[CH]).toEqual({ v: 1, ordem: ["git", "arquivos"], desligadas: ["portas"] });
    let a = m.render();
    expect(texto(achar(a, "liga-portas"))).toContain("desligada");
    expect(estilo(achar(a, "liga-portas"), "tooltip")).toBe("Ligar a janela Portas: volta à faixa e à lista do painel");
    expect(() => achar(a, "janela-portas")).toThrow();
    clicar(a, "liga-portas", m.cx);
    expect(fx.compartilhado[CH]).toEqual({ v: 1, ordem: ["git", "arquivos"] });
    expect(achar(m.render(), "janela-portas")).toBeDefined();
  });

  it("desligar a janela à mostra passa o painel para Arquivos; desligar outra não mexe no painel", () => {
    layoutCom("portas");
    const m = abrir("painel");
    clicar(m.render(), "liga-contas", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    clicar(m.render(), "liga-portas", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.select", args: { stack: "janelas", child: "arquivos" } }]);
  });
});

describe("config: Herdr", () => {
  it("explica o restore_screen sem gravar nada na configuração do herdr-core", () => {
    const a = abrir("herdr").render();
    expect(texto(achar(a, "nota-restore-screen"))).toContain("restore_screen = true no ~/.config/herdr-core/config.toml");
    expect(contagem("writeTextFile")).toBe(0);
  });

  it("cada botão fecha o diálogo e chama o comando do herdr", () => {
    const m = abrir("herdr");
    const a = m.render();
    clicar(a, "herdr-settings", m.cx);
    clicar(a, "herdr-layout", m.cx);
    clicar(a, "herdr-help", m.cx);
    expect(fx.chamadas.run).toEqual([
      { nome: "app.settings", args: undefined },
      { nome: "app.settings", args: { section: "look" } },
      { nome: "app.help", args: undefined },
    ]);
    expect(fx.fechados).toEqual(["o1", "o1", "o1"]);
    expect(texto(a)).toContain("Tema, fontes, máquinas");
  });
});

describe("config: Teclas", () => {
  const entrada = (m: any) => vista(m).teclas;

  it("só lê o keys.json ao entrar na seção, uma vez, e mostra a seção do jsmd-herdr primeiro com a frase de cada comando", async () => {
    const m = abrir();
    await m.assentar();
    expect(teclasLidas()).toBe(0);
    clicar(m.render(), "secao-teclas", m.cx);
    await m.assentar();
    expect(teclasLidas()).toBe(1);
    clicar(m.render(), "secao-aparencia", m.cx);
    clicar(m.render(), "secao-teclas", m.cx);
    await m.assentar();
    expect(teclasLidas()).toBe(1);
    const t = texto(m.render());
    expect(t.indexOf("jsmd-herdr (só no layout")).toBeLessThan(t.indexOf("Geral"));
    expect(t).toContain("Abre as configurações do jsmd-herdr.");
    expect(t).toContain("Mostra ou esconde a visão geral de todos os espaços.");
    expect(t).toContain("Ctrl+, "); // a tecla legível
    expect(t).toContain("Ctrl+← send:\\u001bb"); // o ESC do send: à vista
  });

  it("abrindo direto em Teclas lê uma vez", async () => {
    const m = abrir("teclas");
    expect(texto(m.render())).toContain("lendo o keys.json");
    await m.assentar();
    expect(teclasLidas()).toBe(1);
    expect(texto(m.render())).toContain("Ctrl+Shift+N");
  });

  it("busca filtra as linhas", async () => {
    const m = abrir("teclas");
    await m.assentar();
    entrada(m).busca.digitar("terminal.copy", m.cx);
    const t = texto(m.render());
    expect(t).toContain("Ctrl+Shift+C");
    expect(t).not.toContain("Ctrl+Shift+N");
    entrada(m).busca.digitar("zzz", m.cx);
    expect(texto(m.render())).toContain("Nada casa com a busca");
  });

  it("acrescenta pelo + Nova, com sugestão de comando, e grava; Desfazer volta o texto", async () => {
    const m = abrir("teclas");
    await m.assentar();
    const antes = fx.arquivos[KEYS];
    clicar(m.render(), "novo-global", m.cx);
    entrada(m).inTecla.digitar("ctrl-alt-j", m.cx);
    entrada(m).inAcao.digitar("space", m.cx);
    clicar(m.render(), "sug-space.new", m.cx);
    expect(entrada(m).inAcao.value()).toBe("space.new");
    clicar(m.render(), "salvar", m.cx);
    await m.assentar();
    expect(gravado().global["ctrl-alt-j"]).toBe("space.new");
    expect(gravado().terminal["ctrl-left"]).toBe("send:\u001bb");
    expect(fx.chamadas.writeTextFile.at(-1).esperado).toBe(antes);
    expect(texto(m.render())).toContain("Ctrl+Alt+J → space.new (Geral)");
    clicar(m.render(), "desfazer", m.cx);
    await m.assentar();
    expect(fx.arquivos[KEYS]).toBe(antes);
  });

  it("edita pelo clique na linha gravando a combinação pressionada; remove pelo ✕", async () => {
    const m = abrir("teclas");
    await m.assentar();
    clicar(m.render(), "atalho-global-alt-left", m.cx);
    expect(entrada(m).inTecla.value()).toBe("alt-left");
    clicar(m.render(), "gravar-tecla", m.cx);
    const raiz = m.render();
    raiz.tratadores.on_key_down({ key: "shift", keystroke: "shift", modifiers: { shift: true } }, m.cx); // só modificador
    expect(entrada(m).gravando).toBe(true);
    raiz.tratadores.on_key_down({ key: "left", keystroke: "ctrl-alt-left", modifiers: { control: true, alt: true } }, m.cx);
    expect(entrada(m).inTecla.value()).toBe("ctrl-alt-left");
    entrada(m).inAcao.digitar("pane.go:left", m.cx);
    clicar(m.render(), "salvar", m.cx);
    await m.assentar();
    expect(Object.keys(gravado().global)).toEqual(["ctrl-alt-left", "ctrl-shift-n"]);
    clicar(m.render(), "tirar-terminal-ctrl-left", m.cx);
    await m.assentar();
    expect(gravado().terminal).toEqual({ "ctrl-shift-c": "terminal.copy" });
  });

  it("gravando, Esc cancela a gravação e não fecha o diálogo", async () => {
    const m = abrir("teclas");
    await m.assentar();
    clicar(m.render(), "novo-global", m.cx);
    clicar(m.render(), "gravar-tecla", m.cx);
    m.render().tratadores.on_key_down({ key: "escape", modifiers: {} }, m.cx);
    expect(entrada(m).gravando).toBe(false);
    expect(fx.fechados).toEqual([]);
    m.render().tratadores.on_key_down({ key: "escape", modifiers: {} }, m.cx);
    expect(fx.fechados).toEqual(["o1"]);
  });

  it("avisa tecla repetida e Ctrl + letra do terminal antes de gravar", async () => {
    const m = abrir("teclas");
    await m.assentar();
    clicar(m.render(), "novo-global", m.cx);
    entrada(m).inTecla.digitar("ctrl-shift-n", m.cx);
    entrada(m).inAcao.digitar("tab.new", m.cx);
    expect(texto(m.render())).toContain("substitui Ctrl+Shift+N → space.new");
    entrada(m).inTecla.digitar("ctrl-r", m.cx);
    expect(texto(m.render())).toContain("Ctrl+R deixa de chegar aos programas do terminal");
  });

  it("sem tecla ou com ação inválida o Salvar fica desligado; arquivo mudado por fora é relido, não sobrescrito", async () => {
    const m = abrir("teclas");
    await m.assentar();
    clicar(m.render(), "novo-global", m.cx);
    expect(texto(m.render())).toContain("Escolha a tecla.");
    expect(() => clicar(m.render(), "salvar", m.cx)).toThrow(/on_click/);
    entrada(m).inTecla.digitar("f5", m.cx);
    entrada(m).inAcao.digitar("{ruim", m.cx);
    expect(texto(m.render())).toContain("Ação inválida");
    entrada(m).inAcao.digitar("space.new", m.cx);
    fx.arquivos[KEYS] = JSON.stringify({ global: { f1: "app.help" } }); // alguém editou à mão
    clicar(m.render(), "salvar", m.cx);
    await m.assentar();
    expect(gravado()).toEqual({ global: { f1: "app.help" } });
    const t = texto(m.render());
    expect(t).toContain("O keys.json mudou por fora: recarreguei.");
    expect(t).toContain("F1 app.help");
  });

  it("keys.json inválido mostra o erro e não edita; sem arquivo, cria", async () => {
    fx.arquivos[KEYS] = "{ quebrado";
    const ruim = abrir("teclas");
    await ruim.assentar();
    expect(texto(ruim.render())).toContain("Não dá para editar");
    expect(() => achar(ruim.render(), "novo-global")).toThrow();

    delete fx.arquivos[KEYS];
    const m = abrir("teclas");
    await m.assentar();
    clicar(m.render(), "novo-global", m.cx);
    entrada(m).inTecla.digitar("f5", m.cx);
    entrada(m).inAcao.digitar("space.new", m.cx);
    clicar(m.render(), "salvar", m.cx);
    await m.assentar();
    expect(gravado()).toEqual({ global: { f5: "space.new" } });
  });

  it("fechar o diálogo solta os campos de texto", async () => {
    const m = abrir("teclas");
    await m.assentar();
    const soltos: string[] = [];
    for (const k of ["busca", "inTecla", "inAcao"]) entrada(m)[k].release = () => (soltos.push(k), true);
    await m.fechar();
    expect(soltos).toEqual(["busca", "inTecla", "inAcao"]);
  });
});

describe("config: todo clicável tem dica", () => {
  const sem = (alvo: any, achados: string[] = []) => {
    if (!(alvo instanceof Elemento)) return achados;
    const el: any = alvo;
    const dica = el.estilos.some(([n, v]: any[]) => n === "tooltip" && typeof v === "string" && v.length > 0);
    if ((el.tratadores.on_click || el.tratadores.on_mouse_down_left) && !dica) achados.push(el.elId ?? "(sem id)");
    for (const f of el.filhos) sem(f, achados);
    return achados;
  };

  it.each(todasAsSecoes().map((s: any) => s.id))("seção %s", async (id) => {
    fx.espacos = [espaco("s1", "um")];
    fx.compartilhado[PASTAS] = { v: 1, atribuicoes: {}, migrados: [], pastas: [pasta("p-aaaa", "Alfa"), pasta("p-bbbb", "Beta")] };
    const m = abrir(id);
    await m.assentar();
    if (id === "teclas") {
      clicar(m.render(), "novo-global", m.cx);
      vista(m).teclas.inAcao.digitar("space", m.cx);
      vista(m).teclas.inTecla.digitar("f5", m.cx);
      clicar(m.render(), "salvar", m.cx);
      await m.assentar();
      clicar(m.render(), "novo-global", m.cx);
    }
    if (id === "pastas") {
      expect(achar(m.render(), "descer-p-bbbb").tratadores.on_click).toBeUndefined(); // a ponta: sem ação, e a dica fica
      expect(estilo(achar(m.render(), "descer-p-bbbb"), "tooltip")).toBe("Descer a pasta Beta");
    }
    expect(sem(m.render())).toEqual([]);
  });
});

describe("config: Contas", () => {
  const CFG = "jsmd-herdr.contas.config";
  const cfg = () => fx.compartilhado[CFG];
  const ids = (a: any) => achar(a, "provedores").filhos.map((f: any) => f.elId);
  const semDica = (a: any) => todosDa(a).filter((e: any) => e.tratadores?.on_click && !e.estilos.some(([n]: any) => n === "tooltip")).map((e: any) => e.elId);
  const todosDa = (el: any): any[] => (el instanceof Elemento ? [el, ...el.filhos.flatMap(todosDa)] : []);

  beforeEach(() => leitorDasContas.zerar());

  it("a engrenagem da vista Contas abre a configuração nesta seção; abrir não lê nem roda nada", async () => {
    const contas = montar(JsmdHerdr, { props: { view: "contas" } });
    definirJanela({ active: false }); // sem leitura da vista Contas
    contas.render();
    await contas.assentar();
    clicar(contas.ultimo(), "contas-config", contas.cx);
    const props = fx.overlays.at(-1).props;
    expect(props).toEqual({ view: "config", secao: "contas" });
    const antes = { exec: contagem("exec"), ler: contagem("readTextFile") };
    const m = abrir(props.secao);
    expect(seccao(m)).toBe("contas");
    expect(texto(m.render())).toContain("jsmd-herdr: Agentes");
    await m.avancar(10 * 60_000);
    expect({ exec: contagem("exec"), ler: contagem("readTextFile") }).toEqual(antes);
  });

  it("avisos de limite: 80, 90 e 95 ligados por padrão; desligar o 90 grava na hora e religar volta ao padrão", () => {
    const m = abrir("contas");
    let a = m.render();
    for (const n of [80, 90, 95]) {
      expect(estilo(achar(a, `aviso-limiar-${n}`), "tooltip")).toBe(`Avisar quando uma janela passar de ${n}%`);
      expect(estilo(achar(a, `aviso-limiar-${n}`), "border_color")).toBe(fx.tema.accent); // marcado
    }
    expect(texto(a)).toContain("Avisos de limite");
    clicar(a, "aviso-limiar-90", m.cx);
    expect(cfg().avisos).toEqual({ desligados: [90] });
    a = m.render();
    expect(estilo(achar(a, "aviso-limiar-90"), "border_color")).toBe(fx.tema.border);
    clicar(a, "aviso-limiar-90", m.cx);
    expect(cfg()).not.toHaveProperty("avisos");
  });

  it("lista na ordem (com a DeepSeek); subir, descer, esconder e mostrar gravam na hora", () => {
    const m = abrir("contas");
    let a = m.render();
    expect(ids(a)).toEqual(["claude", "codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"].map((id) => `prov-${id}`));
    clicar(a, "prov-descer-claude", m.cx);
    expect(cfg().ordem.slice(0, 2)).toEqual(["codex", "claude"]);
    a = m.render();
    expect(ids(a).slice(0, 2)).toEqual(["prov-codex", "prov-claude"]);
    expect(() => clicar(a, "prov-subir-codex", m.cx)).toThrow(); // o primeiro não sobe
    clicar(a, "prov-subir-claude", m.cx);
    expect(cfg().ordem.slice(0, 2)).toEqual(["claude", "codex"]);
    clicar(m.render(), "prov-ver-grok", m.cx);
    expect(cfg().itens.grok).toEqual({ visivel: false });
    a = m.render();
    expect(texto(achar(a, "prov-grok"))).toContain("oculto");
    expect(texto(achar(a, "prov-ver-grok"))).toBe("Mostrar");
    clicar(a, "prov-ver-grok", m.cx);
    expect(cfg().itens.grok).toEqual({ visivel: true });
  });

  it("fonte automática ou manual; sem leitor, só manual; a nota diz que o automático não mostra US$ (D63)", () => {
    const m = abrir("contas");
    let a = m.render();
    expect(texto(a)).toContain("não mostram dinheiro");
    clicar(a, "prov-sel-codex", m.cx);
    clicar(m.render(), "fonte-manual", m.cx);
    expect(cfg().itens.codex).toEqual({ fonte: "manual" });
    a = m.render();
    expect(texto(a)).toContain("Codex: quotas manuais");
    clicar(a, "fonte-auto", m.cx);
    expect(cfg().itens.codex).toEqual({ fonte: "auto" });
    clicar(m.render(), "prov-sel-cursor", m.cx);
    a = m.render();
    expect(() => achar(a, "fonte-auto")).toThrow();
    expect(texto(achar(a, "fonte-sem-leitor"))).toContain("não tem fonte automática");
  });

  it("quotas manuais: acrescentar na unidade digitada, editar, recusar limite e data ruins, remover", () => {
    const m = abrir("contas");
    clicar(m.render(), "prov-sel-cursor", m.cx);
    const e = vista(m).contas;
    e.inNome.digitar("Créditos", m.cx);
    e.inUsado.digitar("3,5", m.cx);
    e.inLimite.digitar("0", m.cx);
    e.inUnidade.digitar("créditos", m.cx);
    clicar(m.render(), "salvar-quota", m.cx);
    expect(texto(achar(m.render(), "erro-contas"))).toContain("limite");
    expect(cfg()).toBeUndefined();
    e.inLimite.digitar("20", m.cx);
    e.inRenova.digitar("31/02/xx", m.cx);
    clicar(m.render(), "salvar-quota", m.cx);
    expect(texto(achar(m.render(), "erro-contas"))).toContain("Data de renovação inválida");
    e.inRenova.digitar("2027-01-15", m.cx);
    clicar(m.render(), "salvar-quota", m.cx);
    expect(cfg().itens.cursor.quotas).toEqual([{ id: "creditos", nome: "Créditos", usado: 3.5, limite: 20, unidade: "créditos", renovaEm: Date.parse("2027-01-15T00:00:00Z") }]);
    let a = m.render();
    expect(texto(achar(a, "quota-creditos"))).toContain("3.5/20 créditos");
    expect(e.inNome.value()).toBe(""); // o formulário volta limpo
    clicar(a, "editar-quota-creditos", m.cx);
    expect([e.inNome.value(), e.inUsado.value(), e.inLimite.value(), e.inUnidade.value(), e.inRenova.value()]).toEqual(["Créditos", "3.5", "20", "créditos", "2027-01-15"]);
    e.inUnidade.digitar("US$", m.cx);
    e.inUsado.digitar("5", m.cx);
    clicar(m.render(), "salvar-quota", m.cx);
    expect(cfg().itens.cursor.quotas).toHaveLength(1);
    expect(cfg().itens.cursor.quotas[0]).toMatchObject({ id: "creditos", usado: 5, unidade: "US$" });
    a = m.render();
    expect(texto(achar(a, "quota-creditos"))).toContain("US$ 5 / 20"); // quota manual: a moeda que a pessoa escolheu
    clicar(a, "remover-quota-creditos", m.cx);
    expect(cfg().itens.cursor).toBeUndefined();
    expect(texto(m.render())).toContain("Nenhuma quota ainda");
  });

  it("provedor personalizado: acrescentar (vira o escolhido), recusar repetido, remover", () => {
    const m = abrir("contas");
    const e = vista(m).contas;
    e.inNovo.digitar("Open Router", m.cx);
    clicar(m.render(), "acrescentar-provedor", m.cx);
    expect(cfg().personalizados).toEqual([{ id: "open-router", nome: "Open Router" }]);
    let a = m.render();
    expect(ids(a).at(-1)).toBe("prov-open-router");
    expect(texto(a)).toContain("Open Router: quotas manuais");
    e.inNovo.digitar("open router", m.cx);
    clicar(m.render(), "acrescentar-provedor", m.cx);
    expect(texto(achar(m.render(), "erro-contas"))).toContain("Já existe");
    e.inNovo.digitar("DeepSeek", m.cx);
    clicar(m.render(), "acrescentar-provedor", m.cx);
    expect(texto(achar(m.render(), "erro-contas"))).toContain("Já existe");
    clicar(m.render(), "prov-remover-open-router", m.cx);
    expect(cfg().personalizados).toEqual([]);
    a = m.render();
    expect(() => achar(a, "prov-open-router")).toThrow();
    expect(() => achar(a, "prov-remover-claude")).toThrow(); // do catálogo não se remove
  });

  it("barras da linha: escolhe entre as que o leitor já tem (até duas), e Padrão volta a 5 h e semana", async () => {
    fx.responder = (comando: string, args: string[]) =>
      comando === "sh" && args[5] === "claude"
        ? { code: 0, stdout: readFileSync(new URL("../fixtures/contas/claude/usage.json", import.meta.url), "utf8"), stderr: "" }
        : { code: 0, stdout: "", stderr: "" };
    const m = abrir("contas");
    expect(texto(m.render())).toContain("Ainda sem barras lidas");
    await leitorDasContas.pedir(["claude"]);
    let a = m.render();
    for (const b of ["5h", "7d", "fable"]) achar(a, `linha-claude-${b}`);
    clicar(a, "linha-claude-fable", m.cx);
    expect(cfg().linha).toEqual({ claude: ["fable"] });
    clicar(m.render(), "linha-claude-5h", m.cx);
    clicar(m.render(), "linha-claude-7d", m.cx);
    expect(cfg().linha).toEqual({ claude: ["5h", "7d"] }); // a mais antiga sai
    a = m.render();
    expect(texto(achar(a, "linha-claude-5h"))).toBe("✓ 5h");
    clicar(a, "linha-padrao-claude", m.cx);
    expect(cfg().linha).toBeUndefined();
  });

  it("DeepSeek: o arquivo da chave (padrão na casa do herdr-app), salvar outro relê a vista Contas, recusar relativo, voltar ao padrão", () => {
    const m = abrir("contas");
    clicar(m.render(), "prov-sel-deepseek", m.cx);
    let a = m.render();
    const t = texto(a);
    expect(t).toContain("DeepSeek: arquivo da chave");
    expect(t).toContain("/casa/.config/herdr-app/data/jsmd-herdr-mod/deepseek.key");
    expect(t).toContain("chmod 600");
    expect(t).toContain("É saldo em dinheiro"); // D63: o saldo não é medidor
    expect(t).not.toContain("não mostram dinheiro");
    expect(() => achar(a, "linha-sem-barras")).toThrow(); // saldo não tem barras da linha
    const e = vista(m).contas;
    e.inChave.digitar("chave.key", m.cx);
    clicar(m.render(), "salvar-arquivo-chave", m.cx);
    expect(texto(achar(m.render(), "erro-contas"))).toMatch(/absoluto/);
    expect(cfg()).toBeUndefined();
    e.inChave.digitar(" ~/chaves/ds.key ", m.cx);
    clicar(m.render(), "salvar-arquivo-chave", m.cx);
    expect(cfg().itens.deepseek).toEqual({ arquivo: "~/chaves/ds.key" });
    expect(fx.chamadas.run.map((r: any) => r.nome)).toContain("jsmd-herdr.contas.atualizar");
    a = m.render();
    expect(texto(a)).toContain("/casa/chaves/ds.key"); // o que vale, com o ~ expandido
    clicar(a, "arquivo-chave-padrao", m.cx);
    expect(cfg().itens.deepseek).toBeUndefined();
    expect(e.inChave.value()).toBe("");
    // voltar a escolher a DeepSeek traz o caminho configurado para o campo
    clicar(m.render(), "prov-sel-claude", m.cx);
    fx.compartilhado[CFG] = { itens: { deepseek: { arquivo: "/x/ds.key" } }, personalizados: [] };
    clicar(m.render(), "prov-sel-deepseek", m.cx);
    expect(e.inChave.value()).toBe("/x/ds.key");
    expect(semDica(m.render())).toEqual([]);
    // abrir a seção já com um arquivo configurado traz o caminho no campo (a DeepSeek pode ser a primeira da lista)
    const n = abrir("contas");
    expect(vista(n).contas.inChave.value()).toBe("/x/ds.key");
  });

  it("todo clicável tem dica, com quota em edição e provedor personalizado", () => {
    fx.compartilhado[CFG] = { itens: { cursor: { quotas: [{ id: "q", nome: "Q", usado: 1, limite: 2, unidade: "R$" }] } }, personalizados: [{ id: "x", nome: "X" }], linha: { claude: ["5h"] } };
    const m = abrir("contas");
    clicar(m.render(), "prov-sel-cursor", m.cx);
    clicar(m.render(), "editar-quota-q", m.cx);
    expect(semDica(m.render())).toEqual([]);
    clicar(m.render(), "prov-sel-claude", m.cx);
    expect(semDica(m.render())).toEqual([]);
  });
});

describe("config: seções de plugin (config.secoes)", () => {
  it("SECOES_DO_NUCLEO do contrato é a lista de ids de SECOES (um plugin nunca toma uma seção do núcleo)", () => {
    expect([...SECOES_DO_NUCLEO]).toEqual(SECOES.map((s) => s.id));
  });

  afterEach(() => { usarPlugins(TODOS); });

  it("seção de plugin aparece na navegação com ícone, nome e dica; criar roda uma vez ao entrar, render recebe estado e irPara, e soltar roda no close()", async () => {
    const estadoCriado = { contador: 42 };
    const criar = vi.fn(() => estadoCriado);
    const soltar = vi.fn();
    const render = vi.fn((t: any, estado: any, _cx: any, ctx: any) =>
      (div() as any).id("corpo-sonda").child(botaoDeTexto(t, {
        id: "sonda-ir-pastas", rotulo: `Valor ${estado?.contador}`, dica: "Ir para Pastas",
        aoClicar: (_e: any, c: any) => ctx.irPara("pastas", c),
      })));
    usarPlugins([...TODOS, {
      id: "sonda",
      config: { secoes: [{ id: "minha-secao", nome: "Minha seção", icone: "sliders", dica: "Dica da sonda", criar, soltar, render }] },
    }]);

    const m = abrir();
    expect(criar).not.toHaveBeenCalled();
    let a = m.render();
    const item = achar(a, "secao-minha-secao");
    expect(texto(item)).toContain("Minha seção");
    expect(item.filhos.some((f: any) => f instanceof Elemento && f.tipo === "svg")).toBe(true);
    expect(estilo(item, "tooltip")).toBe("Dica da sonda (Minha seção)");

    clicar(a, "secao-minha-secao", m.cx);
    expect(criar).toHaveBeenCalledTimes(1);
    a = m.render();
    expect(texto(a)).toContain("jsmd-herdr: Minha seção");
    expect(texto(achar(a, "corpo-sonda"))).toContain("Valor 42");
    // re-render e sair/voltar não chamam criar de novo
    m.render();
    clicar(a, "secao-aparencia", m.cx);
    clicar(m.render(), "secao-minha-secao", m.cx);
    expect(criar).toHaveBeenCalledTimes(1);

    clicar(m.render(), "sonda-ir-pastas", m.cx);
    expect(seccao(m)).toBe("pastas");
    expect(texto(m.render())).toContain("Nova pasta");

    await m.fechar();
    expect(soltar).toHaveBeenCalledTimes(1);
    expect(soltar).toHaveBeenCalledWith(estadoCriado);
  });

  it("props().secao abre direto na seção de plugin; durante checking() não chama criar nem soltar", async () => {
    const criar = vi.fn(() => ({ aberto: true }));
    const soltar = vi.fn();
    const render = vi.fn((_t: any, estado: any) => (div() as any).id("direta-corpo").child(estado ? "com estado" : "sem estado"));
    usarPlugins([...TODOS, {
      id: "sonda",
      config: { secoes: [{ id: "direta", nome: "Direta", icone: "gear", dica: "Abertura direta", criar, soltar, render }] },
    }]);

    const m = abrir("direta");
    expect(seccao(m)).toBe("direta");
    expect(criar).toHaveBeenCalledTimes(1);
    const a = m.render();
    expect(texto(a)).toContain("jsmd-herdr: Direta");
    expect(texto(achar(a, "direta-corpo"))).toBe("com estado");
    await m.fechar();
    expect(soltar).toHaveBeenCalledTimes(1);

    criar.mockClear();
    soltar.mockClear();
    render.mockClear();
    definirChecando(true);
    const checagem = abrir("direta");
    expect(seccao(checagem)).toBe("direta");
    expect(criar).not.toHaveBeenCalled();
    expect(texto(achar(checagem.render(), "direta-corpo"))).toBe("sem estado");
    expect(criar).not.toHaveBeenCalled();
    expect(render.mock.calls[0][1]).toBeNull();
    await checagem.fechar();
    expect(soltar).not.toHaveBeenCalled();
  });

  it("exceção no render da seção de plugin vira nota de erro sem derrubar o diálogo", () => {
    usarPlugins([...TODOS, {
      id: "quebrado",
      config: { secoes: [{ id: "ruim", nome: "Ruim", icone: "gear", dica: "Seção com erro", render: () => { throw new Error("explodiu no render"); } }] },
    }]);

    const m = abrir("ruim");
    const a = m.render();
    expect(texto(achar(a, "erro-secao-ruim"))).toContain("explodiu no render");
    clicar(a, "secao-aparencia", m.cx);
    expect(seccao(m)).toBe("aparencia");
    clicar(a, "close", m.cx);
    expect(fx.fechados).toEqual(["o1"]);
  });

  it("com usarPlugins([]), nenhuma seção de plugin aparece e nada a mais é lido, gravado ou agendado", async () => {
    usarPlugins([]);
    const m = abrir();
    const a = m.render();
    const idsNav = todos(a).map((e: any) => e.elId).filter((id: any) => typeof id === "string" && id.startsWith("secao-"));
    expect(idsNav).toEqual(SECOES.map((s) => `secao-${s.id}`));
    expect(idsNav).not.toContain("secao-gestor"); // sem o plugin fluxo, nem a seção do gestor
    await m.avancar(10 * 60_000);
    expect(contagem("readTextFile") + contagem("writeTextFile") + contagem("setShared") + contagem("exec") + contagem("watchFolder")).toBe(0);
    expect(m.cx.timers).toEqual([]);
    await m.fechar();
  });
});
