import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, entrar, sair, texto } from "../calco/gpui-kit.js";
import { definirLayout, definirProps, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { cena, espaco } from "./cena.ts";

const arvore = (hidden: boolean) => ({ id: "root", type: "row", children: [{ id: "borda", type: "block" }, { id: "sidebar", type: "column", ...(hidden ? { hidden: true } : {}), children: [] }] });
const borda = () => montar(JsmdHerdr, { props: { view: "borda" } });
const espiar = () => {
  definirProps({ view: "espiar", overlay: "ov9" });
  return montar(JsmdHerdr, { props: { view: "espiar", overlay: "ov9" } });
};

beforeEach(() => {
  zerar();
  cena();
});

describe("vigia dos limites", () => {
  it("o Espiar não arma a vigia de 5 min (só a barra do layout arma, HERDR-100)", () => {
    const m = espiar();
    expect(m.cx.timers.map((t: any) => t.ms)).not.toContain(300_000);
    expect(montar(JsmdHerdr, { props: { view: "barra" } }).cx.timers.map((t: any) => t.ms)).toContain(300_000);
  });
});

describe("faixa da borda", () => {
  it("com a barra escondida, o ponteiro entrando abre o overlay sem moldura, à esquerda, com a vista espiar", () => {
    definirLayout(arvore(true));
    const m = borda();
    entrar(m.render(), "borda", m.cx);
    expect(fx.overlays).toHaveLength(1);
    expect(fx.overlays[0]).toMatchObject({ mod: "jsmd-herdr", kind: "window", frame: "none", key: "jsmd-herdr-espiar", at: { x: 0, y: 0 }, props: { view: "espiar" } });
  });

  it("sair da faixa não abre nada", () => {
    definirLayout(arvore(true));
    const m = borda();
    sair(m.render(), "borda", m.cx);
    expect(fx.overlays).toHaveLength(0);
  });

  it("com a barra à mostra (ou sem layout), a faixa não faz nada", () => {
    for (const l of [arvore(false), null]) {
      definirLayout(l);
      const m = borda();
      entrar(m.render(), "borda", m.cx);
    }
    expect(fx.overlays).toHaveLength(0);
  });

  it("não usa timer", async () => {
    const m = borda();
    m.render();
    expect(m.cx.timers).toEqual([]);
  });
});

describe("espiar", () => {
  it("desenha a barra de verdade (espaços e rodapé) e o botão de fixar com dica", () => {
    const m = espiar();
    const a = m.render();
    expect(texto(a)).toContain("api");
    expect(achar(a, "logo-jsmd")).toBeTruthy(); // o cabeçalho da barra (ajustes de 2026-12-05)
    expect(achar(a, "voltar")).toBeTruthy();
    expect(achar(a, "fixar-barra").estilos.some(([n, d]: any) => n === "tooltip" && d === "Fixar a barra (ctrl-shift-b)")).toBe(true);
  });

  it("fecha o overlay quando o ponteiro sai, e só então", () => {
    const m = espiar();
    const a = m.render();
    entrar(a, "espiar", m.cx);
    expect(fx.fechados).toEqual([]);
    sair(a, "espiar", m.cx);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("um rodapé só: o fixar mora no cabeçalho da barra, e embaixo fica só a área de Notificações (quando há item)", () => {
    fx.agentes = [{ address: "t1", name: "c", space: "s1", tab: "a1", status: "blocked", program: { name: "Claude" } }];
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: Date.now() }], vistos: [] };
    const m = espiar();
    const a = m.render();
    const cartao = achar(a, "espiar-cartao");
    // o cartão é só a barra: nenhuma faixa de rodapé própria do espiar
    expect(cartao.filhos).toHaveLength(1);
    const barra = achar(a, "barra");
    const cabecalho = barra.filhos[0];
    expect(achar(cabecalho, "fixar-barra")).toBeTruthy();
    expect(achar(cabecalho, "logo-jsmd")).toBeTruthy();
  });

  it("fixar mostra a barra no layout e fecha o espiar", () => {
    const m = espiar();
    clicar(m.render(), "fixar-barra", m.cx);
    expect(fx.fechados).toEqual(["ov9"]);
    expect(fx.chamadas.run).toContainEqual({ nome: "layout.show", args: { id: "sidebar" } });
  });

  it("fecha quando outro espaço fica ativo", () => {
    const m = espiar();
    m.render();
    expect(fx.fechados).toEqual([]);
    fx.espacos = [espaco("s1", "api", { tabs: [] }), espaco("s2", "site", { active: true })];
    m.render();
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("desliza só com a mola nativa: um timer único de 16 ms, nenhum every", async () => {
    const m = espiar();
    const a = m.render();
    expect(achar(a, "espiar-cartao").estilos.some(([n]: any) => n === "spring")).toBe(false);
    await m.avancar(20);
    expect(achar(m.render(), "espiar-cartao").estilos.some(([n, p]: any) => n === "spring" && p === "left")).toBe(true);
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms < 1000)).toEqual([]);
  });
});
