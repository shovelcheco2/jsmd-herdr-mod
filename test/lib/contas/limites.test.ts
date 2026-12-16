// O aviso de limite (HERDR-100): quando uma barra de 5 h, semana ou teto por modelo passa de 80/90/95%, uma vez por
// janela de limite, com renovação pela data (renovaEm) ou pela queda do uso.
import { describe, expect, it } from "vitest";
import {
  LIMIARES, avaliarLimites, barrasQueAvisam, idsQuePodemAvisar, nivelDoLimiar, normalizarEstado, textoDoAviso,
} from "../../../mod/jsmd-herdr/lib/contas/limites.js";

const AGORA = new Date(2026, 11, 15, 12, 0).getTime();
const H = 3_600_000;
const TODOS = [80, 90, 95];

type Barra = { id?: string; rotulo?: string; uso: number | null; renovaEm?: number | null; origem?: string; extra?: boolean; manual?: boolean };
const barra = (b: Barra) => ({ id: "5h", rotulo: "5h", renovaEm: null, detalhe: null, extra: false, manual: false, origem: "janela", ...b });
const cracha = (barras: Barra[], extra: Record<string, unknown> = {}) => ({ id: "claude", nome: "Claude", visivel: true, barras: barras.map(barra), ...extra });

/** Passa uma sequência de leituras da mesma barra; devolve os avisos de cada uma e o estado final. */
function sequencia(leituras: Barra[], { ligados = TODOS, estado = undefined as unknown, agora = AGORA } = {}) {
  let e: unknown = estado;
  const avisos: any[][] = [];
  for (const b of leituras) {
    const r = avaliarLimites({ estado: e, crachas: [cracha([b])], ligados, agora });
    avisos.push(r.avisos);
    e = r.estado;
  }
  return { avisos, estado: e as any };
}
const limiaresAvisados = (avisos: any[][]) => avisos.map((a) => a.map((x) => x.limiar));

describe("cruzamento de limiar", () => {
  it("LIMIARES são 80, 90 e 95", () => {
    expect(LIMIARES).toEqual([80, 90, 95]);
  });

  it("79→80 avisa uma vez (warning); 80→85 nada; 85→91 avisa 90; 86 depois nada", () => {
    const { avisos, estado } = sequencia([{ uso: 79 }, { uso: 80 }, { uso: 85 }, { uso: 91 }, { uso: 92 }]);
    expect(limiaresAvisados(avisos)).toEqual([[], [80], [], [90], []]);
    expect(avisos[1][0]).toMatchObject({ provedor: "claude", nome: "Claude", barra: "5h", rotulo: "5h", uso: 80, limiar: 80, nivel: "warning" });
    expect(estado.itens["claude/5h"]).toEqual({ limiar: 90, renovaEm: null });
  });

  it("70→96 avisa uma vez só, pelo 95, como error", () => {
    const { avisos } = sequencia([{ uso: 70 }, { uso: 96 }]);
    expect(avisos[1]).toHaveLength(1);
    expect(avisos[1][0]).toMatchObject({ limiar: 95, nivel: "error" });
  });

  it("oscilar em volta do limiar já avisado não repete: 81→79→81", () => {
    const { avisos } = sequencia([{ uso: 70 }, { uso: 81 }, { uso: 79 }, { uso: 81 }]);
    expect(limiaresAvisados(avisos)).toEqual([[], [80], [], []]);
  });

  it("primeira leitura já acima de um limiar só marca, sem avisar", () => {
    const { avisos, estado } = sequencia([{ uso: 92 }, { uso: 93 }]);
    expect(limiaresAvisados(avisos)).toEqual([[], []]);
    expect(estado.itens["claude/5h"].limiar).toBe(90);
    expect(limiaresAvisados(sequencia([{ uso: 40 }]).avisos)).toEqual([[]]);
    expect(sequencia([{ uso: 40 }]).estado.itens["claude/5h"].limiar).toBe(0);
  });

  it("nível: 80 e 90 warning, 95 error", () => {
    expect([nivelDoLimiar(80), nivelDoLimiar(90), nivelDoLimiar(95)]).toEqual(["warning", "warning", "error"]);
  });
});

describe("renovação", () => {
  it("b1: renovaEm avança 5 h renova e o 82 avisa; um avanço de 10 min não renova", () => {
    const S = AGORA + 2 * H;
    let r = sequencia([{ uso: 70, renovaEm: S }, { uso: 85, renovaEm: S }, { uso: 82, renovaEm: S + 10 * 60_000 }]);
    expect(limiaresAvisados(r.avisos)).toEqual([[], [80], []]);
    r = sequencia([{ uso: 70, renovaEm: S }, { uso: 85, renovaEm: S }, { uso: 82, renovaEm: S + 5 * H }]);
    expect(limiaresAvisados(r.avisos)).toEqual([[], [80], [80]]);
  });

  it("b2: a barra chega já renovada (uso 0, sem data) e depois 82 avisa", () => {
    const S = AGORA + 2 * H;
    const r = sequencia([{ uso: 70, renovaEm: S }, { uso: 85, renovaEm: S }, { uso: 0, renovaEm: null }, { uso: 82, renovaEm: S + 5 * H }]);
    expect(limiaresAvisados(r.avisos)).toEqual([[], [80], [], [80]]);
  });

  it("b3: sem data nas duas, só a queda de 20 pontos abaixo do limiar renova: 85→70→85 nada, 85→60→85 avisa", () => {
    expect(limiaresAvisados(sequencia([{ uso: 70 }, { uso: 85 }, { uso: 70 }, { uso: 85 }]).avisos)).toEqual([[], [80], [], []]);
    expect(limiaresAvisados(sequencia([{ uso: 70 }, { uso: 85 }, { uso: 60 }, { uso: 85 }]).avisos)).toEqual([[], [80], [], [80]]);
  });

  it("b4: guardado sem data e a nova com data: a 85 não renova (e guarda a data), a 60 renova", () => {
    const N = AGORA + 3 * H;
    let r = sequencia([{ uso: 70 }, { uso: 85 }, { uso: 85, renovaEm: N }]);
    expect(limiaresAvisados(r.avisos)).toEqual([[], [80], []]);
    expect(r.estado.itens["claude/5h"]).toEqual({ limiar: 80, renovaEm: N });
    r = sequencia([{ uso: 70 }, { uso: 85 }, { uso: 60, renovaEm: N }, { uso: 85, renovaEm: N }]);
    expect(limiaresAvisados(r.avisos)).toEqual([[], [80], [], [80]]);
  });

  it("b5: guardado com data e a nova sem: com agora >= data renova; antes dela não (e a data fica)", () => {
    const S = AGORA + H;
    const base = sequencia([{ uso: 70, renovaEm: S }, { uso: 85, renovaEm: S }]).estado;
    const antes = avaliarLimites({ estado: base, crachas: [cracha([{ uso: 85, renovaEm: null }])], ligados: TODOS, agora: S - 1 });
    expect(antes.avisos).toEqual([]);
    expect(antes.estado.itens["claude/5h"]).toEqual({ limiar: 80, renovaEm: S });
    const depois = avaliarLimites({ estado: base, crachas: [cracha([{ uso: 85, renovaEm: null }])], ligados: TODOS, agora: S });
    expect(depois.avisos.map((a: any) => a.limiar)).toEqual([80]);
    expect(depois.estado.itens["claude/5h"]).toEqual({ limiar: 80, renovaEm: null });
  });
});

describe("limiares desligados", () => {
  it("95 desligado com 70→96 avisa o 90 e guarda o 95", () => {
    const r = sequencia([{ uso: 70 }, { uso: 96 }], { ligados: [80, 90] });
    expect(limiaresAvisados(r.avisos)).toEqual([[], [90]]);
    expect(r.estado.itens["claude/5h"].limiar).toBe(95);
  });

  it("todos desligados com 70→96 guarda o 95 sem avisar; religar a 96 não dá aviso atrasado", () => {
    const r = sequencia([{ uso: 70 }, { uso: 96 }], { ligados: [] });
    expect(limiaresAvisados(r.avisos)).toEqual([[], []]);
    expect(r.estado.itens["claude/5h"].limiar).toBe(95);
    const religado = avaliarLimites({ estado: r.estado, crachas: [cracha([{ uso: 96 }])], ligados: TODOS, agora: AGORA });
    expect(religado.avisos).toEqual([]);
  });
});

describe("quem avisa", () => {
  it("quota manual, quota extra e saldo nunca avisam; o teto por modelo avisa", () => {
    const c = cracha([
      { id: "q", rotulo: "Quota", uso: 70, origem: "quota", manual: true },
      { id: "x", rotulo: "Extra", uso: 70, origem: "quota", extra: true },
      { id: "fable", rotulo: "Fable", uso: 70, origem: "modelo", extra: true },
      { id: "sem", rotulo: "sem", uso: null },
    ]);
    expect(barrasQueAvisam(c).map((b: any) => b.id)).toEqual(["fable"]);
    const subir = (c2: any) => ({ ...c2, barras: c2.barras.map((b: any) => ({ ...b, uso: b.uso === null ? null : 96 })) });
    let r = avaliarLimites({ estado: undefined, crachas: [c], ligados: TODOS, agora: AGORA });
    r = avaliarLimites({ estado: r.estado, crachas: [subir(c)], ligados: TODOS, agora: AGORA });
    expect(r.avisos.map((a: any) => a.barra)).toEqual(["fable"]);
    const saldo = cracha([{ id: "s", uso: 70, origem: "janela" }], { id: "deepseek", saldo: true });
    expect(barrasQueAvisam(saldo)).toEqual([]);
  });

  it("idsQuePodemAvisar com todos os plugins: sem esperas e sem deepseek", () => {
    const ids = idsQuePodemAvisar({});
    expect(ids).toContain("claude");
    expect(ids).toContain("codex");
    expect(ids).not.toContain("esperas");
    expect(ids).not.toContain("deepseek");
    expect(idsQuePodemAvisar({ itens: { claude: { visivel: false } } })).not.toContain("claude");
  });
});

describe("estado e texto", () => {
  it("normalizarEstado é tolerante", () => {
    expect(normalizarEstado(null)).toEqual({ v: 1, itens: {} });
    expect(normalizarEstado("x")).toEqual({ v: 1, itens: {} });
    expect(normalizarEstado({ v: 1, itens: { "a/5h": { limiar: 90, renovaEm: 5 }, "b/7d": { limiar: 85 }, "c/x": "?", "d/y": { limiar: 80, renovaEm: "x" } } }))
      .toEqual({ v: 1, itens: { "a/5h": { limiar: 90, renovaEm: 5 }, "d/y": { limiar: 80, renovaEm: null } } });
  });

  it("uma leitura que não muda nada devolve o mesmo estado (sem hora gravada)", () => {
    const a = sequencia([{ uso: 85 }]).estado;
    const b = avaliarLimites({ estado: a, crachas: [cracha([{ uso: 85 }])], ligados: TODOS, agora: AGORA + H }).estado;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it("texto: agente, janela e percentual, renova quando há data; nunca US$ nem esgota", () => {
    const S = AGORA + 2 * H;
    const r = sequencia([{ uso: 70, renovaEm: S }, { uso: 83, renovaEm: S }]);
    const t = textoDoAviso(r.avisos[1][0], AGORA);
    expect(t.title).toBe("Claude: 5 h em 83%");
    expect(t.body).toBe("passou de 80% · renova 14:00");
    expect(t.level).toBe("warning");
    const semana = textoDoAviso({ provedor: "codex", nome: "Codex", barra: "7d", rotulo: "7d", uso: 91, limiar: 90, renovaEm: null, nivel: "warning" } as any, AGORA);
    expect(semana).toEqual({ title: "Codex: semana em 91%", body: "passou de 90%", level: "warning" });
    const modelo = textoDoAviso({ provedor: "claude", nome: "Claude", barra: "fable", rotulo: "Fable", uso: 96, limiar: 95, renovaEm: null, nivel: "error" } as any, AGORA);
    expect(modelo.title).toBe("Claude: Fable em 96%");
    for (const x of [t, semana, modelo]) expect(`${x.title} ${x.body}`).not.toMatch(/US\$|esgota/);
  });
});
