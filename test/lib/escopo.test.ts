import { describe, expect, it } from "vitest";
import {
  agentesDoEscopo, aoFechar, enesimo, escopoSeguindo, espacosDoEscopo, grupos, itensFora,
  proximoAgente, proximoEscopo, trocarEscopo, vizinho, vizinhoAberto,
} from "../../mod/jsmd-herdr/lib/escopo.js";
import { chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";

const sp = (id: string, index: number, folder = `/r/${id}`, machine: string | null = null) =>
  ({ id, index, name: id, folder, machine });
const pasta = (id: string) => ({ id, nome: id, cor: "ansi4", dobrada: false, regras: [] });
const estadoPastas = { v: 1, pastas: [pasta("pA"), pasta("pB"), pasta("pVazia")], atribuicoes: {} };

// a1,a2 em pA; b1 em pB; x1 sem pasta. Índices do herdr fora de ordem de propósito.
const espacos = [sp("x1", 1), sp("a2", 5), sp("b1", 3), sp("a1", 2)];
const mapa: Record<string, string | null> = { a1: "pA", a2: "pA", b1: "pB", x1: null };
const pastaDe = (s: { id: string }) => mapa[s.id];
type G = { pasta: { id: string } | null; espacos: { id: string }[] };
type S = { id: string };

describe("grupos", () => {
  it("pastas na ordem do estado (inclusive vazias), espaços por index, Fora de pasta por último", () => {
    const g = grupos(estadoPastas, espacos, pastaDe);
    expect((g as G[]).map((x: G) => x.pasta?.id ?? null)).toEqual(["pA", "pB", "pVazia", null]);
    expect(g[0].espacos.map((s: S) => s.id)).toEqual(["a1", "a2"]);
    expect(g[2].espacos).toEqual([]);
    expect(g[3].espacos.map((s: S) => s.id)).toEqual(["x1"]);
  });
  it("Fora de pasta some quando não há espaço sem pasta", () => {
    const g = grupos(estadoPastas, espacos.filter((s) => s.id !== "x1"), pastaDe);
    expect((g as G[]).map((x: G) => x.pasta?.id ?? null)).toEqual(["pA", "pB", "pVazia"]);
  });
  it("pasta inexistente cai em Fora de pasta; não muda a entrada", () => {
    const entrada = [sp("z", 1), sp("y", 0)];
    const copia = JSON.parse(JSON.stringify(entrada));
    const g = grupos(estadoPastas, entrada, () => "sumiu");
    expect(g.at(-1)!.pasta).toBeNull();
    expect(g.at(-1)!.espacos.map((s: S) => s.id)).toEqual(["y", "z"]);
    expect(entrada).toEqual(copia);
  });
});

describe("espacosDoEscopo", () => {
  const g = grupos(
    { ...estadoPastas, pastas: [{ ...pasta("pA"), dobrada: true }, pasta("pB"), pasta("pVazia")] },
    espacos, pastaDe,
  );
  it("em foco mostra só os da pasta", () => {
    expect(espacosDoEscopo(g, "pB").map((s: S) => s.id)).toEqual(["b1"]);
    expect(espacosDoEscopo(g, "pVazia")).toEqual([]);
  });
  it("Todas mostra tudo na ordem desenhada, mesmo com pasta dobrada", () => {
    expect(espacosDoEscopo(g, null).map((s: S) => s.id)).toEqual(["a1", "a2", "b1", "x1"]);
  });
});

describe("vizinho e enesimo", () => {
  const lista = [sp("a", 1), sp("b", 2), sp("c", 3)];
  it("com volta nos dois sentidos", () => {
    expect(vizinho(lista, "a", 1)).toBe("b");
    expect(vizinho(lista, "c", 1)).toBe("a");
    expect(vizinho(lista, "a", -1)).toBe("c");
    expect(vizinho(lista, "b", -1)).toBe("a");
  });
  it("ativo fora da lista: 1 dá o primeiro, -1 o último", () => {
    expect(vizinho(lista, "zz", 1)).toBe("a");
    expect(vizinho(lista, "zz", -1)).toBe("c");
    expect(vizinho(lista, null, 1)).toBe("a");
  });
  it("lista vazia dá null", () => {
    expect(vizinho([], "a", 1)).toBeNull();
  });
  it("enesimo de 1 a 9 e fora do tamanho", () => {
    expect(enesimo(lista, 1)).toBe("a");
    expect(enesimo(lista, 3)).toBe("c");
    expect(enesimo(lista, 4)).toBeNull();
    expect(enesimo(lista, 9)).toBeNull();
    expect(enesimo(lista, 0)).toBeNull();
    expect(enesimo(lista, 10)).toBeNull();
    const nove = Array.from({ length: 12 }, (_, i) => sp(`s${i}`, i + 1));
    expect(enesimo(nove, 9)).toBe("s8");
  });
});

describe("aoFechar", () => {
  const antes = [sp("a", 1), sp("b", 2), sp("c", 3)];
  it("fechar o da frente leva ao de cima", () => {
    expect(aoFechar(antes, ["a", "b"], "c")).toBe("b");
    expect(aoFechar(antes, ["a", "c"], "b")).toBe("a");
  });
  it("o primeiro leva ao de baixo", () => {
    expect(aoFechar(antes, ["b", "c"], "a")).toBe("b");
  });
  it("pula vizinhos que também sumiram", () => {
    expect(aoFechar(antes, ["a"], "c")).toBe("a");
    expect(aoFechar(antes, ["c"], "a")).toBe("c");
  });
  it("fechar quem não é o ativo dá null", () => {
    expect(aoFechar(antes, ["a", "c"], "a")).toBeNull();
    expect(aoFechar(antes, ["b", "c"], "c")).toBeNull();
  });
  it("fechar o único dá null", () => {
    expect(aoFechar([sp("a", 1)], [], "a")).toBeNull();
  });
  it("sem ativo dá null", () => {
    expect(aoFechar(antes, ["a"], null)).toBeNull();
  });
});

describe("trocarEscopo", () => {
  const A = [sp("a1", 1, "/r/a1"), sp("a2", 2, "/r/a2")];
  const B = [sp("b1", 3, "/r/b1"), sp("b2", 4, "/r/b2")];
  const todas = [...A, ...B];
  const inicial = { v: 1, escopo: null as string | null, ultimo: {} as Record<string, string> };
  const chave = (s: { id: string }) => JSON.stringify([null, `id:${s.id}`]);

  it("sem lembrança cai no primeiro", () => {
    const r = trocarEscopo(inicial, "pB", B, A[0]);
    expect(r.selecionar).toBe("b1");
    expect(r.estado.escopo).toBe("pB");
    expect(r.estado.ultimo["*"]).toBe(chave(A[0]));
  });
  it("lembra o último por escopo (ida e volta entre duas pastas e Todas)", () => {
    let est = { ...inicial, escopo: "pA" as string | null };
    // em pA, ativo a2; vai para pB
    let r = trocarEscopo(est, "pB", B, A[1]);
    expect(r.selecionar).toBe("b1");
    est = r.estado;
    // em pB, ativo b2; vai para Todas: ativo já está na lista, não seleciona
    r = trocarEscopo(est, null, todas, B[1]);
    expect(r.selecionar).toBeNull();
    est = r.estado;
    expect(est.escopo).toBeNull();
    // em Todas com ativo a1; volta para pA: a1 está em pA, nada a selecionar
    r = trocarEscopo(est, "pA", A, A[0]);
    expect(r.selecionar).toBeNull();
    est = r.estado;
    expect(est.ultimo["*"]).toBe(chave(A[0]));
    // em pA, ativo a1; vai para pB: lembrado b2
    r = trocarEscopo(est, "pB", B, A[0]);
    expect(r.selecionar).toBe("b2");
    est = r.estado;
    // volta para pA com ativo b2: lembrado a1 (o ativo quando saiu de pA pela última vez)
    r = trocarEscopo(est, "pA", A, B[1]);
    expect(r.selecionar).toBe("a1");
  });
  it("lembrança que não está na lista cai no primeiro", () => {
    const est = { ...inicial, ultimo: { pB: chave(sp("velho", 9, "/r/velho")) } };
    expect(trocarEscopo(est, "pB", B, A[0]).selecionar).toBe("b1");
  });
  it("não seleciona nada se o ativo já está no escopo novo", () => {
    expect(trocarEscopo(inicial, "pA", A, A[1]).selecionar).toBeNull();
  });
  it("escopo vazio dá null", () => {
    expect(trocarEscopo(inicial, "pVazia", [], A[0]).selecionar).toBeNull();
  });
  it("sem ativo não guarda nada e seleciona o primeiro", () => {
    const r = trocarEscopo(inicial, "pA", A, null);
    expect(r.selecionar).toBe("a1");
    expect(r.estado.ultimo).toEqual({});
  });
  it("não muda o estado recebido e usa a chave padrão (máquina e id)", () => {
    const entrada = { v: 1, escopo: "pA" as string | null, ultimo: {} };
    const r = trocarEscopo(entrada, null, todas, sp("s", 1, "/p/", "m1"));
    expect(entrada).toEqual({ v: 1, escopo: "pA", ultimo: {} });
    expect(r.estado.ultimo).toEqual({ pA: JSON.stringify(["m1", "id:s"]) });
    const r2 = trocarEscopo(entrada, null, todas, sp("k", 1, ""));
    expect(r2.estado.ultimo.pA).toBe(JSON.stringify([null, "id:k"]));
  });
});

describe("escopoSeguindo", () => {
  const est = { v: 1, escopo: "pA" as string | null, ultimo: {} };
  it("ativo fora do escopo muda para a pasta dele", () => {
    expect(escopoSeguindo(est, sp("b1", 1), "pB").escopo).toBe("pB");
  });
  it("fora de pasta vai para Todas", () => {
    expect(escopoSeguindo(est, sp("x1", 1), null).escopo).toBeNull();
  });
  it("dentro não muda (mesma referência)", () => {
    expect(escopoSeguindo(est, sp("a1", 1), "pA")).toBe(est);
  });
  it("Todas ou sem ativo não muda (mesma referência)", () => {
    const todas = { ...est, escopo: null };
    expect(escopoSeguindo(todas, sp("b1", 1), "pB")).toBe(todas);
    expect(escopoSeguindo(est, null, null)).toBe(est);
  });
  it("não muta a entrada", () => {
    escopoSeguindo(est, sp("b1", 1), "pB");
    expect(est.escopo).toBe("pA");
  });
});

describe("agentes do escopo", () => {
  const lista = [sp("s2", 1), sp("s1", 2)];
  const ag = (address: string, space: string) => ({ address, space });
  const agentes = [ag("t1", "s1"), ag("t2", "s2"), ag("t3", "s1"), ag("t4", "s9"), ag("t5", "s2")];
  it("na ordem da lista e, dentro do espaço, na de chegada", () => {
    expect(agentesDoEscopo(agentes, lista).map((a) => a.address)).toEqual(["t2", "t5", "t1", "t3"]);
  });
  it("aplica ordem gravada no espaço e põe agente novo no fim", () => {
    const ordem = { v: 1, porEspaco: { [chaveDoEspaco(sp("s1", 2))]: ["t1", "t3"] } };
    expect(agentesDoEscopo(agentes, lista, ordem as any).map((a) => a.address)).toEqual(["t2", "t5", "t1", "t3"]);
  });
  it("proximoAgente com volta", () => {
    const l = agentesDoEscopo(agentes, lista);
    expect(proximoAgente(l, "t3", 1)).toBe("t2");
    expect(proximoAgente(l, "t2", -1)).toBe("t3");
    expect(proximoAgente(l, "t2", 1)).toBe("t5");
  });
  it("sem focado na lista: 1 dá o primeiro, -1 o último; vazio dá null", () => {
    const l = agentesDoEscopo(agentes, lista);
    expect(proximoAgente(l, null, 1)).toBe("t2");
    expect(proximoAgente(l, "t4", -1)).toBe("t3");
    expect(proximoAgente([], "t1", 1)).toBeNull();
  });
});

describe("itensFora", () => {
  const fila = [
    { terminal: "t1", espaco: "a1" }, { terminal: "t2", espaco: "b1" },
    { terminal: "t3", espaco: "b1" }, { terminal: "t4", espaco: "x1" },
  ];
  const pe = (id: string) => mapa[id];
  const terminais = (l: { terminal: string }[]) => l.map((i) => i.terminal);
  it("escopo null: nada fica de fora", () => {
    expect(itensFora(fila, null, pe)).toEqual([]);
  });
  it("pasta em foco: ficam de fora os das outras pastas e os de fora de pasta, na ordem da fila", () => {
    expect(terminais(itensFora(fila, "pA", pe))).toEqual(["t2", "t3", "t4"]);
    expect(terminais(itensFora(fila, "pB", pe))).toEqual(["t1", "t4"]);
  });
  it("espaço desconhecido conta como fora de pasta", () => {
    expect(itensFora([{ terminal: "t", espaco: "?" }], "pA", () => undefined as any)).toHaveLength(1);
  });
});

describe("proximoEscopo", () => {
  it("dá a volta passando por Todas", () => {
    expect(proximoEscopo(estadoPastas, null)).toBe("pA");
    expect(proximoEscopo(estadoPastas, "pA")).toBe("pB");
    expect(proximoEscopo(estadoPastas, "pB")).toBe("pVazia");
    expect(proximoEscopo(estadoPastas, "pVazia")).toBeNull();
  });
  it("sem pastas fica em Todas; escopo inexistente conta como Todas", () => {
    expect(proximoEscopo({ pastas: [] }, null)).toBeNull();
    expect(proximoEscopo(estadoPastas, "sumiu")).toBe("pA");
  });
});

describe("vizinhoAberto", () => {
  const lista = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const dobrado = (s: { id: string }) => s.id === "b" || s.id === "c";
  it("pula os dobrados, com volta", () => {
    expect(vizinhoAberto(lista, "a", 1, dobrado)).toBe("d");
    expect(vizinhoAberto(lista, "d", -1, dobrado)).toBe("a");
    expect(vizinhoAberto(lista, "d", 1, dobrado)).toBe("a");
  });
  it("o ativo dobrado conta, e dele se anda para os abertos", () => {
    expect(vizinhoAberto(lista, "b", 1, dobrado)).toBe("d");
    expect(vizinhoAberto(lista, "b", -1, dobrado)).toBe("a");
  });
  it("ativo fora da lista: o primeiro ou o último aberto; tudo dobrado cai na lista inteira", () => {
    expect(vizinhoAberto(lista, "x", 1, dobrado)).toBe("a");
    expect(vizinhoAberto(lista, "x", -1, dobrado)).toBe("d");
    expect(vizinhoAberto(lista, "x", 1, () => true)).toBe("a");
    expect(vizinhoAberto([], "a", 1, dobrado)).toBeNull();
  });
});
