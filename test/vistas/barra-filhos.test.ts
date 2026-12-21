import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, entrar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { nomeComPrograma } from "../../mod/jsmd-herdr/lib/nome.js";
import { aba, espaco } from "./cena.ts";

const agente = (address: string, space: string, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: "t1", tab_index: 1, tab_name: "servidor", status: "idle", app: null,
  program: { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true },
  title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});

const terminal = (address: string, parent: string | null, extra: Record<string, unknown> = {}) => ({
  address, parent, state: "live", labels: {}, status: null, name: address, title: "",
  program: { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true },
  ...extra,
});

describe("chats filhos na barra", () => {
  beforeEach(() => {
    zerar();
    fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "servidor", { active: true })] })];
    fx.agentes = [agente("pai", "s1", { pane_name: "gestor" })];
    fx.terminais = [
      terminal("pai", null),
      terminal("filho", "pai", { labels: { "jsmd-herdr.papel": "relato" }, title: "relato um" }),
    ];
    fx.compartilhado["jsmd-herdr.filhos"] = { v: 1, promovidos: [], dobrados: [], comPainelNosso: [] };
  });

  it("filho aninhado com selo relato e dica com nome inteiro", () => {
    const a = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(achar(a, "filho-filho")).toBeTruthy();
    expect(texto(achar(a, "filho-filho"))).toContain("relato");
    const nomePai = "gestor";
    expect(estilo(achar(a, "filho-filho"), "tooltip")).toBe(`${nomeComPrograma("relato um", fx.terminais[1].program)} — focar este chat filho`);
    expect(estilo(achar(a, "dobrar-filhos-pai"), "tooltip")).toBe("Recolher chats filhos (1)");
    expect(estilo(achar(a, "agente-pai"), "pl")).toBe(8 + 28);
    expect(estilo(achar(a, "agente-pai"), "pr")).toBe(4); // com filhos
  });

  it("chevron dobra os filhos e mostra chip", () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    const antes = m.render();
    clicar(antes, "dobrar-filhos-pai", m.cx);
    const depois = m.render();
    expect(todos(depois).some((e: any) => e.elId === "filho-filho")).toBe(false);
    expect(achar(depois, "chip-filhos-pai")).toBeTruthy();
    expect(fx.compartilhado["jsmd-herdr.filhos"].dobrados).toEqual(["pai"]);
  });

  it("promover pelo botão: quem roda sem painel ganha aba no espaço do pai e fica anotado como painel nosso; o menu desfaz", async () => {
    const hcs: string[][] = [];
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "hc") hcs.push(args);
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    entrar(m.render(), "filho-filho", m.cx);
    clicar(m.render(), "promover-filho", m.cx);
    await m.assentar();
    // HERDR-115: a aba vai para o espaço do pai (s1) pelos rótulos, não para o espaço à frente pelo `terminal.keep`
    expect(hcs).toEqual([["label", "filho", "herdr.space=s1", expect.stringMatching(/^herdr\.tab=tbjh[a-z0-9]+$/)]]);
    expect(fx.chamadas.run.some((r: any) => r.nome === "terminal.keep")).toBe(false);
    expect(fx.compartilhado["jsmd-herdr.filhos"]).toMatchObject({ promovidos: ["filho"], comPainelNosso: ["filho"] });
    // sem a aba ainda, segue sob o pai, sem o botão de promover
    entrar(m.render(), "filho-filho", m.cx);
    expect(todos(m.render()).map((e: any) => e.elId)).not.toContain("promover-filho");
    // a aba chegou: vira linha de agente; voltar devolve ao segundo plano
    fx.agentes = [...fx.agentes, agente("filho", "s1", { title: "relato um" })];
    fx.paineis = [...(fx.paineis ?? []), { id: "p-filho", terminal: "filho", tab: "t1" }];
    const depois = m.render();
    expect(achar(depois, "agente-filho")).toBeTruthy();
    expect(todos(depois).some((e: any) => e.elId === "filho-filho")).toBe(false);
    const menu = montar(JsmdHerdr, { props: { view: "pasta", modo: "filho", filho: { address: "filho", nome: "relato um" }, nomePai: "gestor", promovido: true } });
    clicar(menu.render(), "voltar-filho", menu.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.park", args: { terminal: "filho" } });
    expect(fx.compartilhado["jsmd-herdr.filhos"]).toMatchObject({ promovidos: [], comPainelNosso: [] });
  });

  it("HERDR-115: com o foco em outro espaço, o filho promovido vai para o espaço do pai; pelo menu (que fecha antes) também", async () => {
    const hcs: string[][] = [];
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "hc") hcs.push(args);
      return { code: 0, stdout: "{}", stderr: "" };
    };
    fx.espacos = [
      espaco("s1", "api", { tabs: [aba("t1", "servidor", { active: true })] }),
      espaco("s2", "outra", { active: true, tabs: [aba("t2", "x", { active: true })] }),
    ];
    const menu = montar(JsmdHerdr, { props: { view: "pasta", modo: "filho", filho: { address: "filho", nome: "relato um" }, nomePai: "gestor", promovido: false } });
    clicar(menu.render(), "promover-filho", menu.cx);
    await menu.assentar();
    expect(hcs).toEqual([["label", "filho", "herdr.space=s1", expect.stringMatching(/^herdr\.tab=tbjh/)]]);
    expect(fx.compartilhado["jsmd-herdr.filhos"]).toMatchObject({ promovidos: ["filho"], comPainelNosso: ["filho"] });
    // a aba chegou: a barra lhe dá o nome do terminal
    const idDaAba = hcs[0][3].slice("herdr.tab=".length);
    fx.paineis = [{ id: "p-filho", terminal: "filho", tab: idDaAba }];
    montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(fx.chamadas.run).toContainEqual({ nome: "tab.rename", args: { id: idDaAba, name: "filho" } });
  });

  it("HERDR-115: o hc label falhando avisa, e o filho segue sob o pai marcado como promovido", async () => {
    fx.responder = (cmd: string) => (cmd === "hc" ? { code: 3, stdout: "", stderr: "no such terminal" } : { code: 0, stdout: "", stderr: "" });
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    entrar(m.render(), "filho-filho", m.cx);
    clicar(m.render(), "promover-filho", m.cx);
    await m.assentar();
    expect(fx.chamadas.notify.at(-1)).toMatchObject({ title: "Promover a chat principal", level: "error" });
    expect(fx.compartilhado["jsmd-herdr.filhos"].promovidos).toEqual(["filho"]);
    expect(achar(m.render(), "filho-filho")).toBeTruthy();
  });

  it("o filho em segundo plano que espera entra em Notificações dizendo de quem é, e o clique o espia", () => {
    fx.terminais = [terminal("pai", null), terminal("filho", "pai", { title: "relato um", status: "blocked", labels: { "jsmd-herdr.papel": "relato" } })];
    montar(JsmdHerdr, { props: { view: "topo" } }).render(); // quem reconcilia a fila é o topo
    expect(fx.compartilhado["jsmd-herdr.fila"].itens).toMatchObject([{ terminal: "filho", espaco: "s1", tipo: "bloqueio", fundo: true }]);
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    const a = m.render();
    expect(texto(achar(a, "precisa-filho"))).toContain("relato de servidor · api"); // o pai leva o nome da aba dele
    clicar(a, "precisa-filho", m.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.peek", args: { terminal: "filho" } });
  });

  it("agente sem filhos mantém a linha de antes (pr 6, gap 8)", () => {
    fx.terminais = [terminal("pai", null)];
    const linha = achar(montar(JsmdHerdr, { props: { view: "barra" } }).render(), "agente-pai");
    expect(estilo(linha, "pr")).toBe(6);
    expect(todos(linha).map((e: any) => e.elId).filter(Boolean)).not.toContain("dobrar-filhos-pai");
  });
});

describe("subagentes internos", () => {
  beforeEach(() => {
    zerar();
    fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "api", { active: true })] })];
    fx.agentes = [agente("pai", "s1")];
    fx.terminais = [terminal("pai", null, { records: {
      a1: { title: "leitura", state: "working" },
      a2: { title: "revisão", state: "done" },
    } })];
  });

  it("agrupa dois irmãos e abre a leitura no espaço do pai", () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    const tela = m.render();
    expect(texto(achar(tela, "chip-filhos-pai"))).toBe("2");
    expect(texto(achar(tela, "agent-tree-pai:a2"))).toContain("revisão");
    clicar(tela, "agent-tree-pai:a1", m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({
      nome: "tab.new", args: { space: "s1", mod: "jsmd-herdr", props: { helper: true, recordId: "a1", address: "pai" } },
    });
    clicar(tela, "dobrar-filhos-pai", m.cx);
    expect(todos(m.render()).some((e: { elId: string }) => e.elId === "agent-tree-pai:a1")).toBe(false);
  });

  it("mantém o pai do subagente ativo no filtro Trabalhando", () => {
    fx.compartilhado["jsmd-herdr.filtro"] = { ativo: true, ultimo: "trabalhando" };
    const tela = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(texto(achar(tela, "chip-filhos-pai"))).toBe("1");
    expect(texto(achar(tela, "agent-tree-pai:a1"))).toContain("leitura");
  });
});

it("identifica o Codex pelo relatório quando o estado é uma palavra", async () => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "api", { active: true })] })];
  fx.agentes = [agente("pai", "s1")];
  fx.terminais = [terminal("pai", null, { status: "working", report: { app: "codex" } })];
  const responder = fx.responder;
  fx.responder = (cmd: string, args: string[], opcoes: object) => {
    if (cmd !== "python3") return responder(cmd, args, opcoes);
    const [pai] = JSON.parse(args[2]);
    expect(pai.status.app).toBe("codex");
    return { code: 0, stdout: JSON.stringify({ pai: { children: [
      { id: "a1", title: "revisão", source: "codex", status: "working" },
    ] } }), stderr: "" };
  };
  const m = montar(JsmdHerdr, { props: { view: "barra" } });
  m.render();
  await m.assentar();
  expect(texto(achar(m.render(), "agent-tree-pai:a1"))).toContain("revisão");
});
