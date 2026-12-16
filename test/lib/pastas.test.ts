import { describe, expect, it } from "vitest";
import {
  adicionarRegra, apagarPasta, atribuir, caminhoDoEspaco, chaveAntigaDoEspaco, chaveDaPasta, chaveDoEspaco, ehChaveDeId, criarPasta, dentro, dobrarEspaco, dobrarPasta, espacoEstaDobrado,
  gerarIdPasta, lerPastas, pastaInicial, migrarEscopo, migrarPerfis, moverPasta, mudarCor, pastaDoEspaco, removerRegra, renomearPasta,
  soltarAtribuicao,
} from "../../mod/jsmd-herdr/lib/pastas.js";

const congelar = <T,>(v: T): T => {
  if (v && typeof v === "object") for (const x of Object.values(v)) congelar(x);
  return Object.freeze(v);
};
const geradorDe = () => { let n = 0; return () => `p-id${String(++n).padStart(6, "0")}`; };
const esp = (id: string, folder: string, extra: Record<string, unknown> = {}) => ({ id, name: id, folder, machine: null, ...extra });
const vazio = () => lerPastas(null);

function comPastas(...nomes: string[]) {
  const g = geradorDe();
  let e: any = vazio();
  for (const n of nomes) e = criarPasta(e, { nome: n }, g);
  return e;
}
const ids = (e: any) => e.pastas.map((p: any) => p.id);

describe("chaves e dentro", () => {
  it("chaveDoEspaco: máquina e id, com ou sem pasta (HERDR-77)", () => {
    expect(chaveDoEspaco(esp("s1", "/r/app"))).toBe('[null,"id:s1"]');
    expect(chaveDoEspaco(esp("s1", "/", { machine: "w" }))).toBe('["w","id:s1"]');
    expect(chaveDoEspaco(esp("s5", ""))).toBe('[null,"id:s5"]');
  });
  it("chaveAntigaDoEspaco: a da pasta (até a v0.2.0), sem barra final; sem pasta, a do id", () => {
    expect(chaveAntigaDoEspaco(esp("s1", "/r/app/"))).toBe('[null,"/r/app"]');
    expect(chaveAntigaDoEspaco(esp("s1", "/", { machine: "w" }))).toBe('["w","/"]');
    expect(chaveAntigaDoEspaco(esp("s5", ""))).toBe('[null,"id:s5"]');
    expect(ehChaveDeId('[null,"id:s1"]')).toBe(true);
    expect(ehChaveDeId('[null,"/r/app"]')).toBe(false);
    expect(ehChaveDeId("lixo")).toBe(false);
  });
  it("pastaDoEspaco: a atribuição pelo id vence; sem ela, a da chave antiga ainda vale (até a migração)", () => {
    const e = { ...comPastas("A", "B"), atribuicoes: { '[null,"/r/app"]': "p-id000001" } };
    expect(pastaDoEspaco(e, esp("s1", "/r/app"))).toEqual({ pasta: "p-id000001", por: "arrasto" });
    const e2 = { ...e, atribuicoes: { ...e.atribuicoes, '[null,"id:s1"]': "p-id000002" } };
    expect(pastaDoEspaco(e2, esp("s1", "/r/app"))).toEqual({ pasta: "p-id000002", por: "arrasto" });
  });
  it("dois espaços na mesma pasta têm chaves diferentes (HERDR-77)", () => {
    expect(chaveDoEspaco(esp("s1", "/a"))).not.toBe(chaveDoEspaco(esp("s2", "/a")));
    expect(chaveDoEspaco(esp("s1", "/a", { machine: "w" }))).not.toBe(chaveDoEspaco(esp("s2", "/a", { machine: "w" })));
  });
  it("chaveDaPasta", () => {
    expect(chaveDaPasta(null, "/a/b/")).toBe('[null,"/a/b"]');
    expect(chaveDaPasta("w", "/a")).toBe('["w","/a"]');
  });
  it("dentro: igual, filho, irmão de prefixo parecido, raiz, vazio", () => {
    expect(dentro("/a", "/a")).toBe(true);
    expect(dentro("/a/b", "/a")).toBe(true);
    expect(dentro("/a/b", "/a/")).toBe(true);
    expect(dentro("/ab", "/a")).toBe(false);
    expect(dentro("/a", "/a/b")).toBe(false);
    expect(dentro("/qualquer/coisa", "/")).toBe(true);
    expect(dentro("/", "/")).toBe(true);
    expect(dentro("", "/a")).toBe(false);
    expect(dentro(null as any, "/a")).toBe(false);
  });
});

describe("lerPastas", () => {
  it("lixo vira estado vazio sem lançar", () => {
    for (const x of [null, undefined, 3, "x", [], { pastas: 7, atribuicoes: [], migrados: "h2f" }]) {
      expect(lerPastas(x)).toEqual({ v: 1, pastas: [], atribuicoes: {}, migrados: [], espacosDobrados: [], guardados: [] });
    }
  });
  it("descarta pasta sem id válido ou repetida, regra malformada, atribuição a pasta inexistente", () => {
    const e = lerPastas({
      pastas: [
        { id: "p-aaaaaaaa", nome: "  A  ", cor: "ansi2", dobrada: true, regras: [{ tipo: "caminho", caminho: "/x/" }, { tipo: "caminho" }, { tipo: "repo", repo: "" }, 4, { tipo: "xis" }, { tipo: "caminho", caminho: "/x" }] },
        { id: "p-aaaaaaaa", nome: "dup" },
        { id: "sem-prefixo", nome: "x" },
        null,
        { id: "p-bbbbbbbb", nome: "", cor: "vermelho", regras: [{ tipo: "maquina", maquina: "w" }, { tipo: "repo", repo: "r-1" }] },
        { id: "p-cccccccc", nome: "x".repeat(60) },
      ],
      atribuicoes: { k1: "p-aaaaaaaa", k2: "p-fantasma", k3: null, k4: 5 },
      migrados: ["h2f", "h2f", 3],
    });
    expect(e.pastas.map((p: any) => p.id)).toEqual(["p-aaaaaaaa", "p-bbbbbbbb", "p-cccccccc"]);
    expect(e.pastas[0]).toEqual({ id: "p-aaaaaaaa", nome: "A", cor: "ansi2", dobrada: true, regras: [{ tipo: "caminho", caminho: "/x", maquina: null }] });
    expect(e.pastas[1]).toMatchObject({ nome: "Pasta", cor: "ansi4", dobrada: false });
    expect(e.pastas[1].regras).toEqual([{ tipo: "maquina", maquina: "w" }, { tipo: "repo", repo: "r-1" }]);
    expect(e.pastas[2].nome).toHaveLength(40);
    expect(e.atribuicoes).toEqual({ k1: "p-aaaaaaaa", k3: null });
    expect(e.migrados).toEqual(["h2f"]);
  });
  it("sobrevive à ida e volta por JSON, inclusive a atribuição null", () => {
    let e = comPastas("A");
    e = atribuir(e, '[null,"/x"]', null);
    e = atribuir(e, '[null,"/y"]', ids(e)[0]);
    const volta = lerPastas(JSON.parse(JSON.stringify(e)));
    expect(volta).toEqual(e);
    expect((volta.atribuicoes as Record<string, unknown>)['[null,"/x"]']).toBeNull();
  });
});

describe("caminhoDoEspaco", () => {
  const abas = [{ id: "t1" }, { id: "t2" }];
  it("usa o folder quando existe", () => {
    expect(caminhoDoEspaco(esp("s", "/r/app", { tabs: abas }), [{ tab: "t1", terminal: "x", cwd: "/outro" }], "/home")).toBe("/r/app");
  });
  it("sem folder: cwd do primeiro painel com terminal das abas do espaço", () => {
    const paineis = [
      { tab: "t9", terminal: "z", cwd: "/de-outro-espaco" },
      { tab: "t1", terminal: null, cwd: "/sem-terminal" },
      { tab: "t2", terminal: "a", cwd: "/r/b" },
      { tab: "t1", terminal: "b", cwd: "/r/c" },
    ];
    expect(caminhoDoEspaco(esp("s", "", { tabs: abas }), paineis, "/home")).toBe("/r/b");
  });
  it("sem nada: a casa", () => {
    expect(caminhoDoEspaco(esp("s", "", { tabs: abas }), [], "/home")).toBe("/home");
    expect(caminhoDoEspaco(esp("s", ""), undefined as any, "/home")).toBe("/home");
  });
});

describe("pastaDoEspaco", () => {
  const regraCaminho = (e: any, i: number, caminho: string, maquina: string | null = null) => adicionarRegra(e, ids(e)[i], { tipo: "caminho", caminho, maquina });
  const quem = (e: any, s: any, ctx: any) => pastaDoEspaco(e, s, ctx);

  it("sem regra nem atribuição: nenhuma", () => {
    expect(quem(comPastas("A"), esp("s", "/x"), { caminho: "/x" })).toEqual({ pasta: null, por: null });
  });
  it("a mais específica vence: caminho /r/app contra /r", () => {
    let e = comPastas("Larga", "Funda");
    e = regraCaminho(e, 0, "/r/app");
    e = regraCaminho(e, 1, "/r"); // Funda é a mais larga, de propósito
    const [a, b] = ids(e);
    expect(quem(e, esp("s", "/r/app/x"), { caminho: "/r/app/x" })).toEqual({ pasta: a, por: "caminho" });
    expect(quem(e, esp("s", "/r/outro"), { caminho: "/r/outro" })).toEqual({ pasta: b, por: "caminho" });
  });
  it("regra com * num trecho casa um nível só, e a especificidade ignora o *", () => {
    let e = comPastas("Clientes", "Code");
    e = regraCaminho(e, 0, "/h/code/cliente-*");
    e = regraCaminho(e, 1, "/h/code");
    const [a, b] = ids(e);
    expect(quem(e, esp("s", "/h/code/cliente-a"), { caminho: "/h/code/cliente-a" })).toEqual({ pasta: a, por: "caminho" });
    expect(quem(e, esp("s", "/h/code/cliente-b/api/src"), { caminho: "/h/code/cliente-b/api/src" }).pasta).toBe(a);
    expect(quem(e, esp("s", "/h/code/outro"), { caminho: "/h/code/outro" }).pasta).toBe(b);
    expect(quem(e, esp("s", "/h/code/sub/cliente-a"), { caminho: "/h/code/sub/cliente-a" }).pasta).toBe(b); // * não atravessa /
    expect(quem(e, esp("s", "/h/code/clientes"), { caminho: "/h/code/clientes" }).pasta).toBe(b);
  });
  it("* no meio: /h/*/app casa /h/x/app/y mas não /h/x/y/app", () => {
    const e = regraCaminho(comPastas("A"), 0, "/h/*/app");
    expect(quem(e, esp("s", "/h/x/app/y"), { caminho: "/h/x/app/y" }).pasta).toBe(ids(e)[0]);
    expect(quem(e, esp("s", "/h/x/y/app"), { caminho: "/h/x/y/app" }).pasta).toBeNull();
    expect(quem(e, esp("s", "/h/x"), { caminho: "/h/x" }).pasta).toBeNull();
  });
  it("a ordem das pastas não decide quando os pesos diferem", () => {
    let e = comPastas("A", "B");
    e = regraCaminho(e, 0, "/r");
    e = regraCaminho(e, 1, "/r/app");
    expect(quem(e, esp("s", "/r/app/x"), { caminho: "/r/app/x" }).pasta).toBe(ids(e)[1]);
  });
  it("repo (topo /r/app) contra caminho /r e contra caminho /r/app/sub", () => {
    let e = comPastas("Caminho larga", "Repo", "Caminho funda");
    e = regraCaminho(e, 0, "/r");
    e = adicionarRegra(e, ids(e)[1], { tipo: "repo", repo: "r-1" });
    e = regraCaminho(e, 2, "/r/app/sub");
    const [larga, repo, funda] = ids(e);
    const ctx = { repo: { id: "r-1", topo: "/r/app" } };
    expect(quem(e, esp("s", "/r/app"), { ...ctx, caminho: "/r/app" })).toEqual({ pasta: repo, por: "repo" });
    expect(quem(e, esp("s", "/r/app/sub/x"), { ...ctx, caminho: "/r/app/sub/x" })).toEqual({ pasta: funda, por: "caminho" });
    expect(quem(e, esp("s", "/r/app"), { caminho: "/r/app", repo: { id: "r-2", topo: "/r/app" } })).toEqual({ pasta: larga, por: "caminho" });
    expect(quem(e, esp("s", "/r/app"), { caminho: "/r/app", repo: null })).toEqual({ pasta: larga, por: "caminho" });
  });
  it("a máquina perde para tudo", () => {
    let e = comPastas("Maq", "Raiz", "Repo");
    e = adicionarRegra(e, ids(e)[0], { tipo: "maquina", maquina: null });
    e = regraCaminho(e, 1, "/");
    e = adicionarRegra(e, ids(e)[2], { tipo: "repo", repo: "r-1" });
    const [maq, raiz, repo] = ids(e);
    expect(quem(e, esp("s", "/x"), { caminho: "/x" })).toEqual({ pasta: raiz, por: "caminho" });
    expect(quem(e, esp("s", "/x"), { caminho: "/x", repo: { id: "r-1", topo: "/x" } })).toEqual({ pasta: repo, por: "repo" });
    const so = apagarPasta(apagarPasta(e, raiz), repo);
    expect(quem(so, esp("s", "/x"), { caminho: "/x" })).toEqual({ pasta: maq, por: "maquina" });
  });
  it("empate: caminho = topo do repo, o caminho vence (mesmo com o repo numa pasta que vem antes)", () => {
    let e = comPastas("Repo", "Caminho");
    e = adicionarRegra(e, ids(e)[0], { tipo: "repo", repo: "r-1" });
    e = regraCaminho(e, 1, "/r/app");
    expect(quem(e, esp("s", "/r/app"), { caminho: "/r/app", repo: { id: "r-1", topo: "/r/app" } })).toEqual({ pasta: ids(e)[1], por: "caminho" });
  });
  it("empate entre pastas: a que vem antes na ordem", () => {
    let e = comPastas("A", "B");
    e = regraCaminho(e, 0, "/r");
    e = regraCaminho(e, 1, "/r");
    // a mesma regra numa pasta só: a B ficou com ela; usa regras de mesmo peso diferentes
    e = regraCaminho(e, 0, "/q");
    e = regraCaminho(e, 1, "/q", "w");
    let f = comPastas("A", "B");
    f = adicionarRegra(f, ids(f)[1], { tipo: "maquina", maquina: null });
    f = adicionarRegra(f, ids(f)[0], { tipo: "maquina", maquina: "w" });
    expect(quem(f, esp("s", "/x"), { caminho: "/x" }).pasta).toBe(ids(f)[1]);
    // duas pastas, regras de repo diferentes casando no mesmo repo não existe; o empate de peso vem de caminhos iguais em pastas distintas, montado à mão:
    const g = lerPastas({ pastas: [{ id: "p-aaaaaaaa", nome: "A", regras: [{ tipo: "caminho", caminho: "/r" }] }, { id: "p-bbbbbbbb", nome: "B", regras: [{ tipo: "caminho", caminho: "/r" }] }] });
    expect(quem(g, esp("s", "/r/x"), { caminho: "/r/x" }).pasta).toBe("p-aaaaaaaa");
    const h = lerPastas({ pastas: [{ id: "p-bbbbbbbb", nome: "B", regras: [{ tipo: "caminho", caminho: "/r" }] }, { id: "p-aaaaaaaa", nome: "A", regras: [{ tipo: "caminho", caminho: "/r" }] }] });
    expect(quem(h, esp("s", "/r/x"), { caminho: "/r/x" }).pasta).toBe("p-bbbbbbbb");
  });
  it("caminho de outra máquina não casa; a máquina da regra tem de ser a do espaço", () => {
    let e = comPastas("A");
    e = regraCaminho(e, 0, "/r", "w");
    expect(quem(e, esp("s", "/r/x", { machine: "w" }), { caminho: "/r/x" }).pasta).toBe(ids(e)[0]);
    expect(quem(e, esp("s", "/r/x"), { caminho: "/r/x" })).toEqual({ pasta: null, por: null });
    expect(quem(e, esp("s", "/r/x", { machine: "outra" }), { caminho: "/r/x" }).pasta).toBeNull();
    let m = comPastas("M");
    m = adicionarRegra(m, ids(m)[0], { tipo: "maquina", maquina: "w" });
    expect(quem(m, esp("s", "/x", { machine: "w" }), { caminho: "/x" }).por).toBe("maquina");
    expect(quem(m, esp("s", "/x"), { caminho: "/x" }).pasta).toBeNull();
  });
  it("/a não contém /ab; / contém tudo", () => {
    let e = comPastas("A", "Tudo");
    e = regraCaminho(e, 0, "/a");
    e = regraCaminho(e, 1, "/");
    expect(quem(e, esp("s", "/ab"), { caminho: "/ab" }).pasta).toBe(ids(e)[1]);
    expect(quem(e, esp("s", "/a/b"), { caminho: "/a/b" }).pasta).toBe(ids(e)[0]);
  });
  it("sem caminho conhecido, regra de caminho não casa", () => {
    let e = comPastas("A");
    e = regraCaminho(e, 0, "/");
    expect(quem(e, esp("s", ""), { caminho: null }).pasta).toBeNull();
    expect(quem(e, esp("s", ""), undefined as any).pasta).toBeNull();
  });
  it("o arrasto vence a regra; arrasto para null persiste mesmo com regra casando e sobrevive ao JSON", () => {
    let e = comPastas("A", "B");
    e = regraCaminho(e, 0, "/r");
    const s = esp("s", "/r/x");
    const k = chaveDoEspaco(s);
    const [a, b] = ids(e);
    expect(quem(e, s, { caminho: "/r/x" }).pasta).toBe(a);
    const paraB = atribuir(e, k, b);
    expect(quem(paraB, s, { caminho: "/r/x" })).toEqual({ pasta: b, por: "arrasto" });
    const fora = atribuir(e, k, null);
    expect(quem(fora, s, { caminho: "/r/x" })).toEqual({ pasta: null, por: "arrasto" });
    const lido = lerPastas(JSON.parse(JSON.stringify(fora)));
    expect(quem(lido, s, { caminho: "/r/x" })).toEqual({ pasta: null, por: "arrasto" });
    expect(quem(soltarAtribuicao(lido, k), s, { caminho: "/r/x" })).toEqual({ pasta: a, por: "caminho" });
  });
  it("renomear espaço não muda a chave; renomear pasta não solta nada; apagar pasta devolve às regras", () => {
    let e = comPastas("A", "B");
    e = regraCaminho(e, 0, "/r");
    const s = esp("s", "/r/x");
    const [a, b] = ids(e);
    e = atribuir(e, chaveDoEspaco(s), b);
    expect(chaveDoEspaco({ ...s, name: "outro nome" })).toBe(chaveDoEspaco(s));
    expect(quem(e, { ...s, name: "outro nome" }, { caminho: "/r/x" }).pasta).toBe(b);
    const ren = renomearPasta(e, b, "Nova");
    expect(quem(ren, s, { caminho: "/r/x" })).toEqual({ pasta: b, por: "arrasto" });
    expect(Object.keys(ren.atribuicoes)).toHaveLength(1);
    const sem = apagarPasta(e, b);
    expect(sem.atribuicoes).toEqual({});
    expect(quem(sem, s, { caminho: "/r/x" })).toEqual({ pasta: a, por: "caminho" });
    const semA = apagarPasta(sem, a);
    expect(quem(semA, s, { caminho: "/r/x" })).toEqual({ pasta: null, por: null });
  });
  it("apagar pasta mantém o arrasto para null de outros espaços", () => {
    let e = comPastas("A");
    e = atribuir(e, "k", null);
    expect(apagarPasta(e, ids(e)[0]).atribuicoes).toEqual({ k: null });
  });
});

describe("edição", () => {
  it("criarPasta: id do gerador, cor padrão ou dada, nome limpo; recusa vazio e repetido sem caixa", () => {
    let e = criarPasta(vazio(), { nome: "  Infra ", cor: "ansi2" }, geradorDe());
    expect(e.pastas[0]).toEqual({ id: "p-id000001", nome: "Infra", cor: "ansi2", dobrada: false, regras: [] });
    expect(criarPasta(e, { nome: "x", cor: "azul" }, geradorDe()).pastas[1].cor).toBe("ansi4");
    expect(() => criarPasta(e, { nome: "INFRA" }, geradorDe())).toThrow(/Já existe/);
    expect(() => criarPasta(e, { nome: "   " }, geradorDe())).toThrow(/nome/);
  });
  it("criarPasta não repete id que já existe", () => {
    const e = criarPasta(vazio(), { nome: "A" }, () => "p-igual");
    const seq = ["p-igual", "p-outro"];
    expect(criarPasta(e, { nome: "B" }, () => seq.shift()!).pastas[1].id).toBe("p-outro");
  });
  it("o gerador padrão produz p- + 8", () => {
    expect(gerarIdPasta()).toMatch(/^p-[a-z0-9]{8}$/);
    expect(criarPasta(vazio(), { nome: "A" }).pastas[0].id).toMatch(/^p-[a-z0-9]{8}$/);
  });
  it("renomear, mudar cor, dobrar", () => {
    let e = comPastas("A", "B");
    const [a, b] = ids(e);
    expect(renomearPasta(e, a, "C").pastas[0].nome).toBe("C");
    expect(renomearPasta(e, a, "a").pastas[0].nome).toBe("a"); // a si mesma, só a caixa
    expect(() => renomearPasta(e, a, "b")).toThrow(/Já existe/);
    expect(() => renomearPasta(e, a, "")).toThrow();
    expect(() => renomearPasta(e, "p-nao", "X")).toThrow(/não encontrada/);
    expect(mudarCor(e, b, "ansi13").pastas[1].cor).toBe("ansi13");
    expect(() => mudarCor(e, b, "rosa")).toThrow(/Cor/);
    expect(dobrarPasta(e, a, true).pastas[0].dobrada).toBe(true);
    expect(dobrarPasta(dobrarPasta(e, a, true), a, false).pastas[0].dobrada).toBe(false);
  });
  it("moverPasta reordena e limita o índice", () => {
    const e = comPastas("A", "B", "C");
    const [a, b, c] = ids(e);
    expect(ids(moverPasta(e, a, 2))).toEqual([b, c, a]);
    expect(ids(moverPasta(e, c, 0))).toEqual([c, a, b]);
    expect(ids(moverPasta(e, a, 99))).toEqual([b, c, a]);
    expect(ids(moverPasta(e, c, -5))).toEqual([c, a, b]);
    expect(() => moverPasta(e, "p-nao", 0)).toThrow();
  });
  it("atribuir recusa pasta inexistente; soltar volta às regras e é neutro sem atribuição", () => {
    const e = comPastas("A");
    expect(() => atribuir(e, "k", "p-nao")).toThrow(/não encontrada/);
    expect(soltarAtribuicao(atribuir(e, "k", ids(e)[0]), "k").atribuicoes).toEqual({});
    expect(soltarAtribuicao(e, "k")).toBe(e);
  });
  it("adicionarRegra: normaliza, não repete, tira de outra pasta; recusa inválida", () => {
    let e = comPastas("A", "B");
    const [a, b] = ids(e);
    e = adicionarRegra(e, a, { tipo: "caminho", caminho: "/r/", maquina: undefined });
    expect(e.pastas[0].regras).toEqual([{ tipo: "caminho", caminho: "/r", maquina: null }]);
    e = adicionarRegra(e, a, { tipo: "caminho", caminho: "/r" });
    expect(e.pastas[0].regras).toHaveLength(1);
    e = adicionarRegra(e, b, { tipo: "caminho", caminho: "/r" });
    expect(e.pastas[0].regras).toEqual([]);
    expect(e.pastas[1].regras).toHaveLength(1);
    e = adicionarRegra(e, a, { tipo: "caminho", caminho: "/r", maquina: "w" }); // outra máquina é outra regra
    expect(e.pastas[0].regras).toHaveLength(1);
    expect(e.pastas[1].regras).toHaveLength(1);
    expect(() => adicionarRegra(e, a, { tipo: "caminho" })).toThrow(/inválida/);
    expect(() => adicionarRegra(e, a, null)).toThrow();
    expect(() => adicionarRegra(e, "p-nao", { tipo: "maquina" })).toThrow();
  });
  it("removerRegra por índice", () => {
    let e = comPastas("A");
    const a = ids(e)[0];
    e = adicionarRegra(adicionarRegra(e, a, { tipo: "maquina", maquina: null }), a, { tipo: "repo", repo: "r-1" });
    expect(removerRegra(e, a, 0).pastas[0].regras).toEqual([{ tipo: "repo", repo: "r-1" }]);
    expect(() => removerRegra(e, a, 2)).toThrow(/não encontrada/);
    expect(() => removerRegra(e, a, -1)).toThrow();
  });
  it("as edições não alteram o estado recebido", () => {
    const e = congelar(comPastas("A", "B"));
    const a = e.pastas[0].id;
    expect(() => {
      let x: any = atribuir(e, "k", a);
      x = adicionarRegra(x, a, { tipo: "maquina" });
      x = dobrarPasta(x, a, true);
      x = mudarCor(x, a, "ansi1");
      x = renomearPasta(x, a, "Z");
      x = moverPasta(x, a, 1);
      x = removerRegra(x, a, 0);
      x = soltarAtribuicao(x, "k");
      apagarPasta(x, a);
      criarPasta(x, { nome: "N" });
    }).not.toThrow();
  });
});

describe("migração da H2f", () => {
  it("as pastas migradas revezam as cores", () => {
    const r = migrarPerfis(lerPastas(null), { perfis: [{ id: "a", nome: "A", tipo: "grupo", espacos: [] }, { id: "b", nome: "B", tipo: "maquina", maquina: null }] });
    const [a, b] = r.pastas.map((p: any) => p.cor);
    expect(a).not.toBe(b);
  });
  const perfis = () => ({
    perfis: [
      { id: "infra", nome: "Infra", tipo: "grupo", maquina: null, espacos: ['[null,"/r/jsmd"]', '[null,"/r/dotfiles"]'] },
      { id: "projetos", nome: "Projetos", tipo: "maquina", maquina: null, espacos: [] },
      { id: "trab", nome: "Trabalho", tipo: "maquina", maquina: "trabalho", espacos: [] },
    ],
    ativo: "infra",
    ultimo: { infra: '[null,"/r/jsmd"]', "*": '[null,"/r/x"]', fantasma: "y", projetos: 3 },
  });

  it("grupo vira atribuições; máquina vira regra de máquina; ids p-h2f-<id>", () => {
    const e = migrarPerfis(vazio(), congelar(perfis()));
    expect(ids(e)).toEqual(["p-h2f-infra", "p-h2f-projetos", "p-h2f-trab"]);
    expect(e.pastas.map((p: any) => p.nome)).toEqual(["Infra", "Projetos", "Trabalho"]);
    expect(e.pastas[0].regras).toEqual([]);
    expect(e.pastas[1].regras).toEqual([{ tipo: "maquina", maquina: null }]);
    expect(e.pastas[2].regras).toEqual([{ tipo: "maquina", maquina: "trabalho" }]);
    expect(e.atribuicoes).toEqual({ '[null,"/r/jsmd"]': "p-h2f-infra", '[null,"/r/dotfiles"]': "p-h2f-infra" });
    expect(e.migrados).toEqual(["h2f"]);
    // o resultado: grupo ganha da máquina de menor especificidade
    expect(pastaDoEspaco(e, esp("a", "/r/jsmd"), { caminho: "/r/jsmd" })).toEqual({ pasta: "p-h2f-infra", por: "arrasto" });
    expect(pastaDoEspaco(e, esp("b", "/r/outro"), { caminho: "/r/outro" })).toEqual({ pasta: "p-h2f-projetos", por: "maquina" });
  });
  it("nome repetido ganha (2), (3); respeita pastas já existentes e o limite de 40", () => {
    const base = comPastas("Infra", "infra (2)", "x".repeat(40));
    const e = migrarPerfis(base, { perfis: [{ id: "a", nome: "Infra" }, { id: "b", nome: "Infra" }, { id: "c", nome: "x".repeat(40) }] });
    const nomes = e.pastas.map((p: any) => p.nome);
    expect(nomes.slice(3, 5)).toEqual(["Infra (3)", "Infra (4)"]);
    expect(nomes[5]).toHaveLength(40);
    expect(nomes[5].endsWith(" (2)")).toBe(true);
  });
  it("atribuição existente não é trocada (nem a null)", () => {
    let base = comPastas("Minha");
    base = atribuir(base, '[null,"/r/jsmd"]', ids(base)[0]);
    base = atribuir(base, '[null,"/r/dotfiles"]', null);
    const e = migrarPerfis(base, perfis());
    expect(e.atribuicoes['[null,"/r/jsmd"]']).toBe(ids(base)[0]);
    expect(e.atribuicoes['[null,"/r/dotfiles"]']).toBeNull();
    expect(ids(e)).toContain("p-h2f-infra");
  });
  it("com a marca ou sem perfis devolve o mesmo estado", () => {
    const marcado = lerPastas({ pastas: [], migrados: ["h2f"] });
    expect(migrarPerfis(marcado, perfis())).toBe(marcado);
    const v = vazio();
    expect(migrarPerfis(v, { perfis: [] })).toBe(v);
    expect(migrarPerfis(v, { perfis: [{ id: "Inválido!", nome: "x" }] })).toBe(v);
  });
  it("rodar duas vezes dá o mesmo resultado, com e sem a marca", () => {
    const p = perfis();
    const um = migrarPerfis(vazio(), p);
    expect(migrarPerfis(um, p)).toEqual(um);
    const semMarca = { ...um, migrados: [] };
    expect(migrarPerfis(semMarca, p)).toEqual(um);
    // com edição do usuário no meio: pasta migrada renomeada e espaço arrastado não voltam atrás
    let editado = renomearPasta(semMarca, "p-h2f-infra", "Minha infra");
    editado = atribuir(editado, '[null,"/r/jsmd"]', "p-h2f-projetos");
    expect(migrarPerfis(editado, p)).toEqual({ ...editado, migrados: ["h2f"] });
  });
  it("não altera a entrada (congelada) e aceita lixo sem quebrar", () => {
    const estado = congelar(vazio());
    const raw = congelar(perfis());
    expect(() => migrarPerfis(estado, raw)).not.toThrow();
    expect(() => migrarEscopo(raw)).not.toThrow();
    for (const lixo of [null, undefined, 5, "x", [], { perfis: "x" }, { perfis: [null, 3, { id: 4 }] }, { perfis: [{ id: "a", nome: 7, espacos: "x" }] }]) {
      expect(() => migrarPerfis(vazio(), lixo)).not.toThrow();
      expect(() => migrarEscopo(lixo)).not.toThrow();
    }
    const raro = migrarPerfis(vazio(), { perfis: [{ id: "a", nome: 7, espacos: "x" }] });
    expect(raro.pastas[0]).toMatchObject({ id: "p-h2f-a", nome: "7" });
  });
  it("migrarEscopo: ativo e ultimo ganham o prefixo; * fica; lixo some", () => {
    expect(migrarEscopo(perfis())).toEqual({
      v: 1,
      escopo: "p-h2f-infra",
      ultimo: { "p-h2f-infra": '[null,"/r/jsmd"]', "*": '[null,"/r/x"]' },
    });
    expect(migrarEscopo({ perfis: [{ id: "a", nome: "A" }], ativo: "zzz" }).escopo).toBeNull();
    expect(migrarEscopo(null)).toEqual({ v: 1, escopo: null, ultimo: {} });
  });
});

describe("pastaInicial (de onde nasce o espaço novo de uma pasta)", () => {
  const casa = "/casa";
  const p = (regras: any[] = []) => ({ id: "p-x", regras });
  it("a primeira regra de caminho desta máquina vence", () => {
    expect(pastaInicial({ pasta: p([{ tipo: "repo", repo: "r-1" }, { tipo: "caminho", caminho: "/r/a", maquina: "nuvem" }, { tipo: "caminho", caminho: "/r/b", maquina: null }]), cwdFocado: "/x", focadoNaPasta: true, caminhoLembrado: "/y", casa })).toBe("/r/b");
  });
  it("sem regra: a pasta do terminal em foco, se ele é desta pasta", () => {
    expect(pastaInicial({ pasta: p(), cwdFocado: "/x/y", focadoNaPasta: true, caminhoLembrado: "/y", casa })).toBe("/x/y");
  });
  it("terminal em foco de outra pasta: o caminho do último espaço da pasta", () => {
    expect(pastaInicial({ pasta: p(), cwdFocado: "/x/y", focadoNaPasta: false, caminhoLembrado: "/y", casa })).toBe("/y");
  });
  it("sem nada: a casa; e fora de pasta (null) usa o terminal em foco", () => {
    expect(pastaInicial({ pasta: p(), cwdFocado: null, focadoNaPasta: false, caminhoLembrado: null, casa })).toBe("/casa");
    expect(pastaInicial({ pasta: null, cwdFocado: "/z", focadoNaPasta: false, caminhoLembrado: null, casa })).toBe("/z");
  });
});

describe("dobrar espaço", () => {
  it("grava e lê espacosDobrados pela chave estável", () => {
    const k = chaveDoEspaco(esp("s1", "/a"));
    let e = vazio();
    e = dobrarEspaco(e, k, true);
    expect(espacoEstaDobrado(e, k)).toBe(true);
    expect(lerPastas(JSON.parse(JSON.stringify(e))).espacosDobrados).toEqual([k]);
    e = dobrarEspaco(e, k, false);
    expect(e.espacosDobrados).toEqual([]);
  });
  it("a chave de um espaço fechado fica: se ele voltar, volta dobrado; ler de novo não a perde", () => {
    const k = chaveDoEspaco(esp("s1", "/a"));
    const e = dobrarEspaco(vazio(), k, true);
    expect(lerPastas(JSON.parse(JSON.stringify(e))).espacosDobrados).toEqual([k]);
    expect(dobrarEspaco(e, k, true)).toBe(e);
  });
});
