// MP-b: a extensão do contrato (lib/plugins.js) para o plugin com tela (Q1, Q2): vistas, janelas do painel e o ponto
// de extensão da barra; os plugins de pasta própria no índice; e o layout instalado gerado a partir do layout base mais os blocos
// dos plugins (o herdr mostra erro num bloco de mod ausente e mexe sozinho no `link_handlers`: pesquisa 6.15).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicoDoLayout, gerarIndice, montarLayout, montarRegistro, validarBotoesDoPlugin, validarLayoutDoPlugin } from "../../mod/jsmd-herdr/lib/plugins.js";

class VistaX {
  render() {
    return null;
  }
}

const BASE = {
  id: "root", type: "row", toast: "jsmd-herdr",
  children: [
    { id: "centro", type: "stack", active: "main", children: [{ id: "main", type: "block" }, { id: "geral", type: "block" }] },
    { id: "janelas", type: "stack", active: "git", children: [{ id: "git", type: "block", content: { mod: "jsmd-herdr", props: { view: "git" } } }] },
  ],
};
const bloco = (id: string, mod = "jsmd-herdr", view = id) => ({ id, type: "block", content: { mod, props: { view } } });

describe("montarRegistro: vistas, janelas e barra", () => {
  it("um plugin com tela contribui a vista, a janela do painel (com tecla e posição) e os ganchos da barra", () => {
    const icone = () => null;
    const r = montarRegistro([{
      id: "portas", nome: "Portas",
      vistas: { portas: VistaX },
      janelas: [{ id: "portas", nome: "Portas", icone: "globe", vista: "portas", tecla: "ctrl-alt-6", posicao: 55 }],
      barra: { iconeDoAgente: icone },
    }]);
    expect(r.erros).toEqual([]);
    expect(r.vistas).toEqual({ portas: VistaX });
    expect(r.janelas).toEqual([{ id: "portas", nome: "Portas", icone: "globe", vista: "portas", tecla: "ctrl-alt-6", posicao: 55, plugin: "portas" }]);
    expect(r.barra.iconeDoAgente).toEqual([{ plugin: "portas", f: icone }]);
    expect(r.barra.botaoDoCabecalho).toEqual([]);
  });

  it("sem plugin: nenhuma vista, janela ou gancho, e nenhum plugin de pasta própria", () => {
    const r = montarRegistro([]);
    expect(r).toMatchObject({ vistas: {}, janelas: [], barra: { iconeDoAgente: [], botaoDoCabecalho: [] }, mods: [] });
  });

  it("vista que não é classe, nome reservado do núcleo, janela sem vista dela e id de janela repetido ficam fora, com o motivo", () => {
    const r = montarRegistro([
      { id: "a", vistas: { topo: VistaX, ok: VistaX, ruim: 3 }, janelas: [{ id: "ok", nome: "Ok", icone: "globe", vista: "ok" }, { id: "x", nome: "X", icone: "globe", vista: "nao-tem" }] },
      { id: "b", vistas: { ok: VistaX }, janelas: [{ id: "ok", nome: "Ok2", icone: "globe", vista: "ok" }] },
    ], { vistasDoNucleo: ["topo", "barra"], janelasDoNucleo: ["git"] });
    expect(Object.keys(r.vistas)).toEqual(["ok"]);
    expect(r.janelas.map((j: any) => [j.id, j.plugin])).toEqual([["ok", "a"]]);
    expect(r.erros.join("\n")).toMatch(/a: vista topo/);
    expect(r.erros.join("\n")).toMatch(/a: vista ruim/);
    expect(r.erros.join("\n")).toMatch(/a: janela x/);
    expect(r.erros.join("\n")).toMatch(/b: vista ok repetida/);
  });

  it("os plugins de pasta própria instalados vêm do índice (só nomes válidos, sem o próprio jsmd-herdr)", () => {
    expect(montarRegistro([], { mods: ["jsmd-herdr-editor", "jsmd-herdr", "X", "skillshare-mod"] }).mods).toEqual(["jsmd-herdr-editor", "skillshare-mod"]);
  });
});

describe("as vistas do núcleo", () => {
  it("VISTAS_DO_NUCLEO é a lista de main.js (um plugin não toma esses nomes), e a vista do plugin entra pelo registro", async () => {
    const { VISTAS, vistasInstaladas } = await import("../../mod/jsmd-herdr/main.js");
    const { VISTAS_DO_NUCLEO } = await import("../../mod/jsmd-herdr/lib/plugins.js");
    expect([...Object.keys(VISTAS), "desconhecida"].sort()).toEqual([...VISTAS_DO_NUCLEO].sort());
    expect(Object.keys(vistasInstaladas())).toContain("portas");
    expect(Object.keys(VISTAS)).not.toContain("portas");
  });
});

describe("gerarIndice com os plugins de pasta própria", () => {
  it("exporta PLUGINS (imports estáticos) e MODS (os nomes dos plugins de pasta própria instalados)", () => {
    const t = gerarIndice(["portas"], ["jsmd-herdr-editor"]);
    expect(t).toContain('import p_portas from "./portas/plugin.js";');
    expect(t).toContain("export const PLUGINS = [p_portas];");
    expect(t).toContain('export const MODS = ["jsmd-herdr-editor"];');
    expect(gerarIndice([])).toContain("export const MODS = [];");
  });
});

describe("montarLayout", () => {
  it("o layout base do repositório não tem o bloco Épicos; com o plugin fluxo, ele volta à pilha das janelas (G01b)", () => {
    const raiz = join(import.meta.dirname, "../..");
    const base = JSON.parse(readFileSync(join(raiz, "layouts/jsmd-herdr-mod.json"), "utf8"));
    const fluxo = JSON.parse(readFileSync(join(raiz, "mod/jsmd-herdr/plugins/fluxo/plugin.json"), "utf8"));
    const temEpicos = (l: unknown) => /"view":"epicos"/.test(JSON.stringify(l));
    expect(temEpicos(base)).toBe(false);
    expect(temEpicos(montarLayout(base, []))).toBe(false);
    const comFluxo = montarLayout(base, [fluxo]);
    expect(temEpicos(comFluxo)).toBe(true);
    // o bloco cai no fim da pilha "janelas", como estava no layout base antes de virar plugin
    const pilha = (n: any): any => (n?.id === "janelas" ? n : (n?.children ?? []).map(pilha).find(Boolean));
    expect(pilha(comFluxo).children.at(-1)).toEqual(fluxo.layout.janelas[0]);
  });

  it("sem plugin: o layout base igual, sem link_handlers", () => {
    const l = montarLayout(BASE, []);
    expect(l).toEqual(BASE);
    expect(l).not.toBe(BASE);
  });

  it("soma os blocos de cada plugin na pilha dele e os link_handlers, sem mexer no base", () => {
    const l = montarLayout(BASE, [
      { id: "portas", layout: { janelas: [bloco("portas")] } },
      { id: "editor", layout: { link_handlers: ["jsmd-herdr-editor"] } },
      { id: "escritorio", layout: { centro: [bloco("escritorio", "jsmd-herdr-escritorio", "sala")] } },
    ]);
    expect(l.children[1].children.map((c: any) => c.id)).toEqual(["git", "portas"]);
    expect(l.children[0].children.map((c: any) => c.id)).toEqual(["main", "geral", "escritorio"]);
    expect(l.link_handlers).toEqual(["jsmd-herdr-editor"]);
    expect(BASE.children[1].children).toHaveLength(1);
  });

  it("link_handlers de fora (que o herdr ou a pessoa puseram) ficam, depois dos nossos; os de plugin fora saem", () => {
    const l = montarLayout(BASE, [{ id: "editor", layout: { link_handlers: ["jsmd-herdr-editor"] } }], {
      linksAtuais: ["outro-mod", "jsmd-herdr-editor", "skillshare-mod"], linksDosPlugins: ["jsmd-herdr-editor", "skillshare-mod"],
    });
    expect(l.link_handlers).toEqual(["jsmd-herdr-editor", "outro-mod"]);
    expect(montarLayout(BASE, [], { linksAtuais: ["jsmd-herdr-editor"], linksDosPlugins: ["jsmd-herdr-editor"] }).link_handlers).toBeUndefined();
  });
});

describe("montarLayout: os encaixes de um plugin de pasta própria com painel próprio (M5, a receita do skillshare)", () => {
  // O pedaço do layout de verdade que importa: a barra de cima (`topo`) numa coluna e a área de trabalho (`work-body`).
  const BASE_M5 = {
    id: "root", type: "row", titlebar: "none",
    children: [
      { id: "work", type: "column", children: [
        { id: "topo", type: "block", size: { px: 44 }, window_drag: true, content: { mod: "jsmd-herdr", props: { view: "topo" } } },
        { id: "work-body", type: "row", children: [
          { id: "centro", type: "stack", active: "main", children: [{ id: "main", type: "block" }] },
          { id: "painel", type: "column", size: { px: 380 }, children: [{ id: "janelas", type: "stack", children: [bloco("git")] }] },
        ] },
      ] },
    ],
  };
  const TOGGLE = { id: "ss-toggle", type: "block", content: { mod: "ss", props: { role: "toggle", side: "left" } }, size: { px: 118 } };
  const COLUNA = { id: "ss-panel", type: "column", hidden: true, size: { px: 400 }, min: 380, max: 720, children: [{ id: "ss", type: "block", content: { mod: "ss" } }] };

  it("lado: a coluna entra depois do painel; a barra de cima fica a do base", () => {
    const l = montarLayout(BASE_M5, [{ id: "ss", layout: { lado: [COLUNA] } }]);
    const work = l.children[0];
    expect(work.children[0]).toEqual(BASE_M5.children[0].children[0]);
    expect(work.children[1].children.map((c: any) => c.id)).toEqual(["centro", "painel", "ss-panel"]);
    expect(work.children[1].children[2]).toEqual(COLUNA);
    expect(montarLayout(BASE_M5, [])).toEqual(BASE_M5);
  });

  it("o encaixe topo saiu (ajustes de 2026-12-05): o bloco de um registro antigo é ignorado, a barra de cima não vira linha", () => {
    const l = montarLayout(BASE_M5, [{ id: "ss", layout: { topo: [TOGGLE], lado: [COLUNA] } }]);
    expect(l.children[0].children[0]).toEqual(BASE_M5.children[0].children[0]);
    expect(JSON.stringify(l)).not.toContain("topo-linha");
    expect(JSON.stringify(l)).not.toContain("ss-toggle");
  });

  it("valida: topo é pilha desconhecida; lado aceita coluna com blocos do próprio mod, ids novos", () => {
    const ids = ["root", "work", "topo", "work-body", "centro", "main", "painel", "janelas", "git"];
    expect(validarLayoutDoPlugin({ lado: [COLUNA] }, { mod: "ss", ids })).toEqual([]);
    expect(validarLayoutDoPlugin({ topo: [TOGGLE] }, { mod: "ss", ids }).join("\n")).toMatch(/layout\.topo: pilha desconhecida/);
    const erros = validarLayoutDoPlugin({
      lado: [{ ...COLUNA, children: [{ id: "intruso", type: "block", content: { mod: "jsmd-herdr" } }] }, { ...COLUNA, id: "ss-panel-2", children: [{ id: "git", type: "block", content: { mod: "ss" } }] }],
    }, { mod: "ss", ids }).join("\n");
    expect(erros).toMatch(/intruso.*jsmd-herdr/);
    expect(erros).toMatch(/git.*já existe/);
  });
});

describe("o botão de um plugin de pasta própria nas ferramentas do topo (botoes, ajustes de 2026-12-05)", () => {
  const COLUNA = { id: "ss-panel", type: "column", hidden: true, children: [{ id: "ss", type: "block", content: { mod: "ss" } }] };
  const BOTAO = { coluna: "ss-panel", icone: "mark.svg", dica: "Painel do ss: abre ou fecha a coluna" };
  const m = (extra: any = {}) => ({ forma: "terceiro", mod: "ss", layout: { lado: [COLUNA] }, botoes: [BOTAO], ...extra });

  it("valida: um botão por coluna do lado do próprio plugin, ícone dentro da pasta do mod (SVG) e dica", () => {
    expect(validarBotoesDoPlugin(m())).toEqual([]);
    expect(validarBotoesDoPlugin({ forma: "plugin", mod: "x" })).toEqual([]);
    const erros = (botoes: any, extra: any = {}) => validarBotoesDoPlugin(m({ botoes, ...extra })).join("\n");
    expect(erros([{ ...BOTAO, coluna: "painel" }])).toMatch(/coluna/);
    expect(erros([{ ...BOTAO, icone: "../jsmd-herdr/icones/gear.svg" }])).toMatch(/ícone/);
    expect(erros([{ ...BOTAO, icone: "/etc/x.svg" }])).toMatch(/ícone/);
    expect(erros([{ ...BOTAO, icone: "mark.png" }])).toMatch(/ícone/);
    expect(erros([{ ...BOTAO, dica: "" }])).toMatch(/dica/);
    expect(erros([BOTAO, BOTAO])).toMatch(/repetid/);
    expect(erros("x")).toMatch(/lista/);
    expect(validarBotoesDoPlugin({ forma: "embutido", botoes: [BOTAO] }).join("\n")).toMatch(/plugin de pasta própria/);
  });

  it("o índice leva os botões dos plugins de pasta própria (sem nenhum, nem a linha); o registro só aceita botão de mod instalado", () => {
    const b = { mod: "ss", coluna: "ss-panel", icone: "mods/ss/mark.svg", dica: "Painel do ss" };
    expect(gerarIndice([], ["ss"])).not.toContain("BOTOES");
    expect(gerarIndice([], ["ss"], [b])).toContain(`export const BOTOES = ${JSON.stringify([b])};`);
    const r = montarRegistro([], {
      mods: ["ss"],
      botoes: [b, { ...b, mod: "outro" }, { ...b, icone: "mods/outro/mark.svg" }, { ...b, icone: "mods/ss/../jsmd-herdr/x.svg" }, { ...b, coluna: "X" }, null, { ...b, dica: 3 }],
    });
    expect(r.botoes).toEqual([b]);
    expect(montarRegistro([]).botoes).toEqual([]);
  });
});

describe("validarLayoutDoPlugin", () => {
  it("aceita bloco do jsmd-herdr (embutido) ou do mod do próprio plugin, e o link do próprio mod", () => {
    expect(validarLayoutDoPlugin({ janelas: [bloco("portas")] }, { mod: "jsmd-herdr", ids: ["git"] })).toEqual([]);
    expect(validarLayoutDoPlugin({ link_handlers: ["jsmd-herdr-editor"] }, { mod: "jsmd-herdr-editor", ids: [] })).toEqual([]);
  });

  it("recusa id que já existe, mod de outro, pilha desconhecida, link de outro mod e tipo que não é bloco", () => {
    const erros = validarLayoutDoPlugin({
      janelas: [bloco("git"), bloco("x", "outro-mod"), { id: "y", type: "row" }],
      lateral: [bloco("z")],
      link_handlers: ["jsmd-herdr"],
    }, { mod: "jsmd-herdr", ids: ["git"] });
    expect(erros.join("\n")).toMatch(/git/);
    expect(erros.join("\n")).toMatch(/outro-mod/);
    expect(erros.join("\n")).toMatch(/y/);
    expect(erros.join("\n")).toMatch(/lateral/);
    expect(erros.join("\n")).toMatch(/link_handlers/);
  });
});

describe("canonicoDoLayout", () => {
  it("ignora a ordem das chaves, o espaçamento e o link_handlers da raiz (o herdr regrava e acrescenta)", () => {
    const a = JSON.stringify({ id: "root", type: "row", children: [{ id: "x", type: "block" }] }, null, 2);
    const b = JSON.stringify({ children: [{ type: "block", id: "x" }], link_handlers: ["jsmd-herdr-editor"], type: "row", id: "root" });
    expect(canonicoDoLayout(a)).toBe(canonicoDoLayout(b));
    expect(canonicoDoLayout(JSON.stringify({ id: "root", children: [{ id: "y" }] }))).not.toBe(canonicoDoLayout(a));
    expect(canonicoDoLayout("{ quebrado")).toBeNull();
  });
});
