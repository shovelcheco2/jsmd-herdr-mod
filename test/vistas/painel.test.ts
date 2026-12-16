import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, apertar, clicar, estilo, passar, soltar, texto } from "../calco/gpui-kit.js";
import { definirLayout, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { JANELAS } from "../../mod/jsmd-herdr/lib/janela.js";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import { TODOS } from "../plugins.ts";

const INSTALADAS = ["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"];
/** A ordem padrão da faixa (usuário, 2026-12-06), que não depende da ordem dos filhos do stack. */
const PADRAO = ["arquivos", "git", "worktrees", "branches", "portas", "epicos", "entrada", "contas"];
const abas = (a: any) => todos(achar(a, "janelas-abas")).filter((e) => /^janela-/.test(e.elId ?? "")).map((e) => e.elId.slice(7));

const painel = () => montar(JsmdHerdr, { props: { view: "painel" } });
const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);
const comJanelas = (active: string) =>
  definirLayout({ id: "root", children: [{ id: "work", children: [{ id: "painel", children: [{ id: "janelas", type: "stack", active, children: INSTALADAS.map((id) => ({ id })) }] }] }] });
const fundo = (a: any, id: string) => estilo(achar(a, `janela-${id}`), "bg");

beforeEach(() => {
  zerar();
  usarPlugins(TODOS);
});

describe("painel", () => {
  it("uma aba por janela do stack, na ordem padrão, cada uma com ícone e dica", () => {
    const a = painel().render();
    expect(abas(a)).toEqual(PADRAO);
    for (const j of JANELAS) {
      const el = achar(a, `janela-${j.id}`);
      expect(estilo(el, "tooltip")).toMatch(new RegExp(`^Mostrar ${j.nome} \\(ctrl-alt-\\d; arraste para reordenar\\)$`));
      expect(todos(el).some((e) => e.tipo === "svg" && e.arg.endsWith(`/${j.icone}.svg`))).toBe(true);
    }
  });

  it("a ativa vem do layout e é a única marcada, com o nome à mostra", () => {
    comJanelas("arquivos");
    const a = painel().render();
    expect(fundo(a, "arquivos")).toBe(fx.tema.selected);
    for (const j of JANELAS.filter((x) => x.id !== "arquivos")) expect(fundo(a, j.id)).toBeUndefined();
    expect(texto(achar(a, "janela-arquivos"))).toContain("Arquivos");
    expect(texto(achar(a, "janela-git"))).not.toContain("Git");
  });

  it("sem layout, a primeira; a janela mostrada não é lembrada em shared (o herdr lembra o filho do stack)", () => {
    expect(fundo(painel().render(), "arquivos")).toBe(fx.tema.selected);
    fx.compartilhado["jsmd-herdr.painel"] = { v: 1, janela: "portas" }; // a chave antiga não vale mais
    expect(fundo(painel().render(), "arquivos")).toBe(fx.tema.selected);
  });

  it("clicar troca a janela do stack, sem gravar nada", () => {
    const m = painel();
    clicar(m.render(), "janela-worktrees", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.select", args: { stack: "janelas", child: "worktrees" } }]);
    expect(fx.chamadas.setShared).toEqual([]);
  });

  it("a dica de cada aba cita a tecla dela: ctrl-alt-1 é Git, ctrl-alt-6 é Portas", () => {
    const a = painel().render();
    expect(estilo(achar(a, "janela-git"), "tooltip")).toBe("Mostrar Git (ctrl-alt-1; arraste para reordenar)");
    expect(estilo(achar(a, "janela-portas"), "tooltip")).toBe("Mostrar Portas (ctrl-alt-6; arraste para reordenar)");
  });

  it("sem o plugin fluxo, nem a aba Épicos nem rastro dela (G01b)", () => {
    usarPlugins([]);
    const a = painel().render();
    expect(todos(a).some((e) => e.elId === "janela-epicos")).toBe(false);
    expect(texto(a)).not.toContain("Épicos");
  });

  it("sem o plugin Portas, nem aba nem rastro dele (MP-b, Q5)", () => {
    usarPlugins([]);
    const a = painel().render();
    expect(todos(a).some((e) => e.elId === "janela-portas")).toBe(false);
    expect(texto(a)).not.toContain("Portas");
  });

  it("com layout, só as janelas que o stack tem (bloco fora do layout instalado não vira aba morta)", () => {
    definirLayout({ id: "root", children: [{ id: "janelas", type: "stack", active: "git", children: [{ id: "git" }, { id: "contas" }] }] });
    const a = painel().render();
    expect(todos(a).filter((e) => /^janela-/.test(e.elId ?? "")).map((e) => e.elId)).toEqual(["janela-git", "janela-contas"]);
  });

  it("a faixa não tem mais o botão de esconder (fica o do topo e a tecla)", () => {
    const a = painel().render();
    expect(todos(a).some((e) => e.elId === "esconder-painel")).toBe(false);
  });

  it("os nomes novos: Agentes (era Contas) e Tickets (era Entrada)", () => {
    comJanelas("contas");
    expect(texto(achar(painel().render(), "janela-contas"))).toContain("Agentes");
    comJanelas("entrada");
    const a = painel().render();
    expect(texto(achar(a, "janela-entrada"))).toContain("Tickets");
    expect(estilo(achar(a, "janela-contas"), "tooltip")).toBe("Mostrar Agentes (ctrl-alt-5; arraste para reordenar)");
  });

  it("arrastar uma aba sobre outra reordena, com a linha onde vai cair, e grava a ordem", () => {
    const m = painel();
    const p0 = { position: { x: 2, y: 2 } };
    const p1 = { position: { x: 60, y: 2 } };
    const a = m.render();
    apertar(a, "janela-arquivos", m.cx, "left", p0);
    passar(a, "janela-worktrees", m.cx, p1);
    const durante = m.render();
    expect(estilo(achar(durante, "queda-janela-worktrees"), "w")).toBe(2);
    expect(estilo(achar(durante, "janela-arquivos"), "opacity")).toBe(0.45);
    soltar(durante, "janela-worktrees", m.cx, p1);
    expect(fx.compartilhado["jsmd-herdr.ordemJanelas"]).toEqual({ v: 1, ordem: ["git", "worktrees", "arquivos", "branches", "portas", "epicos", "entrada", "contas"] });
    expect(fx.chamadas.run).toEqual([]); // soltar não troca a janela mostrada
    expect(abas(m.render())).toEqual(["git", "worktrees", "arquivos", "branches", "portas", "epicos", "entrada", "contas"]);
  });

  it("tremor não é arrasto: abaixo do limiar, soltar não grava nada", () => {
    const m = painel();
    const a = m.render();
    apertar(a, "janela-arquivos", m.cx, "left", { position: { x: 2, y: 2 } });
    passar(a, "janela-git", m.cx, { position: { x: 3, y: 2 } });
    soltar(m.render(), "janela-git", m.cx, { position: { x: 3, y: 2 } });
    expect(fx.chamadas.setShared).toEqual([]);
  });

  it("a ordem gravada vale ao desenhar; janela que ela não cita vai para o fim", () => {
    fx.compartilhado["jsmd-herdr.ordemJanelas"] = { v: 1, ordem: ["contas", "git"] };
    expect(abas(painel().render())).toEqual(["contas", "git", "arquivos", "worktrees", "branches", "portas", "epicos", "entrada"]);
  });

  it("janela desligada some da faixa; Arquivos e Git ficam mesmo se citadas; o arrasto guarda as desligadas", () => {
    fx.compartilhado["jsmd-herdr.ordemJanelas"] = { v: 1, ordem: [], desligadas: ["portas", "git", "contas"] };
    const m = painel();
    const a = m.render();
    expect(abas(a)).toEqual(["arquivos", "git", "worktrees", "branches", "epicos", "entrada"]);
    apertar(a, "janela-arquivos", m.cx, "left", { position: { x: 2, y: 2 } });
    passar(a, "janela-worktrees", m.cx, { position: { x: 60, y: 2 } });
    soltar(m.render(), "janela-worktrees", m.cx, { position: { x: 60, y: 2 } });
    expect(fx.compartilhado["jsmd-herdr.ordemJanelas"]).toEqual({ v: 1, ordem: ["git", "worktrees", "arquivos", "branches", "epicos", "entrada"], desligadas: ["portas", "contas"] });
  });

  it("todo elemento clicável tem dica", () => {
    const sem = todos(painel().render()).filter((e) => e.tratadores.on_click && !e.estilos.some(([n]: string[]) => n === "tooltip"));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
});
