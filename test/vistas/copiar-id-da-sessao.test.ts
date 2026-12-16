// HERDR-125: o botão direito numa linha de agente oferece "Copiar ID da sessão", que acha o id como o "Arquivar sessão"
// (o do argv do terminal, ou o da lista de sessões casada pelo título) e o põe na área de transferência.
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, clicarDireito, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const programa = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const agente = (address: string, space: string, tab: string, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab, tab_index: 1, tab_name: tab, status: "idle", app: null, program: programa,
  title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});
const terminal = (argv: string[], extra = {}) => ({ address: "a1", state: "live", cwd: "/w/loja", argv, program: programa, name: null, title: "Um", parent: null, labels: {}, ...extra });
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const menu = (extra = {}) => ({
  props: { view: "pasta", modo: "agente", overlay: "ov-menu",
    agente: { address: "a1", nome: "Um", tab: "t1", espaco: "s1", folder: "/w/loja", machine: null, programa, estado: null, ...extra } },
});

describe("HERDR-125: copiar o ID da sessão pelo menu do agente", () => {
  beforeEach(() => {
    zerar();
    fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("t1", "um", { active: true })] })];
    fx.agentes = [agente("a1", "s1", "t1")];
  });

  it("o botão direito na linha do agente abre o menu, e o menu tem o item com dica", () => {
    const b = montar(JsmdHerdr, { props: { view: "barra" } });
    clicarDireito(b.render(), "agente-a1", b.cx);
    const aberto = fx.overlays.at(-1);
    expect(aberto?.props?.modo).toBe("agente");
    fx.terminais = [terminal(["claude"])];
    const m = montar(JsmdHerdr, { props: { ...aberto.props, overlay: "ov-menu" } });
    const a = m.render();
    expect(ids(a)).toContain("copiar-id");
    expect(texto(achar(a, "copiar-id"))).toBe("Copiar ID da sessão");
    expect(estilo(achar(a, "copiar-id"), "tooltip")).toBe("Copia o ID desta sessão para a área de transferência");
  });

  it("com o id no argv do terminal, copia na hora e fecha o menu", () => {
    fx.terminais = [terminal(["claude", "--resume", "abc-123"])];
    const m = montar(JsmdHerdr, menu());
    clicar(m.render(), "copiar-id", m.cx);
    expect(m.cx.areaDeTransferencia).toBe("abc-123");
    expect(fx.fechados).toEqual(["ov-menu"]);
    expect(fx.chamadas.exec).toEqual([]);
  });

  it("sem o id no argv, acha a sessão pelo título na lista do programa e copia", async () => {
    fx.terminais = [terminal(["claude"])];
    fx.responder = async () => ({ code: 0, stdout: JSON.stringify({ claude: [{ id: "s-um", titulo: "Um", quando: 2 }, { id: "s-dois", titulo: "Dois", quando: 1 }], codex: [] }), stderr: "" });
    const m = montar(JsmdHerdr, menu());
    clicar(m.render(), "copiar-id", m.cx);
    expect(texto(achar(m.render(), "copiar-id"))).toContain("Procurando…");
    await m.assentar();
    expect(m.cx.areaDeTransferencia).toBe("s-um");
    expect(fx.fechados).toEqual(["ov-menu"]);
    expect(fx.chamadas.run.some((c: any) => c.nome === "terminal.kill")).toBe(false);
  });

  it("com mais de uma candidata, a pessoa escolhe qual copiar, e nada se encerra", async () => {
    fx.terminais = [terminal(["claude"])];
    fx.responder = async () => ({ code: 0, stdout: JSON.stringify({ claude: [{ id: "s-a", titulo: "Um", quando: 2 }, { id: "s-b", titulo: "Um", quando: 1 }], codex: [] }), stderr: "" });
    const m = montar(JsmdHerdr, menu());
    clicar(m.render(), "copiar-id", m.cx);
    await m.assentar();
    const escolha = fx.overlays.at(-1);
    expect(escolha?.props?.modo).toBe("escolher-sessao");
    const e = montar(JsmdHerdr, { props: { ...escolha.props, overlay: "ov-escolha" } });
    const a = e.render();
    expect(texto(achar(a, "escolher-sessao"))).toContain("Qual sessão copiar?");
    expect(estilo(achar(a, "cand-1"), "tooltip")).toBe("Copiar o ID s-b");
    clicar(a, "cand-1", e.cx);
    expect(e.cx.areaDeTransferencia).toBe("s-b");
    expect(fx.fechados).toContain("ov-escolha");
    expect(fx.chamadas.run.some((c: any) => c.nome === "terminal.kill")).toBe(false);
    expect(fx.compartilhado["jsmd-herdr.arquivadas"]).toBeUndefined();
  });

  it("sem histórico salvo, diz por quê no próprio menu e não copia nada", async () => {
    fx.terminais = [terminal(["claude"])];
    fx.responder = async () => ({ code: 0, stdout: JSON.stringify({ claude: [], codex: [] }), stderr: "" });
    const m = montar(JsmdHerdr, menu());
    clicar(m.render(), "copiar-id", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "erro-copiar-id"))).toBe("Sem histórico salvo desta sessão para copiar o ID.");
    expect(m.cx.areaDeTransferencia).toBeUndefined();
    expect(fx.fechados).toEqual([]);
  });

  it("programa sem sessão (um shell) deixa o item apagado, com a dica dizendo por quê", () => {
    const shell = { ...programa, key: "bash", name: "bash", agent: false };
    fx.terminais = [terminal(["bash"], { program: shell })];
    const m = montar(JsmdHerdr, menu({ programa: shell }));
    const item = achar(m.render(), "copiar-id");
    expect(item.tratadores.on_click).toBeUndefined();
    expect(estilo(item, "tooltip")).toBe("Disponível só para sessões locais de Claude Code ou Codex");
  });

  it("o Remote Control não tem sessão com histórico: o menu dele não oferece o item", () => {
    const m = montar(JsmdHerdr, menu({ remoto: true }));
    expect(ids(m.render())).not.toContain("copiar-id");
  });
});
