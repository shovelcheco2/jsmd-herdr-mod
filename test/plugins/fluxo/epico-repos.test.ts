// G02 (HERDR-141): o épico com vários repositórios (`repos`), `espaco`, `pasta-gestor` e `## Contexto`; o ticket com
// `repos`, `worktrees` e `branches` paralelos (e `worktree`/`branch` derivados do primeiro par); iniciar com listas e
// reconciliar por repositório.
import { describe, expect, it } from "vitest";
import * as modelo from "../../../mod/jsmd-herdr/plugins/fluxo/epico.js";

const {
  definirContexto, definirEspaco, definirPastaGestor, definirRepos, escrever, iniciar, ler, mover, novoEpico, novoTicket, reconciliar, reposDoTicket, resumo,
} = modelo as any;

const AGORA = "2026-12-15T10:00:00.000Z";
const t = (e: any, id: string) => e.tickets.find((x: any) => x.id === id);
const volta = (e: any) => ler(escrever(e));

function completo() {
  return novoEpico({
    id: "a", titulo: "Loja", pasta: "p", repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", contexto: "links: https://x/y\n```\ncódigo\n```", agora: AGORA,
  });
}

describe("G02 modelo: frontmatter e ## Contexto", () => {
  it("repos, espaco, pasta-gestor e o contexto voltam idênticos", () => {
    const e = volta(completo());
    expect(e).toMatchObject({ repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", contexto: "links: https://x/y\n```\ncódigo\n```" });
    const texto = escrever(completo());
    expect(texto).toContain('repos: ["/r/front","/r/back"]');
    expect(texto).toContain("## Contexto");
    expect(texto).toContain("````contexto");
    expect(volta(e)).toEqual(e);
  });

  it("caminho com vírgula e com dois-pontos sobrevive", () => {
    const e = volta(novoEpico({ id: "a", titulo: "x", pasta: "p", repos: ["/r/a,b", "/r/c:d"], pastaGestor: "/g: x", agora: AGORA }));
    expect(e.repos).toEqual(["/r/a,b", "/r/c:d"]);
    expect(e.pastaGestor).toBe("/g: x");
  });

  it("lê repos escrito à mão separado por vírgula; o que não é absoluto fica guardado como repos-lido", () => {
    const e = ler("---\nid: a\npasta: p\nrepos: /r/a, /r/b\n---\n# A\n\n## Tickets\n");
    expect(e.repos).toEqual(["/r/a", "/r/b"]);
    const ruim = ler("---\nid: a\npasta: p\nrepos: /r/a, relativo\npasta-gestor: x/y\n---\n# A\n\n## Tickets\n");
    expect(ruim.repos).toEqual(["/r/a"]);
    expect(ruim.pastaGestor).toBe("");
    expect(ruim.extrasFrente).toEqual([["repos-lido", "/r/a, relativo"], ["pasta-gestor-lida", "x/y"]]);
    expect(escrever(ruim)).toContain("repos-lido: /r/a, relativo");
  });

  it("um ## Contexto escrito à mão (sem cerca) vira o contexto", () => {
    const e = ler("---\nid: a\npasta: p\n---\n# A\n\n## Contexto\n\nveja o doc\n\n## Outra\n\nfica\n\n## Tickets\n");
    expect(e.contexto).toBe("veja o doc");
    expect(e.secoes).toEqual([{ cabeca: "## Outra", linhas: ["fica"] }]);
  });

  it("arquivo antigo sem os campos novos: vazios, sem erro, e o que é desconhecido continua", () => {
    const antigo = "---\nid: a\npasta: p\ncor: azul\n---\n# A\n\n## Notas\n\nminhas\n\n## Tickets\n";
    const e = ler(antigo);
    expect(e).toMatchObject({ repos: [], espaco: "", pastaGestor: "", contexto: "" });
    const de = ler(escrever(e));
    expect(de.extrasFrente).toEqual([["cor", "azul"]]);
    expect(de.secoes).toEqual([{ cabeca: "## Notas", linhas: ["minhas"] }]);
  });

  it("o resumo traz repos, espaco, pastaGestor e temContexto (sem o texto)", () => {
    const r = resumo(completo());
    expect(r).toMatchObject({ repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", temContexto: true });
    expect(JSON.stringify(r)).not.toContain("links:");
    expect(resumo(novoEpico({ id: "b", titulo: "b", pasta: "p" })).temContexto).toBe(false);
  });

  it("definirContexto, definirEspaco e definirPastaGestor", () => {
    const e = completo();
    expect(definirContexto(e, e.contexto).mudou).toBe(false);
    expect(definirContexto(e, "novo").epico.contexto).toBe("novo");
    expect(definirEspaco(e, "s2").epico.espaco).toBe("s2");
    expect(definirEspaco(e, "s1").mudou).toBe(false);
    expect(definirPastaGestor(e, "relativa").erro).toMatch(/absoluto/);
    expect(definirPastaGestor(e, "").epico.pastaGestor).toBe("");
    expect(definirPastaGestor(e, "/r/front/").epico.pastaGestor).toBe("/r/front");
  });
});

describe("G02 modelo: o ticket com repos, worktrees e branches", () => {
  it("ticket antigo com worktree e branch únicos vira listas de um elemento e grava no formato novo, sem perder nada", () => {
    const antigo = [
      "---", "id: a", "pasta: p", "---", "# A", "", "## Tickets", "",
      "### t1: Tela", "", "- estado: a-fazer", "- worktree: /w/a", "- branch: b1", "- cor: x",
      '- historico: {"quando":"q","de":"a-fazer","para":"andando"}', "", "```descricao", "fazer", "```", "",
    ].join("\n");
    const e = ler(antigo);
    expect(t(e, "t1")).toMatchObject({ worktrees: ["/w/a"], branches: ["b1"], repos: [], worktree: "/w/a", branch: "b1" });
    const texto = escrever(e);
    expect(texto).toContain('- worktrees: ["/w/a"]');
    expect(texto).toContain('- branches: ["b1"]');
    expect(texto).not.toMatch(/^- worktree:/m);
    expect(texto).not.toMatch(/^- branch:/m);
    const de = ler(texto);
    expect(t(de, "t1")).toMatchObject({ worktrees: ["/w/a"], branches: ["b1"], descricao: "fazer", extras: [["cor", "x"]] });
    expect(t(de, "t1").historico).toEqual(t(e, "t1").historico);
  });

  it("com a lista nova presente, a linha antiga não ressuscita a worktree", () => {
    const e = ler(["---", "id: a", "pasta: p", "---", "# A", "", "## Tickets", "", "### t1: Tela", "", "- worktrees: []", "- worktree: /w/velha", ""].join("\n"));
    expect(t(e, "t1").worktrees).toEqual([]);
    expect(t(e, "t1").extras).toEqual([["worktree-lido", "/w/velha"]]);
  });

  it("as três listas na mesma ordem; vazio no meio fica", () => {
    let e = novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/front", "/r/back"] });
    e = novoTicket(e, { titulo: "x", repos: ["/r/front", "/r/back"] }).epico;
    e = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktrees: ["", "/w/b"], branches: ["", "bb"], agora: AGORA }).epico;
    const de = volta(e);
    expect(t(de, "t1")).toMatchObject({ repos: ["/r/front", "/r/back"], worktrees: ["", "/w/b"], branches: ["", "bb"], worktree: "", branch: "" });
  });

  it("reposDoTicket: o do ticket; vazio vale o primeiro do épico; sem nenhum, vazio", () => {
    const e = novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/front", "/r/back"] });
    const comRepos = novoTicket(e, { titulo: "x", repos: ["/r/back"] });
    expect(reposDoTicket(e, comRepos.ticket)).toEqual(["/r/back"]);
    const sem = novoTicket(e, { titulo: "x" });
    expect(reposDoTicket(e, sem.ticket)).toEqual(["/r/front"]);
    expect(reposDoTicket(novoEpico({ id: "b", titulo: "b", pasta: "p" }), sem.ticket)).toEqual([]);
  });

  it("novoTicket recusa repositório fora do épico (e não absoluto); com o épico sem repos, aceita", () => {
    const e = novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/front"] });
    expect(novoTicket(e, { titulo: "x", repos: ["/r/outro"] }).erro).toMatch(/\/r\/outro/);
    expect(novoTicket(e, { titulo: "x", repos: ["rel"] }).erro).toMatch(/absoluto/);
    expect(novoTicket(novoEpico({ id: "b", titulo: "b", pasta: "p" }), { titulo: "x", repos: ["/r/qualquer"] }).ticket.repos).toEqual(["/r/qualquer"]);
  });

  it("definirRepos: a ordem trocada não muda o repositório do ticket implícito; tirar um repo usado avisa e mantém", () => {
    let e = novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/a", "/r/b"] });
    e = novoTicket(e, { titulo: "x" }).epico;
    e = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktree: "/w/a", branch: "b", agora: AGORA }).epico;
    e = mover(e, "t1", { para: "a-fazer", temRelato: false, agora: AGORA }).epico;
    const inv = definirRepos(e, ["/r/b", "/r/a"]);
    expect(inv.mudou).toBe(true);
    expect(inv.avisos).toEqual([]);
    expect(t(inv.epico, "t1").repos).toEqual(["/r/a"]);
    const tira = definirRepos(e, ["/r/b"]);
    expect(tira.avisos).toEqual(["t1"]);
    expect(t(tira.epico, "t1").repos).toEqual(["/r/a"]);
    expect(definirRepos(e, ["rel"]).erro).toMatch(/absoluto/);
    expect(definirRepos(e, ["/r/a", "/r/b"]).mudou).toBe(false);
  });

  it("definirRepos num épico sem repos não grava repositório indefinido no ticket", () => {
    let e = novoEpico({ id: "a", titulo: "A", pasta: "p" });
    e = novoTicket(e, { titulo: "x" }).epico;
    e = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktree: "/w/a", branch: "b", agora: AGORA }).epico;
    const r = definirRepos(e, ["/w/loja"]);
    expect(t(r.epico, "t1").repos).toEqual([]);
    expect(escrever(r.epico)).not.toContain("null");
    expect(reposDoTicket(r.epico, t(r.epico, "t1"))).toEqual(["/w/loja"]);
  });
});

describe("G02 modelo: iniciar com listas", () => {
  const doisRepos = () => novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/front", "/r/back"] }), { titulo: "x" }).epico;

  it("recusa repositório fora de e.repos sem mudar nada", () => {
    const e = doisRepos();
    const r = iniciar(e, "t1", { execucao: "x1", terminal: "w1", repos: ["/r/outro"], worktrees: ["/w/o"], agora: AGORA });
    expect(r.erro).toMatch(/\/r\/outro/);
    expect(t(e, "t1").estado).toBe("a-fazer");
  });

  it("recusa mais worktrees que repositórios", () => {
    const r = iniciar(doisRepos(), "t1", { execucao: "x1", terminal: "w1", worktrees: ["/w/a", "/w/b"], agora: AGORA });
    expect(r.erro).toMatch(/worktrees/);
  });

  it("com e.repos vazio aceita qualquer repositório", () => {
    const e = novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p" }), { titulo: "x" }).epico;
    const r = iniciar(e, "t1", { execucao: "x1", terminal: "w1", repos: ["/r/qualquer"], worktrees: ["/w/q"], branches: ["q"], agora: AGORA });
    expect(t(r.epico, "t1")).toMatchObject({ repos: ["/r/qualquer"], worktrees: ["/w/q"], branches: ["q"], worktree: "/w/q", branch: "q" });
  });

  it("a forma antiga (worktree/branch) grava o par 0 e não é erro", () => {
    const e = novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p", repos: ["/r/a"] }), { titulo: "x" }).epico;
    const r = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktree: "/w/a", branch: "b", agora: AGORA });
    expect(r.erro).toBeUndefined();
    expect(t(r.epico, "t1")).toMatchObject({ worktrees: ["/w/a"], branches: ["b"], worktree: "/w/a", repos: [] });
  });

  it("com os dois repos nas listas", () => {
    const r = iniciar(doisRepos(), "t1", { execucao: "x1", terminal: "w1", repos: ["/r/front", "/r/back"], worktrees: ["/w/f", "/w/b"], branches: ["f", "b"], agora: AGORA });
    expect(t(r.epico, "t1")).toMatchObject({ repos: ["/r/front", "/r/back"], worktrees: ["/w/f", "/w/b"], branches: ["f", "b"], worktree: "/w/f" });
  });
});

describe("HERDR-146: iniciar de novo com outros --repos e sem pares novos realinha os pares pelo repositório", () => {
  const F = "/r/front";
  const B = "/r/back";
  const N = "/r/novo";
  const tres = () => novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p", repos: [F, B, N] }), { titulo: "x" }).epico;
  /** O ticket parado em a-fazer depois de uma execução com estes repos e pares. */
  const parado = (inicio: Record<string, unknown>) => {
    const r = iniciar(tres(), "t1", { execucao: "x1", terminal: "w1", agora: AGORA, ...inicio });
    expect(r.erro).toBeUndefined();
    return mover(r.epico, "t1", { para: "a-fazer", agora: AGORA }).epico;
  };
  const deNovo = (e: any, mais: Record<string, unknown>) => {
    const r = iniciar(e, "t1", { execucao: "x2", terminal: "w2", agora: AGORA, ...mais });
    expect(r.erro).toBeUndefined();
    return t(volta(r.epico), "t1");
  };
  const comDois = () => parado({ repos: [F, B], worktrees: ["/w/f", "/w/b"], branches: ["f", "b"] });

  it("a ordem trocada leva cada par com o seu repositório", () => {
    expect(deNovo(comDois(), { repos: [B, F] })).toMatchObject({ repos: [B, F], worktrees: ["/w/b", "/w/f"], branches: ["b", "f"], worktree: "/w/b" });
  });

  it("repositório novo fica sem par; o que saiu leva o par dele", () => {
    expect(deNovo(comDois(), { repos: [B, N] })).toMatchObject({ repos: [B, N], worktrees: ["/w/b"], branches: ["b"] });
    expect(deNovo(comDois(), { repos: [N, F] })).toMatchObject({ repos: [N, F], worktrees: ["", "/w/f"], branches: ["", "f"], worktree: "" });
  });

  it("só uma lista nova: a outra é realinhada", () => {
    expect(deNovo(comDois(), { repos: [B, F], worktrees: ["/w/b2", "/w/f2"] })).toMatchObject({ worktrees: ["/w/b2", "/w/f2"], branches: ["b", "f"] });
  });

  it("par implícito (repos vazio vale o primeiro do épico) vai para a posição desse repositório", () => {
    const e = parado({ worktree: "/w/f", branch: "f" });
    expect(t(e, "t1").repos).toEqual([]);
    expect(deNovo(e, { repos: [B, F] })).toMatchObject({ repos: [B, F], worktrees: ["", "/w/f"], branches: ["", "f"] });
  });

  it("--repos vazio volta ao implícito (o primeiro do épico): fica só o par dele", () => {
    expect(deNovo(comDois(), { repos: [] })).toMatchObject({ repos: [], worktrees: ["/w/f"], branches: ["f"] });
    expect(deNovo(parado({ repos: [B, F], worktrees: ["/w/b", "/w/f"], branches: ["b", "f"] }), { repos: [] })).toMatchObject({ worktrees: ["/w/f"], branches: ["f"] });
  });

  it("épico e ticket sem repositório: o par fica onde estava (não há a que repositório ele pertencia)", () => {
    const e0 = novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p" }), { titulo: "x" }).epico;
    const r = iniciar(e0, "t1", { execucao: "x1", terminal: "w1", worktree: "/w/q", branch: "q", agora: AGORA });
    const e = mover(r.epico, "t1", { para: "a-fazer", agora: AGORA }).epico;
    expect(deNovo(e, { repos: [B, F] })).toMatchObject({ repos: [B, F], worktrees: ["/w/q"], branches: ["q"] });
  });
});

describe("G02 modelo: reconciliar por repositório", () => {
  const FRONT = "/r/front";
  const BACK = "/r/back";
  const parado = (repos: string[], worktrees: string[]) => {
    let e = novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p", repos: [FRONT, BACK] }), { titulo: "x" }).epico;
    e = iniciar(e, "t1", { execucao: "x1", terminal: "w1", repos, worktrees, branches: worktrees.map((_, i) => `b${i}`), agora: AGORA }).epico;
    return mover(e, "t1", { para: "a-fazer", temRelato: false, agora: AGORA }).epico;
  };
  const rec = (e: any, worktrees: any) => reconciliar(e, { terminais: [], worktrees, relatosGravados: new Set(), agora: AGORA });

  it("limpa só o par cuja worktree sumiu do seu repositório", () => {
    const r = rec(parado([FRONT, BACK], ["/w/f", "/w/b"]), new Map([[FRONT, ["/r/front", "/w/f"]], [BACK, ["/r/back"]]]));
    expect(t(r.epico, "t1")).toMatchObject({ repos: [FRONT, BACK], worktrees: ["/w/f"], branches: ["b0"], worktree: "/w/f" });
    expect(r.mudancas[0].motivo).toContain("/w/b");
  });

  it("aceita o mapa como objeto simples", () => {
    const r = rec(parado([FRONT, BACK], ["/w/f", "/w/b"]), { [FRONT]: [], [BACK]: ["/w/b"] });
    expect(t(r.epico, "t1")).toMatchObject({ worktrees: ["", "/w/b"], branches: ["", "b1"], worktree: "" });
  });

  it("repositório ausente do mapa ou null não limpa nada dele", () => {
    const e = parado([FRONT, BACK], ["/w/f", "/w/b"]);
    expect(rec(e, new Map([[FRONT, ["/w/f"]]])).mudancas).toEqual([]);
    expect(rec(e, new Map([[FRONT, ["/w/f"]], [BACK, null]])).mudancas).toEqual([]);
  });

  it("par implícito (repos vazio): limpa só quando falta em todos e todos responderam", () => {
    const e = parado([], ["/w/b"]);
    expect(rec(e, new Map([[FRONT, ["/w/f"]], [BACK, ["/w/b"]]])).mudancas).toEqual([]);
    expect(rec(e, new Map([[FRONT, ["/w/f"]]])).mudancas).toEqual([]);
    const r = rec(e, new Map([[FRONT, []], [BACK, []]]));
    expect(t(r.epico, "t1").worktrees).toEqual([]);
  });

  it("a lista plana antiga vale para todos os pares", () => {
    const r = rec(parado([FRONT, BACK], ["/w/f", "/w/b"]), ["/w/b"]);
    expect(t(r.epico, "t1").worktrees).toEqual(["", "/w/b"]);
  });

  it("ticket andando não perde a worktree", () => {
    let e = novoTicket(novoEpico({ id: "a", titulo: "A", pasta: "p", repos: [FRONT] }), { titulo: "x" }).epico;
    e = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktree: "/w/f", agora: AGORA }).epico;
    const r = reconciliar(e, { terminais: [{ address: "w1", state: "live" }], worktrees: new Map([[FRONT, []]]), relatosGravados: new Set(), agora: AGORA });
    expect(r.mudancas).toEqual([]);
  });
});
