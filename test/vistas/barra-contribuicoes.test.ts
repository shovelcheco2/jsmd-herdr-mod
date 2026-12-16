import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { itemDeMenu } from "../../mod/jsmd-herdr/vistas/ui.js";
import { achar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { zerarLimites } from "../../mod/jsmd-herdr/lib/limites-do-mod.js";
import { montar } from "../calco/montar.ts";
import { TODOS } from "../plugins.ts";
import { aba, espaco } from "./cena.ts";

beforeEach(() => {
  zerar();
  zerarLimites();
  fx.espacos = [espaco("s", "Loja", { active: true, tabs: [aba("t", "Servidor")] })];
  fx.agentes = Array.from({ length: 10 }, (_, i) => ({
    address: `a${i}`, space: "s", space_name: "Loja", tab: "t", pane: `p${i}`, title: `Agente ${i}`,
    status: "working", focused: false, program: { key: "claude", name: "Claude Code" },
  }));
});
afterEach(() => { usarPlugins(TODOS); });

it("dez agentes trabalhando sem Pets não geram elemento, leitura, gravação, processo ou timer do plugin", async () => {
  const ler = vi.fn();
  fx.compartilhado = new Proxy(fx.compartilhado, {
    get(alvo, chave) {
      ler(String(chave));
      return Reflect.get(alvo, chave);
    },
  });
  const barra = montar(JsmdHerdr, { props: { view: "barra" } });
  barra.render();
  await barra.avancar(2_000);
  const ids = todos(barra.render()).map((el: any) => el.elId).filter(Boolean);
  expect(ids.filter((id: string) => id.startsWith("agente-"))).toHaveLength(10);
  expect(ids.filter((id: string) => /(^|-)(pets?|ovo|colecao)(-|$)/i.test(id))).toEqual([]);
  expect(ler.mock.calls.flat().filter((k: string) => k.startsWith("jsmd-herdr.pets"))).toEqual([]);
  expect(fx.chamadas).toMatchObject({ readTextFile: [], writeTextFile: [], exec: [], hc: [], setShared: [] });
  // o relógio de 1 min e a vigia dos limites de 5 min (HERDR-100), que não bateu em 2 s
  expect(barra.cx.timers.map(({ tipo, ms }) => [tipo, ms])).toEqual([["every", 60_000], ["every", 300_000]]);
});

it("desenha as contribuições do registro à direita do cabeçalho (depois do logo e das setas) e no lugar do ícone de cada linha principal", () => {
  fx.terminais = [
    { address: "a0", parent: null, state: "live", labels: {} },
    { address: "filho", parent: "a0", state: "live", labels: {}, name: "Filho", status: "working" },
  ];
  const desenhar = vi.fn((t, a) => itemDeMenu(t, { id: `icone-${a.address}`, rotulo: "Ícone", dica: "Contribuição de teste" }));
  usarPlugins([...TODOS, { id: "sonda", barra: {
    botaoDoCabecalho: (t: any) => itemDeMenu(t, { id: "botao-sonda", rotulo: "Botão", dica: "Contribuição de teste" }),
    iconeDoAgente: desenhar,
  } }]);
  const arvore = montar(JsmdHerdr, { props: { view: "barra" } }).render();
  const nos = todos(arvore);
  const cab = nos.find((el: any) => el.filhos.some((f: any) => f?.elId === "logo-jsmd"));
  expect(cab.filhos.map((f: any) => f.elId || texto(f))).toEqual(["logo-jsmd", "historico", "", "botao-sonda", "configuracoes"]);
  expect(achar(arvore, "filho-filho")).toBeTruthy();
  expect(desenhar.mock.calls.map(([, a]) => a.address).sort()).toEqual(fx.agentes.map((a: any) => a.address).sort());
  for (const agente of fx.agentes) {
    const linha = achar(arvore, `agente-${agente.address}`);
    expect(estilo(linha, "h")).toBe(26);
    expect(linha.filhos[0].elId).toBe(`icone-${agente.address}`);
  }
});
