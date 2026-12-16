// Critério da MP (plano 4.2, D79 a D81): sem nenhum plugin, com dez agentes, o jsmd-herdr não gasta nada com os
// provedores retirados (nenhuma leitura, escrita, `exec`, `hc` ou timer deles) e a vista Contas mostra só o Claude.
// O controle (todos os plugins ligados, a mesma cena) prova que o teste enxerga o gasto quando ele existe.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsmdHerdr, { VISTAS } from "../mod/jsmd-herdr/main.js";
import { idsParaLer } from "../mod/jsmd-herdr/lib/contas/apresentacao.js";
import { alternarVisivel, normalizarConfig, provedores } from "../mod/jsmd-herdr/lib/contas/config.js";
import { leitorDasContas } from "../mod/jsmd-herdr/lib/contas-do-mod.js";
import { zerarConfianca } from "../mod/jsmd-herdr/lib/confianca-do-mod.js";
import { zerarLimites } from "../mod/jsmd-herdr/lib/limites-do-mod.js";
import { acrescentarMembro, definirLimites, equipeDaPasta, lerEquipe, liberarProvedor, programas } from "../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { iniciarGestor } from "../mod/jsmd-herdr/plugins/fluxo/gestor-do-mod.js";
import { orientacoesDoGestor } from "../mod/jsmd-herdr/plugins/fluxo/orientacoes.js";
import { usarPlugins } from "../mod/jsmd-herdr/lib/registro.js";
import fluxo from "../mod/jsmd-herdr/plugins/fluxo/plugin.js";
import { achar, clicar, texto } from "./calco/gpui-kit.js";
import { fx, zerar } from "./calco/herdr.js";
import { montar } from "./calco/montar.ts";
import { TODOS } from "./plugins.ts";
import { aba, espaco } from "./vistas/cena.ts";

const T0 = 1_000_000_000;
const DEZ_MINUTOS = 10 * 60_000;
const TELA = readFileSync(join(import.meta.dirname, "fixtures/codex/confianca-0.173.0.txt"), "utf8");
const PROGRAMA = (key: string) => ({ key, name: key, icon: null, tint: false, tile: null, color: null, shell: false, agent: true });
// Dez agentes de todos os provedores; dois codex ainda na subida (o caso em que o plugin lê a tela, D77).
const DEZ = ["claude", "claude", "codex", "codex", "agy", "kiro-cli", "cursor-agent", "claude", "codex", "agy"];
// O que é dos provedores retirados: os programas, os leitores dos plugins e os arquivos que eles leem.
const DELES = /\bcodex\b|\bagy\b|kiro-cli|cursor-agent|\.grok|unified\.jsonl|deepseek|api\.deepseek|\.cooldown|\/plugins\/|\.codex/;

function cenaComDez() {
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api", tabs: DEZ.map((_, i) => aba(`tb${i}`, `a${i}`, { active: i === 0 })) })];
  fx.terminais = DEZ.map((p, i) => {
    const naSubida = p === "codex" && i < 4;
    return {
      address: `t${i}`, argv: [p], state: "live", status: naSubida ? null : "idle", reported: !naSubida, turn: naSubida ? 0 : 3, created_ms: T0 - 1000,
      cwd: "/w/api", name: null, labels: {}, program: PROGRAMA(p.replace(/-.*/, "")), foreground: { name: p }, exit_code: null,
    };
  });
  fx.agentes = fx.terminais.filter((t: any) => t.reported).map((t: any, i: number) => ({ address: t.address, space: "s1", tab: `tb${i}`, status: "idle", program: t.program, since: T0 - 1000 }));
  fx.paineis = fx.terminais.map((t: any, i: number) => ({ pane: `p${i}`, terminal: t.address, tab: `tb${i}`, title: "", name: null, cwd: "/w/api", status: null, program: t.program, focused: i === 0 }));
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
  fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [] }] };
  fx.responder = (cmd: string, args: string[]) =>
    cmd === "hc" && args[0] === "read" ? { code: 0, stdout: JSON.stringify({ text: TELA }), stderr: "" } : { code: 0, stdout: "", stderr: "" };
}

/** Tudo o que o mod pediu à plataforma, numa linha por chamada. */
const pedidos = () => [
  ...fx.chamadas.exec.map((c: any) => `exec ${c.comando} ${(c.args ?? []).join(" ")}`),
  ...fx.chamadas.hc.map((c: any) => `hc ${c.args.join(" ")}`),
  ...fx.chamadas.readTextFile.map((c: any) => `ler ${c.caminho}`),
  ...fx.chamadas.writeTextFile.map((c: any) => `gravar ${c.caminho}`),
];

/** Todas as vistas à mostra, com a janela ativa, 10 min: o que cada uma pediu e os timers dela. */
async function rodarTudo() {
  const montadas = Object.keys(VISTAS).map((nome) => montar(JsmdHerdr, { props: { view: nome } }));
  for (const m of montadas) m.render();
  for (let feito = 0; feito < DEZ_MINUTOS; feito += 1000) {
    vi.setSystemTime(Date.now() + 1000);
    for (const m of montadas) await m.avancar(1000);
  }
  return montadas;
}

beforeEach(() => {
  zerar();
  zerarConfianca();
  zerarLimites();
  leitorDasContas.zerar();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  cenaComDez();
});
afterEach(() => {
  vi.useRealTimers();
  usarPlugins(TODOS);
});

describe("sem nenhum plugin, com dez agentes", () => {
  // nenhum plugin embutido e nenhum plugin de pasta própria (o editor também fora)
  beforeEach(() => void usarPlugins([], []));

  it("10 min com todas as vistas à mostra: nenhuma leitura, escrita, exec, hc ou timer dos provedores retirados", async () => {
    // os limiares desligados: a vigia dos limites da barra (HERDR-100) leria o Claude a cada 5 min; o custo dela é
    // cobrado em test/vistas/limites.test.ts
    fx.compartilhado["jsmd-herdr.contas.config"] = { avisos: { desligados: [80, 90, 95] } };
    const montadas = await rodarTudo();
    expect(pedidos().filter((p) => DELES.test(p))).toEqual([]);
    expect(fx.chamadas.hc).toEqual([]); // a tela do codex na subida não se lê sem o plugin dele
    // o único leitor da vista Contas é o do Claude, uma vez ao aparecer
    expect(fx.chamadas.exec.filter((c: any) => (c.args ?? []).includes("claude"))).toHaveLength(1);
    // nenhum timer de 2 s (a espera da confiança) em vista nenhuma
    expect(montadas.flatMap((m) => m.cx.timers).filter((t: any) => t.ms === 2000)).toEqual([]);
  });

  it("M6-e: sem o escritório, com dez agentes, o núcleo não põe nada dele na árvore, não lê nem grava as chaves dele", async () => {
    const montadas = await rodarTudo();
    for (const m of montadas) expect(JSON.stringify(m.render())).not.toMatch(/escritorio/);
    expect(fx.chamadas.setShared.filter((c: any) => c.chave.startsWith("jsmd-herdr-escritorio."))).toEqual([]);
    expect(pedidos().filter((p) => /escritorio/.test(p))).toEqual([]);
    expect(fx.chamadas.run.filter((c: any) => JSON.stringify(c).includes("escritorio"))).toEqual([]);
    // as leituras do shared (o calço anota cada chave): nenhuma do escritório; e o calço enxerga leitura (as do núcleo)
    expect(fx.lidas.filter((k: string) => k.startsWith("jsmd-herdr-escritorio."))).toEqual([]);
    expect(fx.lidas).toContain("jsmd-herdr.fila");
  });

  it("a vista Contas mostra só o Claude, e a configuração das contas e a equipe só o oferecem", async () => {
    const m = montar(JsmdHerdr, { props: { view: "contas" } });
    m.render();
    await m.assentar();
    const t = m.render();
    const tem = (id: string) => {
      try {
        return Boolean(achar(t, id));
      } catch {
        return false;
      }
    };
    expect(tem("conta-claude")).toBe(true);
    for (const id of ["codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"]) expect(tem(`conta-${id}`), id).toBe(false);
    expect(texto(t)).not.toMatch(/Codex|Antigravity|Kiro|Grok|DeepSeek|Cursor|Fireworks/);
    expect(provedores({}).map((p) => p.id)).toEqual(["claude"]);
    expect(idsParaLer({})).toEqual(["claude"]);
    expect(programas()).toEqual(["claude"]);
    expect(liberarProvedor({ v: 1, pastas: {} }, "p1", "codex")).toEqual({ v: 1, pastas: {} });
    expect(orientacoesDoGestor({ equipe: equipeDaPasta({ v: 1, pastas: {} }, "p1"), idDoEpico: "e1" })).not.toMatch(/codex/i);
    // sem plugin nenhum, a seção do gestor nem existe (é do plugin fluxo): a Config abre na primeira seção
    const semFluxo = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "gestor" } });
    await semFluxo.assentar();
    expect(texto(semFluxo.render())).not.toContain("Gestor e equipe");
    // com só o fluxo (nenhum provedor além do Claude), a equipe só oferece o Claude
    for (const secao of ["contas", "gestor"]) {
      if (secao === "gestor") usarPlugins([fluxo], []);
      const cfg = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao } });
      await cfg.assentar();
      const desenho = texto(cfg.render());
      expect(desenho, secao).toContain(secao === "contas" ? "Claude" : "Provedores liberados em Loja");
      expect(desenho, secao).not.toMatch(/Codex|Antigravity|agy|Kiro|Grok|DeepSeek|Cursor|Fireworks/);
    }
  });

  it("8: gravar de verdade com os plugins fora (contas e equipe normalizadas) e religar devolve o que era deles", () => {
    const config = { itens: { codex: { visivel: false, quotas: [{ id: "q", nome: "Q", usado: 1, limite: 2 }] }, deepseek: { arquivo: "~/ds.key" } }, ordem: ["codex", "claude"], personalizados: [] };
    const equipe = { v: 1, pastas: { p1: { provedores: ["claude", "codex"], gestor: { programa: "codex", modelo: "gpt-x", esforco: "low" }, trabalhadores: [{ programa: "codex", modelo: "gpt-y" }] } } };
    // sem o plugin: não aparece e o gestor nasce Claude...
    expect(provedores(config).map((p) => p.id)).toEqual(["claude"]);
    expect(equipeDaPasta(equipe, "p1").gestor.programa).toBe("claude");
    // ...e uma mudança de verdade, gravada (normalizada) com o plugin fora:
    const contasGravadas = normalizarConfig(alternarVisivel(config, "claude"));
    expect((contasGravadas.itens as any).claude).toEqual({ visivel: false });
    const equipeGravada = lerEquipe(definirLimites(equipe, "p1", { simultaneos: 3 }));
    expect(equipeGravada).not.toBe(equipe);
    expect(equipeGravada.pastas.p1.simultaneos).toBe(3);
    usarPlugins(TODOS);
    expect(provedores(contasGravadas).find((p) => p.id === "codex")).toMatchObject({ visivel: false, quotas: [{ id: "q", nome: "Q", usado: 1, limite: 2 }] });
    expect(provedores(contasGravadas).find((p) => p.id === "deepseek")).toMatchObject({ arquivo: "~/ds.key" });
    expect(provedores(contasGravadas).map((p) => p.id).slice(0, 2)).toEqual(["codex", "claude"]);
    const p1 = equipeDaPasta(equipeGravada, "p1");
    expect(p1.provedores).toEqual(["claude", "codex"]);
    expect(p1.gestor).toMatchObject({ programa: "codex", modelo: "gpt-x", esforco: "low" });
    expect(p1.trabalhadores).toMatchObject([{ programa: "codex", modelo: "gpt-y" }]);
  });

  it("2: pasta liberada só para um plugin que saiu: equipe indisponível, o gestor recusa, e liberar o Claude sobre a guardada funciona", async () => {
    usarPlugins([fluxo], []); // o gestor é do plugin fluxo; o que saiu é o do codex
    const equipe = { v: 1, pastas: { "p-loja": { provedores: ["codex"], gestor: { programa: "codex", modelo: "gpt-x" }, trabalhadores: [{ programa: "codex" }] } } };
    const ef = equipeDaPasta(equipe, "p-loja");
    expect(ef.gestor).toBeNull();
    expect(ef.provedores).toEqual([]);
    expect(ef.falta).toEqual(["codex"]);
    fx.compartilhado["jsmd-herdr.equipe"] = equipe;
    const r = await iniciarGestor({ idDoEpico: "e1", idDaPasta: "p-loja", cwd: "/w/api" });
    expect(r.ok).toBe(false);
    expect(r.erro).toContain("instale o plugin codex ou libere outro provedor nesta pasta");
    expect(fx.chamadas.hc).toEqual([]);
    expect(fx.chamadas.writeTextFile).toEqual([]);
    // a configuração: o Claude aparece para liberar, e não há "+ Claude" que não faz nada
    const cfg = montar(JsmdHerdr, { props: { view: "config", overlay: "o1", secao: "gestor" } });
    await cfg.assentar();
    const desenho = cfg.render();
    expect(texto(desenho)).toContain("instale o plugin codex ou libere outro provedor nesta pasta");
    expect(() => achar(desenho, "gestor-mais-claude")).toThrow();
    clicar(desenho, "gestor-prov-claude", cfg.cx);
    await cfg.assentar();
    const liberada = fx.compartilhado["jsmd-herdr.equipe"];
    expect(equipeDaPasta(liberada, "p-loja").gestor.programa).toBe("claude");
    expect(liberada.pastas["p-loja"].gestor).toMatchObject({ programa: "codex", modelo: "gpt-x" }); // o do codex fica guardado
    const comMais = acrescentarMembro(liberada, "p-loja", { programa: "claude" });
    expect(comMais).not.toBe(liberada);
  });
});

describe("controle: a mesma cena com todos os plugins", () => {
  it("lê a tela dos codex na subida e roda os leitores dos provedores (o teste enxerga o gasto)", async () => {
    await rodarTudo();
    expect(fx.chamadas.hc.some((c: any) => c.args[0] === "read")).toBe(true);
    expect(pedidos().filter((p) => DELES.test(p)).length).toBeGreaterThan(0);
  });
});
