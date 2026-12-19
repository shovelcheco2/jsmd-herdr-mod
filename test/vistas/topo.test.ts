import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import { TODOS } from "../plugins.ts";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { leitorDasContas } from "../../mod/jsmd-herdr/lib/contas-do-mod.js";
import { entrar, sair, achar, apertar, clicar, estilo, passar, soltar, texto, todos } from "../calco/gpui-kit.js";
import { comandar, definirJanela, definirLayout, fx, zerar } from "../calco/herdr.js";
import { ACOES } from "../../mod/jsmd-herdr/lib/teclas.js";
import { aba, espaco } from "./cena.ts";
import { novoEspaco, novoEspacoEm, reabrirEspacoGuardado } from "../../mod/jsmd-herdr/vistas/estado.js";
import { montar } from "../calco/montar.ts";
import { cena } from "./cena.ts";

beforeEach(() => {
  zerar();
  cena();
});

const elementos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(elementos)] : []);
const temDica = (e: any) => e.estilos.some(([n, v]: any[]) => n === "tooltip" && typeof v === "string" && v.length > 3);
const ABA = (id: string, name: string, extra = {}) => aba(id, name, extra);
const painel = (tab: string, program: any, extra = {}) => ({ pane: `p-${tab}`, terminal: `term-${tab}`, tab, title: "", name: null, cwd: `/disco/${tab}`, branch: null, status: null, app: null, program, focused: false, zoomed: false, movable: false, ...extra });
const claude = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const zsh = { key: "shell", name: "zsh", icon: null, tint: false, tile: null, color: null, shell: true, agent: false };

describe("topo", () => {
  it("suspende as consultas sem foco e só atualiza o topo visível", async () => {
    leitorDasContas.zerar();
    const pedir = vi.spyOn(leitorDasContas, "pedir").mockResolvedValue(undefined);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    try {
      fx.agentes = [{ ...agente("term-t1", "s1", "working"), tab: "t1", program: claude }];
      definirJanela({ active: false });
      m.render();
      await m.avancar(10_000);
      expect(pedir).not.toHaveBeenCalled();
      m.mostrar();
      await m.assentar();
      expect(pedir).toHaveBeenCalledTimes(1);
      m.esconder("aba");
      await m.avancar(10_000);
      expect(pedir).toHaveBeenCalledTimes(1);
      m.mostrar();
      await m.assentar();
      expect(pedir).toHaveBeenCalledTimes(2);
    } finally {
      pedir.mockRestore();
      await m.fechar();
      leitorDasContas.zerar();
    }
  });

  it.each([[19, "19%"], [0, "0%"], [null, "–"]])("mostra a sessão de %s ao lado das barras mesmo com 57% na semana", (uso, esperado) => {
    const barras = [{ rotulo: "7d", uso: 57 }];
    if (uso !== null) barras.unshift({ rotulo: "5h", uso });
    fx.compartilhado["jsmd-herdr.contas"] = { itens: [{ id: "claude", nome: "Claude", uso: 57, barras }] };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    expect(texto(achar(m.render(), "limite-claude")).split(" ").at(-1)).toBe(esperado);
  });

  it("atualiza a sessão do Claude no anel sem repetir a consulta ao voltar logo depois", async () => {
    leitorDasContas.zerar();
    fx.compartilhado["jsmd-herdr.limitesTopo"] = { v: 1, recolhido: true };
    fx.compartilhado["jsmd-herdr.contas"] = { itens: [
      { id: "codex", nome: "Codex", uso: 10, barras: [] },
      { id: "claude", nome: "Claude", uso: 90, barras: [{ rotulo: "5h", uso: 90 }] },
    ] };
    fx.responder = () => ({ code: 0, stdout: JSON.stringify({ result: "Current session: 98% used · 3h 55m of 5h\nCurrent week (all models): 17% used" }), stderr: "" });
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    entrar(m.render(), "limite-claude", m.cx);
    await m.assentar();
    expect(texto(achar(m.ultimo(), "limite-claude"))).toContain("98");
    sair(m.ultimo(), "limite-claude", m.cx);
    entrar(m.ultimo(), "limite-claude", m.cx);
    await m.assentar();
    expect(fx.chamadas.exec.filter((c: any) => c.args.includes("/usage"))).toHaveLength(1);
    leitorDasContas.zerar();
  });

  it("mostra o espaço à mostra e as abas dele; o clique escolhe a aba", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const a = m.render();
    expect(texto(a)).toContain("api");
    expect(texto(a)).toContain("servidor");
    expect(texto(a)).toContain("testes");
    expect(texto(a)).not.toContain("site");
    clicar(a, "aba-t2", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.select", args: { id: "t2" } });
  });

  it("o duplo clique na aba pede ao herdr para renomeá-la (ele pergunta o nome), como a barra de abas dele", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    clicar(m.render(), "aba-t2", m.cx, { click_count: 2 });
    expect(fx.chamadas.run).toEqual([{ nome: "tab.select", args: { id: "t2" } }, { nome: "tab.rename", args: { id: "t2" } }]);
  });

  it("os botões pedem nova aba e escondem a barra e o painel; Configurações não mora mais aqui (foi para a barra)", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    clicar(m.render(), "nova-aba", m.cx);
    clicar(m.render(), "alternar-barra", m.cx);
    clicar(m.render(), "alternar-painel", m.cx);
    // o + abre o menu (terminal, agente, retomar sessão, worktree) do espaço à frente
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "jsmd-herdr", kind: "popup", props: { view: "novo", espaco: { id: "s1", folder: "/x", machine: null } } });
    expect(fx.chamadas.run).toEqual([{ nome: "layout.toggle", args: { id: "sidebar" } }, { nome: "layout.toggle", args: { id: "painel" } }]);
    expect(() => achar(m.render(), "configuracoes")).toThrow();
  });

  it("sem adicional, sem separador", () => {
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(achar(a, "ferramentas").filhos.map((f: any) => f.elId)).toEqual(["alternar-geral", "plugins", "alternar-painel"]);
  });

  it("só desenha os botões da janela quando o herdr diz que cabe a ele", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    expect(() => achar(m.render(), "fechar-janela")).toThrow();
    definirJanela({ buttons: true });
    clicar(m.render(), "minimizar", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "window.minimize", args: undefined });
  });

  it("sem espaço nenhum, mostra o nome do mod", () => {
    fx.espacos = [];
    expect(texto(montar(JsmdHerdr, { props: { view: "topo" } }).render())).toContain("jsmd-herdr");
  });

  it("toda coisa clicável tem dica, com os botões da janela e o contador", () => {
    definirJanela({ buttons: true });
    pastas();
    emEscopo(P);
    fx.agentes = [agente("a1", "s1", "blocked"), agente("a2", "s2", "blocked")];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const a = m.render();
    const clicaveis = elementos(a).filter((e) => e.tratadores.on_click);
    expect(clicaveis.length).toBeGreaterThan(8);
    expect(clicaveis.filter((e) => !temDica(e)).map((e) => e.elId)).toEqual([]);
    // o bloco do lugar também tem dica
    expect(temDica(achar(a, "espaco-atual"))).toBe(true);
  });

  it("o lugar: bloco da pasta com a dica, monograma e nome do espaço; fora de pasta não há bloco", () => {
    pastas();
    emEscopo(null);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    expect(estilo(achar(a, "pasta-atual"), "tooltip")).toBe("Pasta: Pa");
    expect(estilo(achar(a, "espaco-atual"), "tooltip")).toBe("Espaço: um — /a/1");
    expect(texto(achar(a, "espaco-atual"))).toContain("um");
    expect(texto(a)).not.toContain("Todas");
    fx.espacos[0].active = false; fx.espacos[3].active = true; // s4, fora de pasta
    a = m.render();
    expect(() => achar(a, "pasta-atual")).toThrow();
    expect(texto(achar(a, "espaco-atual"))).toContain("quatro");
  });

  it("a pílula tem o ícone do programa e o nome; aba sem nome mostra o programa, nunca só o número", () => {
    fx.espacos[0].tabs = [ABA("t1", "servidor", { active: true }), ABA("t2", "2", { named: false, status: "working" })];
    fx.paineis = [painel("t1", zsh), painel("t2", claude)];
    fx.agentes = [{ ...agente("term-t2", "s1", "working"), tab: "t2", program: claude }];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const a = m.render();
    const t1 = achar(a, "aba-t1"), t2 = achar(a, "aba-t2");
    expect(texto(t1)).toContain("servidor");
    expect(texto(t2)).toContain("Claude Code");
    expect(texto(t2)).not.toMatch(/^\s*2\s*$/);
    expect(t1.filhos[0].tipo).toBe("svg"); // terminal: o ícone de terminal
    expect(estilo(t2, "tooltip")).toBe("Claude Code — /disco/t2 (arraste para reordenar)");
    expect(estilo(t1, "tooltip")).toBe("servidor (zsh) — /disco/t1 (arraste para reordenar)");
    // working: a marca gira (spinner)
    expect(elementos(t2).some((e) => e.tipo === "svg" && e.arg.includes("spinner"))).toBe(true);
  });

  it("ativa e inativa têm a mesma borda, recuo e peso; só a ativa destaca a borda", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const a = m.render();
    expect(estilo(achar(a, "aba-t1"), "border")).toBe(1);
    expect(estilo(achar(a, "aba-t1"), "bg")).toBe(fx.tema.raised);
    for (const id of ["aba-t1", "aba-t2"]) {
      const pilula = achar(a, id);
      expect(estilo(pilula, "border")).toBe(1);
      expect(estilo(pilula, "px")).toBe(9);
      expect(estilo(pilula, "font_weight")).toBe(400);
    }
    expect(estilo(achar(a, "aba-t1"), "border_color")).toBe(fx.tema.border);
    expect(estilo(achar(a, "aba-t2"), "border_color")).toBe(fx.tema.surface);
  });

  it("acompanha o título exibido em 20 caracteres, mantém a dica inteira e nunca renomeia a aba", () => {
    fx.espacos[0].tabs[0].named = false;
    const nome = "[JSMD-42] integração 🔧 das sessões";
    fx.agentes = [{ ...agente("t7", "s1"), tab: "t1", program: claude, title: "✦ " + nome }];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const pilula = achar(m.render(), "aba-t1");
    expect(texto(pilula)).toBe("[JSMD-42] integraçã…");
    expect(estilo(pilula, "tooltip")).toBe(nome + " (Claude Code) — /x (arraste para reordenar)");
    const rotulo = pilula.filhos.find((e: any) => texto(e) === "[JSMD-42] integraçã…");
    expect(estilo(rotulo, "max_w")).toBe(160);
    fx.agentes[0].title = "Segundo título";
    expect(texto(achar(m.render(), "aba-t1"))).toBe("Segundo título");
    expect(fx.chamadas.run.filter((r: any) => r.nome === "tab.rename")).toEqual([]);
  });

  it("quatro abas: marcas à esquerda do ícone e divisórias só entre vizinhas inativas fora do hover", () => {
    fx.espacos[0].tabs = ["a", "b", "c", "d"].map((id) => ABA(id, id, { active: id === "a" }));
    fx.agentes = ["blocked", "working"].map((estado, i) => ({ ...agente("t" + i, "s1", estado), tab: i ? "c" : "b", program: claude }));
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    const [bloqueio, iconeB] = achar(a, "aba-b").filhos;
    const [spinner, iconeC] = achar(a, "aba-c").filhos;
    expect(estilo(bloqueio, "size")).toBe(8);
    expect(estilo(bloqueio, "bg")).toBe(fx.tema.blocked);
    expect(estilo(spinner, "size")).toBe(12);
    expect(estilo(spinner, "spin")).toBe(900); // gira: escolha do usuário em 2026-12-05 (o custo está na pesquisa 6.24)
    for (const el of [iconeB, iconeC]) expect(estilo(el, "size")).toBe(14);
    const visiveis = (arvore: any) => achar(arvore, "abas-lista").filhos.flatMap((e: any) =>
      e.elId ? [e.elId] : estilo(e, "bg") === fx.tema.border ? [[estilo(e, "w"), estilo(e, "h")]] : []);
    const normal = ["aba-a", "aba-b", [1, 14], "aba-c", [1, 14], "aba-d"];
    expect(visiveis(a)).toEqual(normal);
    achar(a, "aba-c").tratadores.on_hover(true, m.cx);
    a = m.render();
    expect(visiveis(a)).toEqual(["aba-a", "aba-b", "aba-c", "aba-d"]);
    expect(achar(a, "fechar-aba-c")).toBeTruthy();
    achar(a, "aba-c").tratadores.on_hover(false, m.cx);
    expect(visiveis(m.render())).toEqual(normal);
  });

  it("o × aparece na ativa e na que está sob o mouse", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    expect(estilo(achar(a, "fechar-aba-t1"), "tooltip")).toBe("Fechar a aba (ctrl-shift-w)");
    expect(() => achar(a, "fechar-aba-t2")).toThrow();
    achar(a, "aba-t2").tratadores.on_hover(true, m.cx);
    a = m.render();
    expect(() => achar(a, "fechar-aba-t2")).not.toThrow();
    achar(a, "aba-t2").tratadores.on_hover(false, m.cx);
    expect(() => achar(m.render(), "fechar-aba-t2")).toThrow();
  });

  it("o × fecha direto sem agente ocupado, e o clique não escolhe a aba", () => {
    fx.agentes = [{ ...agente("a1", "s1", "idle"), tab: "t1" }];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    clicar(m.render(), "fechar-aba-t1", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.close", args: { id: "t1" } }]);
    expect(fx.overlays).toEqual([]);
  });

  it("o × pergunta antes quando a aba tem agente trabalhando ou bloqueado", () => {
    for (const status of ["working", "blocked"]) {
      zerar(); cena();
      fx.agentes = [{ ...agente("a1", "s1", status), tab: "t1" }];
      const m = montar(JsmdHerdr, { props: { view: "topo" } });
      clicar(m.render(), "fechar-aba-t1", m.cx);
      expect(fx.chamadas.run).toEqual([]);
      expect(fx.overlays).toHaveLength(1);
      expect(fx.overlays[0]).toMatchObject({ mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
        props: { view: "confirmar", acao: "tab.close", args: { id: "t1", confirmed: true } } });
      expect(fx.overlays[0].props.texto).toContain("servidor");
    }
  });

  it("o espaço do seletor (novoEspacoEm) vai para a pasta do + mesmo fora das regras dela", () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    novoEspacoEm(P, "/fora/novo");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/fora/novo" } });
    fx.espacos = [...fx.espacos, espaco("s9", "novo", { index: 5, folder: "/fora/novo" })];
    m.render();
    const grav = fx.chamadas.setShared.findLast((x: any) => x.chave === "jsmd-herdr.pastas");
    expect(Object.entries(grav?.valor.atribuicoes ?? {}).find(([k]) => k.includes("s9"))?.[1]).toBe(P);
  });

  it("chama assentarEspacoNovo a cada desenho: o espaço novo vai para a pasta", () => {
    pastas();
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    (novoEspaco as any)(P, Date.now());
    fx.chamadas.run.length = 0;
    fx.espacos = [...fx.espacos, espaco("s9", "novo", { index: 5, folder: "/c/novo" })];
    m.render();
    const grav = fx.chamadas.setShared.find((x: any) => x.chave === "jsmd-herdr.pastas");
    expect(grav?.valor.atribuicoes).toBeTruthy();
    expect(fx.chamadas.run.some((r: any) => r.nome === "space.move" && r.args.id === "s9")).toBe(true);
  });
});

// Quatro espaços em duas pastas e um fora: ordem desenhada s1, s3 (P), s2 (Q), s4 (fora).
const P = "p-aaaaaaaa", Q = "p-bbbbbbbb";
function pastas() {
  fx.espacos = [
    espaco("s1", "um", { index: 1, folder: "/a/1", active: true }),
    espaco("s2", "dois", { index: 2, folder: "/b/1" }),
    espaco("s3", "tres", { index: 3, folder: "/a/2" }),
    espaco("s4", "quatro", { index: 4, folder: "/c" }),
  ];
  fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, migrados: [], pastas: [
    { id: P, nome: "Pa", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/a", maquina: null }] },
    { id: Q, nome: "Qb", cor: "ansi5", dobrada: false, regras: [{ tipo: "caminho", caminho: "/b", maquina: null }] },
  ] };
}
const emEscopo = (id: string | null) => (fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: id, ultimo: {} });
const agente = (address: string, space: string, status = "idle") => ({ address, space, tab: "t1", status, program: { name: "claude", key: "claude" }, title: "", pane_name: "", focused: false });
const tecla = async (m: any, texto: string) => { comandar(texto); await m.assentar(); };

describe("topo: teclas e escopo", () => {
  it("toda ação de ACOES é atendida (e a lista cobre as teclas conhecidas)", async () => {
    pastas();
    emEscopo(P);
    fx.agentes = [agente("a1", "s1"), agente("a2", "s3", "blocked")];
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [{ terminal: "a2", espaco: "s3", tipo: "bloqueio", desde: 1 }], vistos: [] };
    fx.focado = { space: "s1", tab: "t1", pane: "p", terminal: "a1", agent: "a1", cwd: null };
    // há para onde voltar (a2) e, depois de voltar, para onde avançar
    fx.terminais = [{ address: "a1", state: "live" }, { address: "a2", state: "live" }];
    fx.compartilhado["jsmd-herdr.historico"] = { v: 1, lista: ["a1", "a2"], cursor: 0 };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await m.assentar();
    for (const acao of ACOES) {
      fx.chamadas.run.length = 0;
      fx.chamadas.setShared.length = 0;
      fx.overlays.length = 0;
      emEscopo(P);
      await tecla(m, `topo.${acao}:${acao === "janela" ? "git" : "1"}`);
      // `todas` e `escopo-seguinte` só mexem no escopo (setShared) quando o espaço ativo já cabe no novo
      expect(fx.chamadas.run.length + fx.chamadas.setShared.length + fx.overlays.length, acao).toBeGreaterThan(0);
    }
  });

  it("alt-N, ctrl-alt-up/down respeitam a ordem desenhada e só o escopo", async () => {
    pastas();
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.espaco:2");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.select", args: { id: "s3" } });
    await tecla(m, "topo.espaco-seguinte");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s3" });
    await tecla(m, "topo.espaco-anterior");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s3" }); // de s1, com volta, o anterior é o último do escopo
    fx.chamadas.run.length = 0;
    await tecla(m, "topo.espaco:3");
    await tecla(m, "topo.espaco:9");
    expect(fx.chamadas.run).toEqual([]);
  });

  it("em Todas a ordem é a das pastas e depois fora de pasta", async () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.espaco:2");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s3" });
    await tecla(m, "topo.espaco:3");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s2" });
    await tecla(m, "topo.espaco:4");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s4" });
  });

  it("alt-up/down andam pelos agentes do escopo, com volta", async () => {
    pastas();
    emEscopo(P);
    fx.agentes = [agente("a1", "s1"), agente("a2", "s2"), agente("a3", "s3")];
    fx.focado = { space: "s1", tab: "t1", pane: "p", terminal: "a1", agent: "a1", cwd: null };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.agente-seguinte");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "a3" } });
    await tecla(m, "topo.agente-anterior");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "a3" } });
  });

  it("precisa leva ao primeiro da fila; fila vazia não faz nada", async () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.precisa");
    expect(fx.chamadas.run).toEqual([]);
    fx.agentes = [agente("a1", "s1", "done"), agente("a2", "s2", "blocked")];
    m.render();
    await tecla(m, "topo.precisa");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "a2" } });
  });

  it("escopo-seguinte e todas trocam o escopo; geral alterna o stack", async () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.escopo-seguinte");
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe(P);
    await tecla(m, "topo.todas");
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBeNull();
    await tecla(m, "topo.geral");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "geral" } });
  });

  it("comando de outra vista e ação desconhecida são ignorados", async () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "barra.espaco:2");
    await tecla(m, "topo.nada");
    expect(fx.chamadas.run).toEqual([]);
  });
});

describe("topo: comandos novos, contador e visão geral", () => {
  it("novo-espaço, painel e config chamam o que o estado e o layout pedem", async () => {
    pastas();
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.novo-espaco");
    expect(fx.chamadas.run.at(-1)?.nome).toBe("space.new");
    await tecla(m, "topo.painel");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.toggle", args: { id: "painel" } });
    await tecla(m, "topo.config");
    expect(fx.overlays.at(-1).props.view).toBe("config");
  });

  it("espaco-anterior e espaco-seguinte pulam espaço de pasta dobrada, menos o ativo", async () => {
    pastas();
    fx.compartilhado["jsmd-herdr.pastas"].pastas[1].dobrada = true; // Q (s2) dobrada; ordem: s1, s3 (P), s2 (Q), s4
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    fx.espacos[0].active = false; fx.espacos[2].active = true; // ativo s3
    await tecla(m, "topo.espaco-seguinte");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s4" });
    fx.espacos[2].active = false; fx.espacos[3].active = true; // ativo s4
    await tecla(m, "topo.espaco-anterior");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s3" });
    fx.espacos[3].active = false; fx.espacos[1].active = true; // ativo s2, ele mesmo dobrado: ainda anda
    await tecla(m, "topo.espaco-seguinte");
    expect(fx.chamadas.run.at(-1)?.args).toEqual({ id: "s4" });
  });

  it("o contador só aparece com item fora do escopo; leva a Todas e ao primeiro da fila", () => {
    pastas();
    emEscopo(P);
    fx.agentes = [agente("a1", "s1", "blocked")];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    expect(() => achar(m.render(), "fora-do-escopo")).toThrow();
    fx.agentes = [agente("a1", "s1", "blocked"), agente("a2", "s2", "blocked")];
    const a = m.render();
    expect(texto(achar(a, "fora-do-escopo"))).toContain("em outras pastas");
    expect(estilo(achar(a, "fora-do-escopo"), "tooltip")).toMatch(/^1 notificação em outras pastas \(1 espera\)/);
    expect(estilo(achar(a, "fora-do-escopo"), "bg")).toBe(fx.tema.raised);
    clicar(a, "fora-do-escopo", m.cx);
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBeNull();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "a1" } });
  });

  it("o botão alterna conforme o layout e fica ativo na visão geral", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    expect(estilo(achar(a, "alternar-geral"), "bg")).toBeUndefined();
    clicar(a, "alternar-geral", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "geral" } });
    definirLayout({ id: "root", children: [{ id: "work", children: [{ id: "centro", type: "stack", active: "geral", children: [] }] }] });
    a = m.render();
    expect(estilo(achar(a, "alternar-geral"), "bg")).toBe(fx.tema.selected);
    clicar(a, "alternar-geral", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
  });
});

describe("topo: manutenção a cada desenho", () => {
  it("publica a fila quando um agente bloqueia, e não de novo num render igual", () => {
    pastas();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    expect(fx.chamadas.setShared).toEqual([]);
    fx.agentes = [agente("a1", "s1", "blocked")];
    m.render();
    expect(fx.chamadas.setShared.filter((c: any) => c.chave === "jsmd-herdr.fila")).toHaveLength(1);
    m.render();
    expect(fx.chamadas.setShared.filter((c: any) => c.chave === "jsmd-herdr.fila")).toHaveLength(1);
  });

  it("fechar o espaço ativo seleciona o de cima na ordem desenhada", () => {
    pastas();
    fx.espacos[2].active = true; fx.espacos[0].active = false; // ativo: s3
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    fx.espacos = fx.espacos.filter((s: any) => s.id !== "s3");
    m.render();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.select", args: { id: "s1" } });
  });

  it("ir a um espaço de outra pasta por fora muda o escopo", () => {
    pastas();
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    fx.espacos[0].active = false; fx.espacos[1].active = true; // s2 é da pasta Q
    m.render();
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe(Q);
  });

  it("focar uma pasta vazia mantém o foco: o escopo só segue quando o espaço ativo muda", () => {
    pastas();
    const V = "p-cccccccc";
    fx.compartilhado["jsmd-herdr.pastas"].pastas.push({ id: V, nome: "Vazia", cor: "ansi3", dobrada: false, regras: [] });
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    emEscopo(V); // o que irParaEscopo publica; não há espaço para selecionar
    m.render();
    m.render();
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe(V);
  });

  it("trocar de escopo antes de o space.select chegar não ricocheteia", () => {
    pastas();
    emEscopo(P);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    emEscopo(Q); // publicado; o herdr ainda mostra s1 (de P)
    m.render();
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe(Q);
    fx.espacos[0].active = false; fx.espacos[1].active = true; // chegou o space.select de s2 (Q)
    m.render();
    expect(fx.compartilhado["jsmd-herdr.escopo"].escopo).toBe(Q);
  });

  it("setAgentOrder recebe a ordem do escopo e só é chamado de novo com mudança", () => {
    pastas();
    emEscopo(P);
    fx.agentes = [agente("a2", "s2"), agente("a3", "s3"), agente("a1", "s1")];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    m.render();
    expect(fx.ordensDeAgentes).toEqual([["a1", "a3"]]);
    fx.agentes = [...fx.agentes, agente("a4", "s1")];
    m.render();
    expect(fx.ordensDeAgentes.at(-1)).toEqual(["a1", "a4", "a3"]);
    expect(fx.ordensDeAgentes).toHaveLength(2);
  });
});

// HERDR-77 (B2 da issue jsmd-herdr-mod#1): a chave do espaço é o id. A cena comum tem s1 e s2 na mesma pasta ("/x").
describe("topo: a chave do espaço é o id (B2)", () => {
  const antiga = (pasta: string) => JSON.stringify([null, pasta]);
  const nova = (id: string) => JSON.stringify([null, `id:${id}`]);
  const PASTA = { id: P, nome: "P", cor: "ansi4", dobrada: false, regras: [] };
  const PASTA_Q = { id: Q, nome: "Q", cor: "ansi2", dobrada: false, regras: [] };

  it("o shared gravado pela pasta migra para cada espaço vivo que a divide, e daí eles se separam", () => {
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [PASTA, PASTA_Q], atribuicoes: { [antiga("/x")]: P }, espacosDobrados: [antiga("/x")], migrados: [] };
    fx.compartilhado["jsmd-herdr.arquivadas"] = { v: 1, porEspaco: { [antiga("/x")]: [{ programa: "claude", id: "abc", titulo: "t", pasta: "/x", quando: 1 }] }, abertas: {} };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    const p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s1")]: P, [nova("s2")]: P });
    expect(p.espacosDobrados.sort()).toEqual([nova("s1"), nova("s2")]);
    expect(Object.keys(fx.compartilhado["jsmd-herdr.arquivadas"].porEspaco).sort()).toEqual([nova("s1"), nova("s2")]);
    // um render igual não grava de novo
    const gravacoes = fx.chamadas.setShared.length;
    m.render();
    expect(fx.chamadas.setShared.length).toBe(gravacoes);
    // o segundo vai para Q; o primeiro fica em P
    p.atribuicoes = { ...p.atribuicoes, [nova("s2")]: Q };
    m.render();
    expect(fx.compartilhado["jsmd-herdr.pastas"].atribuicoes).toEqual({ [nova("s1")]: P, [nova("s2")]: Q });
  });

  it("um espaço que fecha sai das atribuições; o guardado e o de outra máquina ficam", () => {
    fx.compartilhado["jsmd-herdr.pastas"] = {
      v: 1, pastas: [PASTA], migrados: [],
      atribuicoes: { [nova("s1")]: P, [nova("morto")]: P, [nova("g1")]: P, [JSON.stringify(["m2", "id:r1"])]: P },
      guardados: [{ chave: nova("g1"), nome: "g", pasta: "/g", maquina: null, pastaId: P }],
    };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    expect(Object.keys(fx.compartilhado["jsmd-herdr.pastas"].atribuicoes).sort()).toEqual([JSON.stringify(["m2", "id:r1"]), nova("g1"), nova("s1")].sort());
  });

  it("guardado reaberto pelo mod: o espaço novo (outro id) leva a pasta, a dobra e as arquivadas dele", () => {
    const g = { chave: nova("velho"), nome: "velho", pasta: "/g", maquina: null, pastaId: P };
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [PASTA], migrados: [], atribuicoes: { [nova("velho")]: P }, espacosDobrados: [nova("velho")], guardados: [g] };
    fx.compartilhado["jsmd-herdr.arquivadas"] = { v: 1, porEspaco: { [nova("velho")]: [{ programa: "claude", id: "abc", titulo: "t", pasta: "/g", quando: 1 }] }, abertas: {} };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    reabrirEspacoGuardado(g);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { name: "velho", folder: "/g", machine: undefined } });
    m.render(); // o espaço ainda não apareceu: a chave do guardado fica protegida da poda
    expect(fx.compartilhado["jsmd-herdr.pastas"].atribuicoes).toEqual({ [nova("velho")]: P });
    fx.espacos = [...fx.espacos, espaco("s9", "velho", { index: 3, folder: "/g" })];
    m.render();
    const p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s9")]: P });
    expect(p.espacosDobrados).toEqual([nova("s9")]);
    expect(p.guardados).toEqual([]);
    expect(Object.keys(fx.compartilhado["jsmd-herdr.arquivadas"].porEspaco)).toEqual([nova("s9")]);
  });

  it("no herdr-app check não grava nada", () => {
    fx.checando = true;
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [PASTA], atribuicoes: { [antiga("/x")]: P }, migrados: [] };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    expect(fx.compartilhado["jsmd-herdr.pastas"].atribuicoes).toEqual({ [antiga("/x")]: P });
  });

  it("reabrir um guardado e abrir um + na mesma pasta: só o espaço com o nome do guardado leva a pasta e a dobra", () => {
    const g = { chave: nova("velho2"), nome: "velho2", pasta: "/g", maquina: null, pastaId: Q };
    const PASTA_G = { ...PASTA, regras: [{ tipo: "caminho", caminho: "/g", maquina: null }] };
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [PASTA_G, PASTA_Q], migrados: [], atribuicoes: { [nova("velho2")]: Q }, espacosDobrados: [nova("velho2")], guardados: [g] };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    reabrirEspacoGuardado(g);
    novoEspaco(P);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/g" } });
    // o espaço do + aparece primeiro, na mesma pasta e máquina: não é o reaberto
    fx.espacos = [...fx.espacos, espaco("s8", "3", { index: 3, folder: "/g", named: false })];
    m.render();
    let p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("velho2")]: Q });
    expect(p.espacosDobrados).toEqual([nova("velho2")]);
    fx.espacos = [...fx.espacos, espaco("s9", "velho2", { index: 4, folder: "/g" })];
    m.render();
    p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s9")]: Q });
    expect(p.espacosDobrados).toEqual([nova("s9")]);
  });
});

// HERDR-77: a regra da reabertura (decisões de 2026-12-15). Só a linha Guardadas leva pasta e dobra (a ordem nunca:
// os terminais são novos); um espaço aberto de novo pelo herdr ou pelo + na mesma pasta começa limpo; a chave antiga
// pela pasta (até a v0.2.0) é adotada uma vez por um espaço novo na pasta (opção A).
describe("topo: reabrir espaço com a chave pelo id (HERDR-77)", () => {
  const nova = (id: string) => JSON.stringify([null, `id:${id}`]);
  const PASTA = { id: P, nome: "P", cor: "ansi4", dobrada: false, regras: [] };
  const PASTA_G = { id: Q, nome: "Q", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/g", maquina: null }] };
  const fechado = { chave: nova("fechado"), nome: "fechado", pasta: "/g", maquina: null, pastaId: P };
  const comFechado = () => {
    fx.compartilhado["jsmd-herdr.pastas"] = {
      v: 1, pastas: [PASTA, PASTA_G], migrados: [], atribuicoes: { [nova("fechado")]: P }, espacosDobrados: [nova("fechado")], guardados: [fechado],
    };
    fx.compartilhado["jsmd-herdr.ordemAgentes"] = { v: 1, porEspaco: { [nova("fechado")]: ["t7", "t8"] } };
    fx.compartilhado["jsmd-herdr.arquivadas"] = { v: 1, porEspaco: { [nova("fechado")]: [{ programa: "claude", id: "abc", titulo: "t", pasta: "/g", quando: 1 }] }, abertas: {} };
  };
  const nadaHerdado = (id: string) => {
    const p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(Object.hasOwn(p.atribuicoes, nova(id))).toBe(false);
    expect(p.espacosDobrados).not.toContain(nova(id));
    expect(fx.compartilhado["jsmd-herdr.ordemAgentes"].porEspaco[nova(id)]).toBeUndefined();
    expect(fx.compartilhado["jsmd-herdr.arquivadas"].porEspaco[nova(id)]).toBeUndefined();
    // o guardado e o que é dele ficam
    expect(p.guardados.map((g: any) => g.chave)).toEqual([nova("fechado")]);
    expect(p.atribuicoes[nova("fechado")]).toBe(P);
  };

  it("(a) reabrir pela linha Guardadas: o espaço novo leva pasta e dobra, não a ordem; a linha e a chave do guardado saem", () => {
    comFechado();
    const topo = montar(JsmdHerdr, { props: { view: "topo" } });
    topo.render();
    const barra = montar(JsmdHerdr, { props: { view: "barra" } });
    clicar(barra.render(), `guardado-${nova("fechado")}`, barra.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { name: "fechado", folder: "/g", machine: undefined } });
    fx.espacos = [...fx.espacos, espaco("s9", "fechado", { index: 3, folder: "/g" })];
    topo.render();
    const p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s9")]: P });
    expect(p.espacosDobrados).toEqual([nova("s9")]);
    expect(p.guardados).toEqual([]);
    expect(fx.compartilhado["jsmd-herdr.ordemAgentes"].porEspaco).toEqual({});
    expect(() => achar(barra.render(), `guardado-${nova("fechado")}`)).toThrow();
  });

  it("(b1) espaço aberto pelo herdr (space.new sem o mod) na pasta de um fechado: não herda nada, a pasta vem das regras", () => {
    comFechado();
    const topo = montar(JsmdHerdr, { props: { view: "topo" } });
    topo.render();
    fx.espacos = [...fx.espacos, espaco("s10", "outro", { index: 3, folder: "/g" })];
    topo.render();
    topo.render();
    nadaHerdado("s10");
    const barra = montar(JsmdHerdr, { props: { view: "barra" } });
    const a = barra.render();
    expect(estilo(achar(a, "espaco-s10"), "tooltip")).toMatch(/^Q/);
    expect(() => achar(a, `guardado-${nova("fechado")}`)).not.toThrow();
  });

  it("(b2) espaço aberto pelo + na pasta que as regras já dão: não grava atribuição e não herda nada", () => {
    comFechado();
    const topo = montar(JsmdHerdr, { props: { view: "topo" } });
    topo.render();
    novoEspaco(Q);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/g" } });
    fx.espacos = [...fx.espacos, espaco("s11", "3", { index: 3, folder: "/g", named: false })];
    topo.render();
    topo.render();
    nadaHerdado("s11");
  });

  it("(c) legado, opção A: a chave antiga pela pasta sem espaço vivo vai para o primeiro espaço novo na pasta, uma vez", () => {
    const antiga = JSON.stringify([null, "/x2"]);
    fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [PASTA], migrados: [], atribuicoes: { [antiga]: P }, espacosDobrados: [antiga] };
    const topo = montar(JsmdHerdr, { props: { view: "topo" } });
    topo.render();
    expect(fx.compartilhado["jsmd-herdr.pastas"].atribuicoes).toEqual({ [antiga]: P }); // sem espaço vivo nela, fica
    fx.espacos = [...fx.espacos, espaco("s12", "legado", { index: 3, folder: "/x2" })];
    topo.render();
    let p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s12")]: P });
    expect(p.espacosDobrados).toEqual([nova("s12")]);
    fx.espacos = [...fx.espacos, espaco("s13", "outro", { index: 4, folder: "/x2" })];
    topo.render();
    p = fx.compartilhado["jsmd-herdr.pastas"];
    expect(p.atribuicoes).toEqual({ [nova("s12")]: P });
    expect(p.espacosDobrados).toEqual([nova("s12")]);
  });
});

describe("topo: arrasto de abas", () => {
  it("mostra barra vertical e chama tab.move ao soltar", () => {
    fx.espacos[0].tabs = [ABA("t1", "alfa", { active: true, index: 1 }), ABA("t2", "beta", { index: 2 }), ABA("t3", "gama", { index: 3 })];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const p0 = { position: { x: 2, y: 2 } };
    const p1 = { position: { x: 40, y: 2 } };
    const a = m.render();
    apertar(a, "aba-t1", m.cx, "left", p0);
    passar(a, "aba-t3", m.cx, p1);
    const durante = m.render();
    expect(estilo(achar(durante, "queda-aba-t3"), "w")).toBe(2);
    expect(estilo(achar(durante, "aba-t1"), "opacity")).toBe(0.45);
    soltar(durante, "aba-t3", m.cx, p1);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.move", args: { id: "t1", index: 3 } });
  });
});

describe("topo: a pílula é a mesma aba das outras vistas", () => {
  it("visão geral e Ctrl+Tab recebem o título limpo inteiro mesmo quando a pílula o corta", async () => {
    fx.espacos[0].tabs[0].named = false;
    const nome = "[U0-42] título longo da sessão de revisão";
    fx.agentes = [{ ...agente("t7", "s1"), title: "[ . ] " + nome }];
    for (const [view, id] of [["geral", "cartao-t1"], ["trocar", "trocar-t7"]]) {
      const m = montar(JsmdHerdr, { props: { view } });
      expect(texto(achar(m.render(), id))).toContain(nome);
      await m.fechar();
    }
  });

  const nvim = { key: "nvim", name: "Neovim", icon: null, tint: false, tile: null, color: null, shell: false, agent: false };
  it("nome: dado à aba, senão o painel do agente, senão o programa (nvim é Neovim); aba do editor usa o título dele", () => {
    fx.espacos[0].tabs = [ABA("t1", "1", { named: false, active: true }), ABA("t2", "2", { named: false }), ABA("t3", "3", { named: false }), ABA("t4", "doc", { named: true })];
    fx.paineis = [painel("t1", nvim), painel("t2", claude),
      { pane: "p-ed", terminal: null, mod: "jsmd-herdr-editor", tab: "t3", title: "main.js", name: null, focused: true, zoomed: false }];
    fx.agentes = [{ ...agente("term-t2", "s1"), tab: "t2", program: claude, pane_name: "revisor" }];
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(texto(achar(a, "aba-t1"))).toContain("Neovim");
    expect(texto(achar(a, "aba-t2"))).toContain("revisor");
    expect(texto(achar(a, "aba-t3"))).toContain("main.js");
    expect(texto(achar(a, "aba-t4"))).toContain("doc");
    for (const id of ["t1", "t2", "t3"]) expect(texto(achar(a, `aba-${id}`))).not.toContain("Terminal");
  });

  it("a marca é o estado NOSSO (item da fila; sem item, só trabalhando), não o tab.status do herdr", () => {
    const marca = (a: any, id: string) => {
      const els = elementos(achar(a, `aba-${id}`));
      if (els.some((e) => e.tipo === "svg" && e.arg.includes("spinner"))) return "working";
      const fundos = els.map((e) => estilo(e, "bg"));
      return fundos.includes(fx.tema.blocked) ? "blocked" : fundos.includes(fx.tema.done) ? "done" : null;
    };
    // o herdr diz `done` e `blocked` nas abas, mas os agentes estão parados e a fila está vazia: nenhuma marca
    fx.espacos[0].tabs = [ABA("t1", "servidor", { active: true, status: "done" }), ABA("t2", "testes", { status: "blocked" }), ABA("t3", "obra", { status: null })];
    fx.agentes = [{ ...agente("a1", "s1", "idle"), tab: "t1" }, { ...agente("a2", "s1", "idle"), tab: "t2" }, { ...agente("a3", "s1", "working"), tab: "t3" }];
    let a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect([marca(a, "t1"), marca(a, "t2"), marca(a, "t3")]).toEqual([null, null, "working"]);
    // com item da fila: o pronto marca "terminou" e o bloqueio "espera você", mesmo com o tab.status dizendo outra coisa
    fx.espacos[0].tabs[0].status = "working";
    fx.espacos[0].tabs[1].status = null;
    fx.agentes[1].status = "blocked"; // a fila só guarda o bloqueio de quem ainda espera
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [{ terminal: "a1", espaco: "s1", tipo: "pronto", desde: 1 }, { terminal: "a2", espaco: "s1", tipo: "bloqueio", desde: 1 }], vistos: [] };
    a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect([marca(a, "t1"), marca(a, "t2")]).toEqual(["done", "blocked"]);
  });
});

describe("topo: uma tecla por janela do painel", () => {
  const comPainel = (janela: string, hidden = false) => definirLayout({ id: "root", children: [{ id: "work", children: [
    { id: "painel", hidden, children: [{ id: "janelas", type: "stack", active: janela, children: ["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"].map((id) => ({ id })) }] }] }] });

  it("mostra o painel e escolhe a janela; a mesma tecla com ela à mostra esconde o painel", async () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    comPainel("git");
    await tecla(m, "topo.janela:contas");
    expect(fx.chamadas.run).toEqual([{ nome: "layout.show", args: { id: "painel" } }, { nome: "layout.select", args: { stack: "janelas", child: "contas" } }]);
    fx.chamadas.run.length = 0;
    comPainel("contas");
    await tecla(m, "topo.janela:contas");
    expect(fx.chamadas.run).toEqual([{ nome: "layout.hide", args: { id: "painel" } }]);
    fx.chamadas.run.length = 0;
    comPainel("contas", true); // escondido: a tecla mostra de novo
    await tecla(m, "topo.janela:contas");
    expect(fx.chamadas.run).toEqual([{ nome: "layout.show", args: { id: "painel" } }, { nome: "layout.select", args: { stack: "janelas", child: "contas" } }]);
  });

  it("tecla de janela desligada não faz nada (não religa a janela)", async () => {
    fx.compartilhado["jsmd-herdr.ordemJanelas"] = { v: 1, ordem: [], desligadas: ["contas"] };
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    comPainel("git");
    await tecla(m, "topo.janela:contas");
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.compartilhado["jsmd-herdr.ordemJanelas"].desligadas).toEqual(["contas"]);
  });

  it("janela que o mod não conhece não faz nada", async () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.janela:nao-existe");
    expect(fx.chamadas.run).toEqual([]);
  });
});

describe("topo: histórico de foco, voltar e avançar", () => {
  const H = "jsmd-herdr.historico";
  const focar = (terminal: string | null) => (fx.focado = terminal ? { space: "s1", tab: "t1", pane: "p", terminal, agent: null, cwd: null } : null);
  const publicacoes = () => fx.chamadas.setShared.filter((x: any) => x.chave === H).map((x: any) => x.valor);
  const vivos = (...ts: string[]) => void (fx.terminais = ts.map((address) => ({ address, state: "live" })));
  /** As setas moram no cabeçalho da barra; no topo, só com a barra escondida (ajustes de 2026-12-05). */
  const barraEscondida = (escondida = true) => definirLayout({ id: "root", children: [{ id: "sidebar", type: "column", hidden: escondida, children: [] }] });

  it("as setas ficam no cabeçalho da barra: no topo, só aparecem com a barra lateral escondida", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    expect(() => achar(m.render(), "historico")).toThrow(); // sem layout: a barra conta como à mostra
    barraEscondida(false);
    expect(() => achar(m.render(), "historico")).toThrow();
    barraEscondida(true);
    const a = m.render();
    const filhos = a.filhos.map((f: any) => f.elId);
    expect(filhos.indexOf("historico")).toBe(filhos.indexOf("alternar-barra") + 1);
  });

  it("alimenta só quando o foco muda, publicando do mais recente ao mais antigo", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    expect(publicacoes()).toEqual([]); // sem foco, nada
    focar("a");
    m.render();
    m.render();
    focar("b");
    m.render();
    m.render();
    focar("a");
    m.render();
    expect(publicacoes()).toEqual([
      { v: 1, lista: ["a"], cursor: 0 },
      { v: 1, lista: ["b", "a"], cursor: 0 },
      { v: 1, lista: ["a", "b"], cursor: 0 },
    ]);
  });

  it("alt-left volta, alt-right avança (pane.focus num terminal, agent.focus num agente); os botões seguem", async () => {
    vivos("a", "b", "c");
    fx.agentes = [{ address: "c", space: "s1", tab: "t1", status: "idle", program: zsh, title: "", pane_name: "", focused: false }];
    fx.compartilhado[H] = { v: 1, lista: ["a", "b", "c"], cursor: 0 };
    focar("a");
    barraEscondida();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    expect(estilo(achar(a, "voltar"), "tooltip")).toBe("Voltar ao terminal anterior (alt-←)");
    expect(estilo(achar(a, "avancar"), "tooltip")).toBe("Avançar (alt-→)");
    expect(estilo(achar(a, "voltar"), "opacity")).toBeUndefined();
    expect(estilo(achar(a, "avancar"), "opacity")).toBe(0.35); // nada à frente: apagado
    clicar(a, "avancar", m.cx);
    expect(fx.chamadas.run).toEqual([]);

    await tecla(m, "topo.voltar");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "b" } });
    await tecla(m, "topo.voltar"); // o foco ainda não chegou: anda mais um
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "c" } });
    focar("b"); // passou por b: não é visita
    m.render();
    focar("c");
    a = m.render();
    expect(fx.compartilhado[H]).toEqual({ v: 1, lista: ["a", "b", "c"], cursor: 2 });
    expect(estilo(achar(a, "voltar"), "opacity")).toBe(0.35);
    expect(estilo(achar(a, "avancar"), "opacity")).toBeUndefined();

    clicar(a, "avancar", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "b" } });
    focar("b");
    m.render();
    expect(fx.compartilhado[H].cursor).toBe(1);
    clicar(m.render(), "voltar", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "c" } });
  });

  it("focar outro depois de voltar corta o avançar; terminal fechado é pulado", async () => {
    vivos("a", "c", "d");
    fx.compartilhado[H] = { v: 1, lista: ["a", "b", "c"], cursor: 0 };
    focar("a");
    barraEscondida();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.voltar"); // b fechou: vai a c
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "c" } });
    focar("c");
    m.render();
    focar("d");
    const a = m.render();
    expect(fx.compartilhado[H]).toEqual({ v: 1, lista: ["d", "c"], cursor: 0 });
    expect(estilo(achar(a, "avancar"), "opacity")).toBe(0.35);
    const antes = fx.chamadas.run.length;
    await tecla(m, "topo.avancar");
    expect(fx.chamadas.run).toHaveLength(antes);
  });

  it("ctrl-tab e ctrl-shift-tab abrem o seletor; nova-pasta abre o diálogo da pasta", async () => {
    fx.agentes = [{ address: "a", space: "s1", tab: "t1", status: "idle", program: zsh, title: "", pane_name: "", focused: false }];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.render();
    await tecla(m, "topo.trocar:1");
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "jsmd-herdr", kind: "dialog", width: 460, props: { view: "trocar", passo: 1 } });
    await tecla(m, "topo.trocar:-1");
    expect(fx.overlays.at(-1).props.passo).toBe(-1);
    await tecla(m, "topo.nova-pasta");
    expect(fx.overlays.at(-1)).toMatchObject({ kind: "dialog", props: { view: "pasta", pasta: null } });
  });
});

describe("topo: o botão do escritório (M6-e)", () => {
  const comEscritorio = () => usarPlugins(TODOS, ["jsmd-herdr-editor", "jsmd-herdr-escritorio"]);
  afterEach(() => usarPlugins(TODOS));
  const centroEm = (ativo: string) => definirLayout({ id: "root", children: [{ id: "centro", type: "stack", active: ativo, children: [{ id: "main" }, { id: "geral" }, { id: "escritorio" }] }] });

  it("sem o mod instalado (fora do MODS do índice), nenhum botão nem elemento dele", () => {
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(() => achar(a, "alternar-escritorio")).toThrow();
    expect(JSON.stringify(a)).not.toMatch(/escritorio/);
  });

  it("revisão 3: instalado mas sem o bloco no centro do layout, nenhum botão; a dica só traz a tecla que o keys() tem", () => {
    comEscritorio();
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    definirLayout({ id: "root", children: [{ id: "centro", type: "stack", active: "main", children: [{ id: "main" }, { id: "geral" }] }] });
    expect(() => achar(m.render(), "alternar-escritorio")).toThrow();
    centroEm("main");
    expect(estilo(achar(m.render(), "alternar-escritorio"), "tooltip")).toBe("Abrir ou fechar o escritório");
    fx.teclas = [{ section: "layout:jsmd-herdr-mod", keys: "ctrl-alt-p", action: "jsmd-herdr.topo.centro:escritorio" }];
    expect(estilo(achar(m.render(), "alternar-escritorio"), "tooltip")).toBe("Abrir ou fechar o escritório (ctrl-alt-p)");
  });

  it("instalado: o botão vem com os adicionais (antes do separador), com dica e tecla, e alterna o centro", () => {
    comEscritorio();
    fx.teclas = [{ section: "layout:jsmd-herdr-mod", keys: "ctrl-alt-o", action: "jsmd-herdr.topo.centro:escritorio" }];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    centroEm("main");
    let a = m.render();
    const ferramentas = achar(a, "ferramentas").filhos.map((f: any) => f.elId);
    expect(ferramentas.indexOf("alternar-escritorio")).toBe(ferramentas.indexOf("separador-ferramentas") - 1);
    expect(estilo(achar(a, "alternar-escritorio"), "tooltip")).toBe("Abrir ou fechar o escritório (ctrl-alt-o)");
    centroEm("main");
    clicar(m.render(), "alternar-escritorio", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "escritorio" } });
    centroEm("escritorio");
    a = m.render();
    expect(estilo(achar(a, "alternar-escritorio"), "bg")).toBe(fx.tema.selected);
    clicar(a, "alternar-escritorio", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
  });

  it("a tecla (topo.centro:<id>) alterna o centro só para um filho que existe na pilha", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    centroEm("main");
    m.vista.vista.comando({ acao: "centro", arg: "escritorio" });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "escritorio" } });
    centroEm("escritorio");
    m.vista.vista.comando({ acao: "centro", arg: "escritorio" });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
    const n = fx.chamadas.run.length;
    m.vista.vista.comando({ acao: "centro", arg: "naoexiste" });
    expect(fx.chamadas.run.length).toBe(n);
  });
});

describe("topo: o botão de um plugin de pasta própria nas ferramentas (ajustes de 2026-12-05; o painel do skillshare)", () => {
  // O núcleo não cita o mod de fora: tudo vem do índice (MODS e BOTOES) e do layout.
  const BOTAO = { mod: "fora", coluna: "fora-panel", icone: "mods/fora/mark.svg", dica: "Painel de fora: abre ou fecha a coluna" };
  const comFora = () => usarPlugins(TODOS, ["jsmd-herdr-editor", "fora"], [BOTAO]);
  afterEach(() => usarPlugins(TODOS));
  const corpoCom = (lado: any[]) => definirLayout({ id: "root", children: [{ id: "work-body", type: "row", children: [
    { id: "centro", type: "stack", active: "main", children: [{ id: "main" }] }, { id: "painel", type: "column", children: [] }, ...lado,
  ] }] });
  const coluna = (hidden: boolean) => ({ id: "fora-panel", type: "column", hidden, children: [{ id: "fora", type: "block" }] });

  it("ferramentas: os adicionais, o separador, e as do mod (visão geral, plugins, mostrar/esconder o painel)", () => {
    usarPlugins(TODOS, ["jsmd-herdr-editor", "jsmd-herdr-escritorio", "fora"], [BOTAO]);
    definirLayout({ id: "root", children: [{ id: "work-body", type: "row", children: [
      { id: "centro", type: "stack", active: "main", children: [{ id: "main" }, { id: "geral" }, { id: "escritorio" }] }, { id: "painel", type: "column", children: [] }, coluna(true),
    ] }] });
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(achar(a, "ferramentas").filhos.map((f: any) => f.elId)).toEqual(["lado-fora-panel", "alternar-escritorio", "separador-ferramentas", "alternar-geral", "plugins", "alternar-painel"]);
    expect(estilo(achar(a, "separador-ferramentas"), "w")).toBe(1);
  });

  it("sem o mod no índice, ou sem a coluna no lado do layout, nenhum botão", () => {
    corpoCom([coluna(true)]);
    expect(() => achar(montar(JsmdHerdr, { props: { view: "topo" } }).render(), "lado-fora-panel")).toThrow();
    usarPlugins(TODOS, ["jsmd-herdr-editor"], [BOTAO]); // botão sem o mod instalado: fora
    expect(() => achar(montar(JsmdHerdr, { props: { view: "topo" } }).render(), "lado-fora-panel")).toThrow();
    comFora();
    corpoCom([]);
    expect(() => achar(montar(JsmdHerdr, { props: { view: "topo" } }).render(), "lado-fora-panel")).toThrow();
  });

  it("instalado: o ícone do mod e a dica, primeiro dos adicionais; o clique alterna a coluna; aceso com ela à mostra", () => {
    comFora();
    corpoCom([coluna(true)]);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    let a = m.render();
    const ferramentas = achar(a, "ferramentas").filhos.map((f: any) => f.elId);
    expect(ferramentas[0]).toBe("lado-fora-panel");
    expect(ferramentas).toContain("separador-ferramentas");
    const b = achar(a, "lado-fora-panel");
    expect(estilo(b, "tooltip")).toBe("Painel de fora: abre ou fecha a coluna");
    expect(todos(b).filter((e: any) => e.tipo === "image").map((e: any) => e.arg)).toEqual(["mods/fora/mark.svg"]);
    expect(estilo(b, "bg")).toBeUndefined();
    clicar(a, "lado-fora-panel", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.toggle", args: { id: "fora-panel" } });
    corpoCom([coluna(false)]);
    a = m.render();
    expect(estilo(achar(a, "lado-fora-panel"), "bg")).toBe(fx.tema.selected);
  });

  it("revisão 2: com o botão antigo do mesmo mod ainda no layout (editado à mão, fora da área de trabalho), o nosso não aparece", () => {
    comFora();
    const corpo = { id: "work-body", type: "row", children: [{ id: "centro", type: "stack", children: [{ id: "main" }] }, { id: "painel", type: "column", children: [] }, coluna(true)] };
    definirLayout({ id: "root", children: [{ id: "topo-linha", type: "row", children: [{ id: "fora-toggle", type: "block", content: { mod: "fora", props: { role: "toggle" } } }, { id: "topo" }] }, corpo] });
    expect(() => achar(montar(JsmdHerdr, { props: { view: "topo" } }).render(), "lado-fora-panel")).toThrow();
    // o bloco do mod dentro da área de trabalho (o painel deles na coluna) não conta
    definirLayout({ id: "root", children: [{ id: "topo" }, corpo] });
    expect(achar(montar(JsmdHerdr, { props: { view: "topo" } }).render(), "lado-fora-panel")).toBeTruthy();
  });

  it("a ação topo.lado:<id> só alterna uma coluna do lado que existe (nem o centro, nem o painel, nem outro nó)", () => {
    corpoCom([coluna(true)]);
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    m.vista.vista.comando({ acao: "lado", arg: "fora-panel" });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.toggle", args: { id: "fora-panel" } });
    const n = fx.chamadas.run.length;
    for (const arg of ["centro", "painel", "main", "sidebar", "naoexiste", ""]) m.vista.vista.comando({ acao: "lado", arg });
    expect(fx.chamadas.run.length).toBe(n);
  });
});
