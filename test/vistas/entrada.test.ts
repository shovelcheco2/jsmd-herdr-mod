import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { botaoDeTexto } from "../../mod/jsmd-herdr/vistas/ui.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { comandar, dispararVigia, fx, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { acrescentar, normalizar, serializar } from "../../mod/jsmd-herdr/lib/entrada.js";
import { TODOS } from "../plugins.ts";
import { espaco } from "./cena.ts";
import { readFileSync } from "node:fs";

const CASA = "/casa/.config/herdr-app";
const DIR = `${CASA}/data/jsmd-herdr-mod/entrada`;
const ARQ = (id: string) => `${DIR}/${id}.json`;
const pasta = (id: string, nome: string, caminho: string) => ({ id, nome, cor: "ansi4", regras: [{ tipo: "caminho", caminho, maquina: null }] });
const guardar = (id: string, lista: [string, string, number][]) => {
  let e = normalizar(null);
  for (const [i, t, c] of lista) e = acrescentar(e, t, { id: i, agora: c });
  fx.arquivos[ARQ(id)] = serializar(e);
};
const itens = (id: string) => JSON.parse(fx.arquivos[ARQ(id)]).itens;
const ticketsChamados = () => fx.chamadas.exec.filter((e: any) => e.args?.[0]?.endsWith("plugins/fluxo/tickets.mjs")).map((e: any) => e.args.slice(1));
let epicos: any[];
let aoCriarTicket: (() => void) | null;
const montadas: any[] = [];
const abrir = async () => {
  const m = montar(JsmdHerdr, { props: { view: "entrada" } });
  montadas.push(m);
  m.render();
  await m.assentar();
  return m;
};
const ids = (a: any, p: string) => todos(a).map((e: any) => e.elId).filter((i: any) => typeof i === "string" && i.startsWith(p));

beforeEach(() => {
  zerar();
  epicos = [{ id: "ep-1", titulo: "Site novo", pasta: "p-web", tickets: [] }];
  aoCriarTicket = null;
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api" }), espaco("s2", "cli", { index: 2, folder: "/f/cli" })];
  fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, pastas: [pasta("p-web", "Web", "/w"), pasta("p-ferr", "Ferramentas", "/f")], atribuicoes: {}, migrados: [] };
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-web", ultimo: {} };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd !== "node") return { code: 0, stdout: "", stderr: "" };
    const sub = args[1];
    const ok = (o: any) => ({ code: 0, stdout: JSON.stringify(o), stderr: "" });
    if (sub === "listar") return ok({ ok: true, epicos });
    if (sub === "epico-novo") {
      epicos.push({ id: "ep-novo", titulo: args[args.indexOf("--titulo") + 1], pasta: "p-web", tickets: [] });
      return ok({ epico: { id: "ep-novo" } });
    }
    if (sub === "ticket-novo") {
      aoCriarTicket?.();
      return ok({ epico: args[args.indexOf("--epico") + 1], ticket: { id: "T-7" } });
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  guardar("p-web", [["a", "primeiro item da web", 1000], ["b", "segundo item\ncom duas linhas", 5000]]);
  guardar("p-ferr", [["f", "item das ferramentas", 3000]]);
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-web", ultimo: {} };
});
afterEach(async () => {
  for (const m of montadas.splice(0)) await m.fechar();
});

describe("entrada: o que aparece", () => {
  it("só a pasta em foco: não lê nem mostra o arquivo das outras", async () => {
    const m = await abrir();
    const a = m.ultimo();
    expect(texto(a)).toContain("primeiro item da web");
    expect(texto(a)).not.toContain("item das ferramentas");
    const lidos = fx.chamadas.readTextFile.map((c: any) => c.caminho).filter((c: string) => c.startsWith(DIR));
    expect(lidos).toEqual([ARQ("p-web")]);
  });

  it("mais novo em cima, com idade", async () => {
    const m = await abrir();
    expect(ids(m.ultimo(), "item-")).toEqual(["item-p-web-b", "item-p-web-a"]);
    expect(texto(achar(m.ultimo(), "item-p-web-a"))).toMatch(/\d+ (sem|d|h|min)|agora/);
  });

  it("em Todas, agrupa por pasta (e lê os arquivos de todas)", async () => {
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    const m = await abrir();
    const a = m.ultimo();
    expect(ids(a, "entrada-pasta-")).toEqual(["entrada-pasta-p-web", "entrada-pasta-p-ferr"]);
    expect(texto(a)).toContain("item das ferramentas");
  });

  it("trocar de escopo lê o arquivo da nova pasta", async () => {
    const m = await abrir();
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-ferr", ultimo: {} };
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("item das ferramentas");
    expect(texto(m.ultimo())).not.toContain("primeiro item da web");
  });

  it("sem itens mostra como anotar", async () => {
    fx.arquivos = {};
    const m = await abrir();
    expect(texto(m.ultimo())).toContain("ctrl-alt-e");
  });

  it("a cara é a própria (bandeja), sem monograma nem ícone de programa", async () => {
    const m = await abrir();
    const c = achar(m.ultimo(), "item-p-web-a");
    expect(todos(c).some((e: any) => e.tipo === "svg" && e.arg.endsWith("/bandeja.svg"))).toBe(true);
    expect(todos(c).some((e: any) => e.tipo === "image")).toBe(false);
  });

  it("toda coisa clicável tem dica, também na tela de virar ticket", async () => {
    const m = await abrir();
    const sem = (a: any) => todos(a).filter((e: any) => (e.tratadores.on_click || e.tratadores.on_mouse_down_left) && !e.estilos.some(([n, v]: any[]) => n === "tooltip" && v)).map((e: any) => e.elId);
    expect(sem(m.ultimo())).toEqual([]);
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    expect(sem(m.render())).toEqual([]);
  });
});

describe("entrada: vigia e leitura", () => {
  it("vigia a pasta entrada/ e a captura de outra cópia aparece na hora", async () => {
    const m = await abrir();
    expect(vigiasPendentes()).toEqual([DIR]);
    guardar("p-web", [["a", "primeiro item da web", 1000], ["n", "capturado em outra cópia", 9000]]);
    dispararVigia(DIR, [ARQ("p-web")]);
    await m.assentar();
    expect(texto(m.ultimo())).toContain("capturado em outra cópia");
  });

  it("mudança em arquivo de outra pasta não custa leitura", async () => {
    const m = await abrir();
    const antes = fx.chamadas.readTextFile.length;
    dispararVigia(DIR, [ARQ("p-ferr")]);
    await m.assentar();
    expect(fx.chamadas.readTextFile.length).toBe(antes);
  });

  it("parada: nenhuma leitura entre os desenhos; escondida, solta a vigia", async () => {
    const m = await abrir();
    const antes = fx.chamadas.readTextFile.length;
    await m.avancar(60_000);
    expect(fx.chamadas.readTextFile.length).toBe(antes);
    m.esconder();
    await m.avancar(90_000);
    expect(vigiasPendentes()).toEqual([]);
    expect(fx.chamadas.readTextFile.length).toBe(antes);
  });
});

describe("entrada: editar e apagar", () => {
  it("editar grava o texto novo com o texto lido como esperado", async () => {
    const m = await abrir();
    const antes = fx.arquivos[ARQ("p-web")];
    clicar(m.ultimo(), "editar-p-web-a", m.cx);
    const campo = m.vista.vista.edicao.campo;
    expect(campo.valor).toBe("primeiro item da web");
    campo.digitar("primeiro, corrigido", m.cx);
    clicar(m.render(), "salvar-p-web-a", m.cx);
    await m.assentar();
    expect(itens("p-web").find((i: any) => i.id === "a").texto).toBe("primeiro, corrigido");
    expect(fx.chamadas.writeTextFile.at(-1).esperado).toBe(antes);
    expect(texto(m.render())).toContain("primeiro, corrigido");
  });

  it("apagar abre a confirmação e só o comando confirmado apaga", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "apagar-p-web-a", m.cx);
    expect(fx.overlays).toHaveLength(1);
    expect(fx.overlays[0].props.view).toBe("confirmar");
    expect(fx.overlays[0].props.acao).toBe("jsmd-herdr.entrada.apagar:p-web|a");
    expect(itens("p-web")).toHaveLength(2);
    comandar("entrada.apagar:p-web|a");
    await m.assentar();
    expect(itens("p-web").map((i: any) => i.id)).toEqual(["b"]);
    expect(texto(m.ultimo())).not.toContain("primeiro item da web");
  });

  it("arquivo mudado por fora durante a edição: relê e não perde o que o outro gravou", async () => {
    const m = await abrir();
    fx.conferirEsperado = true;
    const lerOriginal = fx.responderLeitura;
    let primeira = true;
    fx.responderLeitura = (c: string) => {
      const v = fx.arquivos[c] ?? null;
      if (primeira && c === ARQ("p-web")) {
        primeira = false;
        // a leitura devolve o que havia; logo depois outra cópia grava
        const velho = v;
        queueMicrotask(() => guardar("p-web", [["a", "primeiro item da web", 1000], ["b", "segundo item\ncom duas linhas", 5000], ["o", "de fora", 6000]]));
        return velho;
      }
      return lerOriginal ? lerOriginal(c) : v;
    };
    comandar("entrada.apagar:p-web|a");
    await m.assentar();
    expect(itens("p-web").map((i: any) => i.id).sort()).toEqual(["b", "o"]);
  });
});

describe("entrada: vigia caída", () => {
  it("modo manual (a vigia caiu depois): o aviso e o botão Reler, que relê", async () => {
    const { recusarVigia } = await import("../calco/herdr.js");
    const m = await abrir();
    expect(() => achar(m.render(), "entrada-manual")).toThrow();
    recusarVigia(DIR);
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "entrada-manual"))).toContain("não está sendo vigiada");
    const antes = fx.chamadas.readTextFile.length;
    clicar(a, "entrada-manual-reler", m.cx);
    await m.assentar();
    expect(fx.chamadas.readTextFile.length).toBeGreaterThan(antes);
  });
});

describe("entrada: virar ticket", () => {
  it("Virar ticket só mostra o texto inteiro e os épicos: nenhum ticket-novo antes da confirmação", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-b", m.cx);
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "promocao-texto"))).toBe("segundo item\ncom duas linhas");
    expect(texto(a)).toContain("Site novo");
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(ticketsChamados()[0]).toEqual(expect.arrayContaining(["--pasta", "p-web"]));
    expect(itens("p-web").some((i: any) => i.promovido)).toBe(false);
    clicar(a, "promocao-cancelar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(texto(m.render())).toContain("primeiro item da web");
  });

  it("confirmar cria o ticket com a descrição num arquivo temporário e marca o item promovido", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-b", m.cx);
    await m.assentar();
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    const t = ticketsChamados().find((c: string[]) => c[0] === "ticket-novo")!;
    expect(t).toEqual(expect.arrayContaining(["--epico", "ep-1", "--origem", "entrada", "--titulo", "segundo item"]));
    const tmp = t[t.indexOf("--descricao-arquivo") + 1];
    expect(tmp).toMatch(new RegExp(`^${CASA}/data/jsmd-herdr-mod/tmp/descricao-.+\\.md$`));
    expect(fx.arquivos[tmp]).toBe("segundo item\ncom duas linhas\n");
    // o temporário é apagado depois do ticket-novo (pelo mesmo novoTicket da janela Épicos)
    const rm = fx.chamadas.exec.find((e: any) => e.comando === "rm");
    expect(rm?.args).toEqual(["-f", "--", tmp]);
    expect(fx.chamadas.exec.indexOf(rm)).toBeGreaterThan(fx.chamadas.exec.findIndex((e: any) => e.args?.[1] === "ticket-novo"));
    expect(itens("p-web").find((i: any) => i.id === "b").promovido).toMatchObject({ epico: "ep-1", ticket: "T-7" });
    const a = m.render();
    expect(texto(a)).toContain("segundo item");
    const c = achar(a, "item-p-web-b");
    expect(texto(achar(a, "ver-p-web-b"))).toBe("ver no épico");
    expect(todos(c).some((e: any) => e.estilos.some(([n]: any) => n === "line_through"))).toBe(true);
    expect(ids(a, "editar-")).toEqual(["editar-p-web-a"]);
    clicar(a, "ver-p-web-b", m.cx);
    expect(fx.chamadas.run.map((r: any) => r.nome)).toEqual(["layout.show", "layout.select"]);
    expect(fx.chamadas.run[1].args).toEqual({ stack: "janelas", child: "epicos" });
  });

  it("sem épico na pasta, oferece criar um (epico-novo) e só então o ticket", async () => {
    epicos = [];
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    let a = m.render();
    expect(texto(a)).toContain("Criar um épico");
    // sem título do épico, não cria nada
    clicar(a, "promocao-criar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(texto(m.render())).toContain("Dê um título ao épico");
    m.vista.vista.telaDePlugin.estado.titulo.digitar("Onboarding", m.cx);
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar", "epico-novo", "ticket-novo"]);
    expect(ticketsChamados()[1]).toEqual(expect.arrayContaining(["--pasta", "p-web", "--titulo", "Onboarding"]));
    expect(ticketsChamados()[2]).toEqual(expect.arrayContaining(["--epico", "ep-novo"]));
    expect(itens("p-web").find((i: any) => i.id === "a").promovido.epico).toBe("ep-novo");
  });

  it("erro do programa de tickets não marca o item e mostra o motivo", async () => {
    const m = await abrir();
    const base = fx.responder;
    fx.responder = (c: string, a: string[]) => (a?.[1] === "ticket-novo" ? { code: 1, stdout: JSON.stringify({ ok: false, erro: "épico trancado" }), stderr: "" } : base(c, a));
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    expect(texto(m.render())).toContain("épico trancado");
    expect(itens("p-web").some((i: any) => i.promovido)).toBe(false);
  });

  it("item fora de pasta não vira ticket (botão apagado)", async () => {
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    guardar("fora", [["z", "solto por aí", 100]]);
    const m = await abrir();
    const b = achar(m.ultimo(), "virar-fora-z");
    expect(estilo(b, "tooltip")).toContain("fora de pasta");
    expect(b.tratadores.on_click).toBeUndefined();
  });

  it("o código só cria ticket dentro da confirmação, pelas funções do gestor-do-mod.js do plugin (sem duplicar o programa)", () => {
    const fonte = readFileSync("mod/jsmd-herdr/plugins/fluxo/entrada-acoes.js", "utf8");
    expect(fonte).not.toMatch(/\[\s*"(ticket-novo|epico-novo)"/);
    expect(fonte.match(/novoTicket\(/g)).toHaveLength(1);
    expect(fonte.indexOf("novoTicket(")).toBeGreaterThan(fonte.indexOf("function confirmarPromocao("));
    // o núcleo não sabe de épico nem de ticket: a promoção inteira é do plugin
    const nucleo = readFileSync("mod/jsmd-herdr/vistas/entrada.js", "utf8");
    expect(nucleo).not.toMatch(/gestor-do-mod|tickets-do-mod|novoTicket|novoEpico|promocao/);
  });

  it("o clique não espera: gravar e promover correm numa tarefa (o cx do clique morre no primeiro await)", () => {
    const fonte = readFileSync("mod/jsmd-herdr/vistas/entrada.js", "utf8");
    expect(fonte).not.toMatch(/async (aplicar|salvarEdicao)\(/);
    expect(readFileSync("mod/jsmd-herdr/plugins/fluxo/entrada-acoes.js", "utf8")).not.toMatch(/async function (confirmarPromocao|comecarPromocao)\(/);
  });
});

describe("entrada: ações de plugin (entrada.acoes)", () => {
  afterEach(() => { usarPlugins(TODOS); });

  it("insere no rodapé do cartão elemento único, lista de elementos e ignora null; passa pasta, chave, cx, recarregar e avisar", async () => {
    const chamadas: { pasta: any; chave: any; itemId: string; temCx: boolean }[] = [];
    const f1 = vi.fn((t: any, item: any, ctx: any) => {
      chamadas.push({ pasta: ctx.pasta, chave: ctx.chave, itemId: item.id, temCx: Boolean(ctx.cx) });
      if (item.id !== "a") return null;
      return botaoDeTexto(t, {
        id: `sonda-um-${ctx.chave}-${item.id}`, rotulo: "Ação 1", dica: "Primeira ação",
        aoClicar: () => ctx.avisar(`aviso de ${item.id}`),
      });
    });
    const f2 = vi.fn((t: any, item: any, ctx: any) => [
      botaoDeTexto(t, {
        id: `sonda-l1-${ctx.chave}-${item.id}`, rotulo: "Lista 1", dica: "Item 1 da lista",
        aoClicar: () => ctx.recarregar(),
      }),
      null,
      botaoDeTexto(t, {
        id: `sonda-l2-${ctx.chave}-${item.id}`, rotulo: "Lista 2", dica: "Item 2 da lista",
        aoClicar: () => {},
      }),
    ]);
    const f3 = vi.fn(() => null);
    usarPlugins([...TODOS, { id: "sonda", entrada: { acoes: [f1, f2, f3] } }]);

    const m = await abrir();
    const a = m.ultimo();
    expect(chamadas.some((c) => c.pasta === "p-web" && c.chave === "p-web" && c.itemId === "a" && c.temCx)).toBe(true);
    const rodapeA = achar(a, "item-p-web-a").filhos[1];
    expect(rodapeA.filhos.map((f: any) => f.elId).filter(Boolean)).toEqual([
      "editar-p-web-a", "apagar-p-web-a", "virar-p-web-a",
      "sonda-um-p-web-a", "sonda-l1-p-web-a", "sonda-l2-p-web-a",
    ]);
    const rodapeB = achar(a, "item-p-web-b").filhos[1];
    expect(rodapeB.filhos.map((f: any) => f.elId).filter(Boolean)).toEqual([
      "editar-p-web-b", "apagar-p-web-b", "virar-p-web-b",
      "sonda-l1-p-web-b", "sonda-l2-p-web-b",
    ]);

    clicar(a, "sonda-um-p-web-a", m.cx);
    await m.assentar();
    expect(texto(m.ultimo())).toContain("aviso de a");

    guardar("p-web", [["a", "texto recarregado pelo plugin", 1000]]);
    clicar(m.ultimo(), "sonda-l1-p-web-a", m.cx);
    await m.assentar();
    expect(texto(m.ultimo())).toContain("texto recarregado pelo plugin");

    // fora de pasta: pasta é null e chave é "fora"
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    guardar("fora", [["z", "item solto", 200]]);
    m.render();
    await m.assentar();
    expect(chamadas.some((c) => c.pasta === null && c.chave === "fora" && c.itemId === "z")).toBe(true);
  });

  it("erro lançado por callback de entrada.acoes fica isolado e não quebra o cartão nem os outros plugins", async () => {
    usarPlugins([
      ...TODOS,
      { id: "ruim", entrada: { acoes: [() => { throw new Error("falha no plugin"); }] } },
      {
        id: "bom",
        entrada: {
          acoes: [(t: any, item: any, ctx: any) => botaoDeTexto(t, {
            id: `bom-${ctx.chave}-${item.id}`, rotulo: "Segue vivo", dica: "Plugin íntegro", aoClicar: () => {},
          })],
        },
      },
    ]);

    const m = await abrir();
    const a = m.ultimo();
    const cartao = achar(a, "item-p-web-a");
    expect(texto(cartao)).toContain("primeiro item da web");
    expect(achar(cartao, "editar-p-web-a")).toBeTruthy();
    expect(achar(cartao, "virar-p-web-a")).toBeTruthy();
    expect(achar(cartao, "bom-p-web-a")).toBeTruthy();
  });

  it("com usarPlugins([]), nenhuma ação extra existe e nada a mais é lido, gravado ou agendado", async () => {
    usarPlugins([]);
    const m = await abrir();
    const a = m.ultimo();
    const rodapeA = achar(a, "item-p-web-a").filhos[1];
    // sem o plugin fluxo, nem "Virar ticket" nem "ver no épico"
    expect(rodapeA.filhos.map((f: any) => f.elId).filter(Boolean)).toEqual(["editar-p-web-a", "apagar-p-web-a"]);
    expect(texto(a)).not.toMatch(/Virar ticket|ver no épico/);
    expect(fx.chamadas.readTextFile.map((c: any) => c.caminho)).toEqual([ARQ("p-web")]);
    expect(fx.chamadas).toMatchObject({ writeTextFile: [], exec: [], hc: [], setShared: [] });
    expect(m.cx.timers.map(({ tipo, ms }) => [tipo, ms])).toEqual([["every", 30_000]]);
  });
  it("com usarPlugins([]), o item já promovido segue riscado, sem o \"ver no épico\" (que é do plugin fluxo)", async () => {
    const e = JSON.parse(fx.arquivos[ARQ("p-web")]);
    e.itens.find((i: any) => i.id === "b").promovido = { epico: "ep-1", ticket: "T-7", em: 1 };
    fx.arquivos[ARQ("p-web")] = JSON.stringify(e);
    usarPlugins([]);
    const m = await abrir();
    const a = m.ultimo();
    expect(() => achar(a, "ver-p-web-b")).toThrow();
    expect(todos(achar(a, "item-p-web-b")).some((x: any) => x.estilos.some(([n]: any) => n === "line_through"))).toBe(true);
  });
});
