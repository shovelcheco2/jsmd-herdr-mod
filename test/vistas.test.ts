// Monta cada vista do mod com os calços (o `herdr-app check` só carrega a rota sem props) e cobra de todas o
// orçamento da seção 4.1 do plano: parada, à mostra ou escondida, nenhuma vista chama processo, lê arquivo, vigia
// pasta ou publica em `shared`, e nenhum timer é mais rápido que 1 s. Vista nova entra em VISTAS e já é cobrada.
// Exceção: a vigia dos limites de 5 min da barra (HERDR-100) lê o uso mesmo escondida; aqui os limiares ficam
// desligados, e o custo dela é cobrado em test/vistas/limites.test.ts.
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr, { VISTAS, vistasInstaladas } from "../mod/jsmd-herdr/main.js";
import { criarPeriodico } from "../mod/jsmd-herdr/lib/periodico.js";
import { criarPresenca } from "../mod/jsmd-herdr/lib/presenca.js";
import { vigias } from "../mod/jsmd-herdr/lib/vigias-do-mod.js";
import { zerarLimites } from "../mod/jsmd-herdr/lib/limites-do-mod.js";
import { leitorDasContas } from "../mod/jsmd-herdr/lib/contas-do-mod.js";
import { achar, clicar, texto } from "./calco/gpui-kit.js";
import { CORES_DO_TEMA, comandar, contagem, definirChecando, definirJanela, exec, fx, vigiasPendentes, zerar } from "./calco/herdr.js";
import { montar } from "./calco/montar.ts";

const DEZ_MINUTOS = 10 * 60_000;
// Os três jeitos de uma cópia sumir (4.1). Para o mod são iguais (o render para); só a janela muda o `visible`.
const ESCONDERIJOS = ["painel", "aba", "janela"] as const;
const FORA_DO_ORCAMENTO = ["exec", "hc", "readTextFile", "writeTextFile", "watchFolder", "setShared"] as const;
const gasto = () => Object.fromEntries(FORA_DO_ORCAMENTO.map((n) => [n, contagem(n)]));
const NADA = Object.fromEntries(FORA_DO_ORCAMENTO.map((n) => [n, 0]));
// Vistas sem evento: o dado só se lê perguntando (portas abertas, uso das contas). Leem periodicamente só à mostra e
// com a janela ativa; todas as outras releem por evento (vigia de pasta, mudança do herdr, clique).
const SEM_EVENTO = new Set(["portas", "contas"]);

import { cena } from "./vistas/cena.ts";

beforeEach(() => {
  zerar();
  zerarLimites();
  leitorDasContas.zerar();
  cena();
});

// As do núcleo e as dos plugins (o test/setup.ts liga todos): a vista de um plugin com tela é cobrada igual.
describe.each(Object.keys(vistasInstaladas()))("vista %s", (nome) => {
  it("monta e desenha com o tema, sem cor fixa", () => {
    const m = montar(JsmdHerdr, { props: { view: nome } });
    const cores = new Set<string>();
    const andar = (el: any) => {
      for (const [, ...args] of el.estilos ?? []) for (const a of args) if (typeof a === "string" && /^#|^rgb/.test(a)) cores.add(a);
      for (const f of el.filhos ?? []) if (f && typeof f === "object") andar(f);
    };
    andar(m.render());
    const doTema = new Set(CORES_DO_TEMA.map((c) => fx.tema[c]));
    expect([...cores].filter((c) => !doTema.has(c))).toEqual([]);
    expect(cores.size).toBeGreaterThan(0);
  });

  it("desenha sem janela e durante o herdr-app check", () => {
    definirChecando(true);
    const m = montar(JsmdHerdr, { props: { view: nome } });
    definirJanela(null);
    expect(() => m.render()).not.toThrow();
    fx.espacos = [];
    expect(() => m.render()).not.toThrow();
  });

  it("parada: depois de aparecer, 10 min à mostra e 10 min em cada esconderijo não lançam nada", async () => {
    // Aparecer é um evento: a leitura inicial (e a releitura ao voltar) é permitida. Depois disso, parada, nada.
    // As vistas sem evento (dado que só se lê perguntando) leem periodicamente só à mostra E com a janela ativa:
    // para elas, a parte "à mostra" roda com a janela inativa.
    const semEvento = SEM_EVENTO.has(nome);
    const cfg = fx.compartilhado["jsmd-herdr.contas.config"] ?? {};
    fx.compartilhado["jsmd-herdr.contas.config"] = { ...cfg, avisos: { desligados: [80, 90, 95] } };
    const m = montar(JsmdHerdr, { props: { view: nome } });
    const inativa = () => void (semEvento && definirJanela({ active: false }));
    inativa();
    m.render();
    await m.assentar();
    let antes = gasto();
    await m.avancar(DEZ_MINUTOS);
    expect(gasto(), "à mostra, parada").toEqual(antes);
    for (const como of ESCONDERIJOS) {
      m.esconder(como);
      await m.avancar(65_000); // duas batidas da presença (30 s): as vigias da vista escondida são soltas
      antes = gasto();
      await m.avancar(DEZ_MINUTOS);
      expect(gasto(), `escondida (${como})`).toEqual(antes);
      expect(vigiasPendentes(), `vigias escondida (${como})`).toEqual([]);
      m.mostrar();
      inativa();
      await m.assentar();
      antes = gasto();
      await m.avancar(DEZ_MINUTOS);
      expect(gasto(), `de volta depois de ${como}, parada`).toEqual(antes);
    }
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms < 1000)).toEqual([]);
    await m.fechar();
    expect(vigiasPendentes()).toEqual([]);
  });
});

describe("roteador do mod", () => {
  it("bloco com vista que o mod não conhece diz qual é", () => {
    expect(texto(montar(JsmdHerdr, { props: { view: "nao-existe" } }).render())).toContain('"nao-existe"');
    expect(texto(montar(JsmdHerdr, { props: {} }).render())).toContain("sem vista");
  });

  it("o comando chega só à vista do nome dele, com a ação e o texto", async () => {
    const recebidos: unknown[] = [];
    (VISTAS as any).teste = class {
      comando(c: unknown) {
        recebidos.push(c);
      }
      render() {
        return null;
      }
    };
    try {
      const m = montar(JsmdHerdr, { props: { view: "teste" } });
      await m.assentar();
      const outra = montar(JsmdHerdr, { props: { view: "topo" } }); // outra cópia à mostra recebe os mesmos comandos
      await outra.assentar();
      comandar("outra.atualizar");
      await m.assentar();
      comandar("teste.atualizar:/x/y:z");
      await m.assentar();
      await outra.assentar();
      expect(recebidos).toEqual([{ vista: "teste", acao: "atualizar", arg: "/x/y:z" }]);
      expect(m.renders()).toBe(1); // só o comando atendido pede desenho
      expect(outra.renders()).toBe(0);
    } finally {
      delete (VISTAS as any).teste;
    }
  });
});

// O contrato que toda vista com leitura periódica segue (a M0 não tem nenhuma: a vista de prova fica aqui).
describe("leitura periódica nascendo no render", () => {
  class DeProva {
    p = criarPeriodico({ intervaloMs: 5000, ler: async () => (await exec("git", ["status"])).stdout });
    init(_p: unknown, cx: any) {
      this.p.armar(cx);
    }
    render(cx: any) {
      this.p.noRender(cx);
      return null;
    }
  }

  it("à mostra lê uma vez por intervalo; escondida 10 minutos não lê; ao voltar lê uma vez", async () => {
    const m = montar(DeProva);
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(1);
    // um intervalo por vez: o relógio falso não espera a leitura acabar no meio de um salto
    for (let i = 0; i < 3; i++) await m.avancar(5000);
    expect(contagem("exec")).toBe(4);

    let lidas = 4;
    for (const como of ESCONDERIJOS) {
      m.esconder(como);
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec")).toBe(lidas);

      m.mostrar();
      await m.assentar();
      expect(contagem("exec")).toBe(++lidas);
      await m.assentar();
      expect(contagem("exec")).toBe(lidas);
    }
  });
});

// A cópia escondida não recebe `close()`: quem solta a vigia dela é a presença, pela batida de render.
describe("vigia de pasta só com a vista à mostra", () => {
  class ComVigia {
    lotes = 0;
    presenca = criarPresenca({
      aoVoltar: () => void vigias.alocar(this, "/repo", () => void this.lotes++),
      aoEsconder: () => vigias.soltarDe(this),
    });
    init(_p: unknown, cx: any) {
      this.presenca.armar(cx);
    }
    render() {
      this.presenca.noRender();
      return null;
    }
    close() {
      vigias.soltarDe(this);
    }
  }

  it("à mostra vigia; em cada esconderijo solta em até duas batidas; ao voltar vigia de novo; fechada, nada", async () => {
    const m = montar(ComVigia);
    m.render();
    await m.avancar(DEZ_MINUTOS);
    expect(vigiasPendentes()).toEqual(["/repo"]);
    expect(contagem("watchFolder")).toBe(1);

    for (const como of ESCONDERIJOS) {
      m.esconder(como);
      await m.avancar(65_000); // duas batidas da presença (30 s)
      expect(vigiasPendentes()).toEqual([]);
      await m.avancar(DEZ_MINUTOS);
      expect(vigiasPendentes()).toEqual([]);
      m.mostrar();
      expect(vigiasPendentes()).toEqual(["/repo"]);
    }
    expect(contagem("watchFolder")).toBe(4);
    await m.fechar();
    expect(vigiasPendentes()).toEqual([]);
  });
});
