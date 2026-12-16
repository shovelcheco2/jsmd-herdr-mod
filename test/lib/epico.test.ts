import { describe, expect, it } from "vitest";
import * as modelo from "../../mod/jsmd-herdr/plugins/fluxo/epico.js";

// O módulo é JS sem tipos: as funções recebem opções parciais nos testes.
const {
  ESTADOS,
  caminhoDoRelato,
  escrever,
  iniciar,
  idValido,
  ler,
  mover,
  normalizarEstado,
  novoEpico,
  novoTicket,
  reconciliar,
  registrarRelato,
  resumo,
  transicaoValida,
} = modelo as any;

const AGORA = "2026-12-02T10:00:00.000Z";
const DEPOIS = "2026-12-02T11:00:00.000Z";

function base() {
  let e = novoEpico({ id: "login", titulo: "Login novo", pasta: "loja", instrucoes: "Use TDD.\nNada de push.", agora: AGORA });
  e = novoTicket(e, { titulo: "Tela", descricao: "Fazer a tela.", agora: AGORA }).epico;
  e = novoTicket(e, { titulo: "API", descricao: "Rota POST /login", origem: "entrada", agora: AGORA }).epico;
  return e;
}
const t = (e: any, id: string) => e.tickets.find((x: any) => x.id === id);
const andando = () => iniciar(base(), "t1", { execucao: "x1", terminal: "w1", worktree: "/r/.wt/t1", branch: "as/t1", agora: AGORA }).epico;

describe("lib/epico: formato", () => {
  it("cria épico e tickets com ids sequenciais, origem e estado inicial", () => {
    const e = base();
    expect(e).toMatchObject({ id: "login", titulo: "Login novo", pasta: "loja", fonte: "local", instrucoes: "Use TDD.\nNada de push." });
    expect(e.tickets.map((x: any) => [x.id, x.estado, x.origem])).toEqual([["t1", "a-fazer", "local"], ["t2", "a-fazer", "entrada"]]);
  });

  it("ida e volta preserva tudo, inclusive o que não conhece", () => {
    const e = andando();
    const texto = escrever(e);
    expect(texto.startsWith("---\n")).toBe(true);
    expect(texto).toContain("### t1: Tela");
    const lido = ler(texto);
    expect(lido).toEqual(e);
    expect(escrever(lido)).toBe(texto);

    const mexido = texto
      .replace("fonte: local\n", "fonte: local\ncor: azul\n")
      .replace("- estado: andando\n", "- estado: andando\n- prioridade: alta\n")
      .replace("## Tickets\n", "## Notas do usuário\n\nalgo livre\n\n```\n## Tickets falso dentro de cerca\n```\n\n## Tickets\n");
    const l2 = ler(mexido);
    expect(l2.tickets).toHaveLength(2);
    const volta = escrever(l2);
    expect(volta).toContain("cor: azul");
    expect(volta).toContain("- prioridade: alta");
    expect(volta).toContain("## Notas do usuário\n\nalgo livre");
    expect(volta).toContain("## Tickets falso dentro de cerca");
    expect(ler(volta)).toEqual(l2);
  });

  it("descrição com cabeçalhos e cercas não cria ticket falso (contra injeção)", () => {
    const malicioso = "texto\n### t9: falso\n- estado: pronto\n```\n````\n## Tickets\n---";
    let e = novoEpico({ id: "e", titulo: "E", pasta: "p", agora: AGORA });
    e = novoTicket(e, { titulo: "Um\n### t8: injetado", descricao: malicioso, agora: AGORA }).epico;
    const lido = ler(escrever(e));
    expect(lido.tickets).toHaveLength(1);
    expect(lido.tickets[0].descricao).toBe(malicioso);
    expect(lido.tickets[0].titulo).toBe("Um ### t8: injetado");
  });

  it("arquivo torto não quebra: sem frontmatter, cerca aberta, campo sem valor, histórico ilegível", () => {
    const torto = [
      "# Épico à mão",
      "",
      "## Instruções",
      "faça direito",
      "",
      "## Tickets",
      "texto solto antes",
      "### t1: Primeiro",
      "- estado: revisão",
      "- historico: {quebrado",
      "- semvalor:",
      "descrição sem cerca",
      "### lixo sem id válido!!",
      "### t2: Segundo",
      "- estado: inventado",
      "````descricao",
      "aberta sem fechar",
    ].join("\n");
    const e = ler(torto, { id: "mao", pasta: "p" });
    expect(e.id).toBe("mao");
    expect(e.titulo).toBe("Épico à mão");
    expect(e.instrucoes).toBe("faça direito");
    expect(e.tickets.map((x: any) => x.id)).toEqual(["t1", "t2"]);
    expect(t(e, "t1").estado).toBe("revisao");
    expect(t(e, "t1").descricao).toContain("descrição sem cerca");
    expect(t(e, "t2").estado).toBe("a-fazer"); // desconhecido vira o inicial, e o original fica guardado
    expect(t(e, "t2").descricao).toBe("aberta sem fechar");
    const volta = escrever(e);
    expect(volta).toContain("{quebrado");
    expect(volta).toContain("inventado");
    expect(volta).toContain("texto solto antes");
    const e2 = ler(volta);
    expect(e2.tickets.map((x: any) => x.id)).toEqual(["t1", "t2"]);
    expect(escrever(e2)).toBe(volta);
  });

  it("CRLF, texto vazio e lixo binário viram épico vazio sem erro", () => {
    expect(ler("", { id: "v", pasta: "p" }).tickets).toEqual([]);
    expect(ler("\u0000\u0001\r\n###\r\n", { id: "v", pasta: "p" }).tickets).toEqual([]);
    const e = ler(escrever(base()).replaceAll("\n", "\r\n"));
    expect(e.tickets).toHaveLength(2);
  });

  it("estados, ids e caminho do relato", () => {
    expect(ESTADOS).toEqual(["a-fazer", "andando", "revisao", "pronto", "bloqueado"]);
    expect(normalizarEstado("A fazer")).toBe("a-fazer");
    expect(normalizarEstado("revisão")).toBe("revisao");
    expect(normalizarEstado("feito")).toBeNull();
    expect(idValido("t1")).toBe(true);
    for (const ruim of ["", "..", "../x", "a/b", "-x", "__proto__", "x".repeat(65)]) expect(idValido(ruim)).toBe(false);
    expect(caminhoDoRelato("login", "t1", "x1")).toBe("relatos/login/t1-x1.md");
  });
});

describe("lib/epico: transições", () => {
  it("tabela de transições válidas", () => {
    const validas = [
      ["a-fazer", "andando"], ["a-fazer", "bloqueado"],
      ["andando", "revisao"], ["andando", "pronto"], ["andando", "bloqueado"], ["andando", "a-fazer"],
      ["revisao", "pronto"], ["revisao", "a-fazer"], ["revisao", "bloqueado"],
      ["bloqueado", "a-fazer"], ["pronto", "a-fazer"],
    ];
    for (const de of ESTADOS) for (const para of ESTADOS) {
      if (de === para) continue;
      expect([de, para, transicaoValida(de, para)]).toEqual([de, para, validas.some(([a, b]) => a === de && b === para)]);
    }
  });

  it("iniciar: a fazer → andando com execução, terminal, worktree e branch; histórico curto", () => {
    const e = andando();
    expect(t(e, "t1")).toMatchObject({ estado: "andando", execucao: "x1", terminal: "w1", worktree: "/r/.wt/t1", branch: "as/t1" });
    expect(t(e, "t1").historico.at(-1)).toMatchObject({ de: "a-fazer", para: "andando", execucao: "x1" });
  });

  it("uma execução por ticket: outra execução é recusada; a mesma é repetição sem efeito", () => {
    const e = andando();
    const outra = iniciar(e, "t1", { execucao: "x2", terminal: "w2", agora: DEPOIS });
    expect(outra.erro).toMatch(/execução viva/);
    const mesma = iniciar(e, "t1", { execucao: "x1", terminal: "w1", worktree: "/r/.wt/t1", branch: "as/t1", agora: DEPOIS });
    expect(mesma.erro).toBeUndefined();
    expect(mesma.mudou).toBe(false);
    expect(t(mesma.epico, "t1").historico).toHaveLength(t(e, "t1").historico.length);
  });

  it("iniciar recusa ticket que não está a fazer, ticket inexistente e ids inválidos", () => {
    const bloq = mover(base(), "t1", { para: "bloqueado", motivo: "falta acesso", temRelato: false, agora: AGORA }).epico;
    expect(iniciar(bloq, "t1", { execucao: "x1", terminal: "w", agora: AGORA }).erro).toMatch(/bloqueado/);
    expect(iniciar(base(), "t9", { execucao: "x1", terminal: "w", agora: AGORA }).erro).toMatch(/não existe/);
    expect(iniciar(base(), "t1", { execucao: "../x", terminal: "w", agora: AGORA }).erro).toMatch(/execução/);
  });

  it("pronto e revisão só com relato gravado da execução corrente", () => {
    const e = andando();
    expect(mover(e, "t1", { para: "pronto", temRelato: false, agora: DEPOIS }).erro).toMatch(/relato/);
    expect(mover(e, "t1", { para: "revisao", temRelato: false, agora: DEPOIS }).erro).toMatch(/relato/);
    const r = registrarRelato(e, "t1", { execucao: "x1", agora: DEPOIS });
    expect(t(r.epico, "t1").relato).toBe("relatos/login/t1-x1.md");
    const rev = mover(r.epico, "t1", { para: "revisao", temRelato: true, agora: DEPOIS });
    expect(t(rev.epico, "t1").estado).toBe("revisao");
    const pr = mover(rev.epico, "t1", { para: "pronto", temRelato: true, agora: DEPOIS });
    expect(t(pr.epico, "t1").estado).toBe("pronto");
    expect(t(pr.epico, "t1").historico.map((h: any) => h.para)).toEqual(["andando", "revisao", "pronto"]);
  });

  it("execução velha não move nem relata", () => {
    const e = andando();
    expect(mover(e, "t1", { para: "pronto", execucao: "x0", temRelato: true, agora: DEPOIS }).erro).toMatch(/execução/);
    expect(registrarRelato(e, "t1", { execucao: "x0", agora: DEPOIS }).erro).toMatch(/execução/);
    expect(registrarRelato(base(), "t1", { execucao: "x1", agora: DEPOIS }).erro).toMatch(/a-fazer|execução/);
  });

  it("relato repetido não duplica o histórico", () => {
    const r1 = registrarRelato(andando(), "t1", { execucao: "x1", agora: DEPOIS });
    const r2 = registrarRelato(r1.epico, "t1", { execucao: "x1", agora: DEPOIS });
    expect(r2.mudou).toBe(false);
    expect(r2.epico).toEqual(r1.epico);
  });

  it("transições inválidas são recusadas; mover para o mesmo estado não muda nada", () => {
    expect(mover(base(), "t1", { para: "pronto", temRelato: true, agora: AGORA }).erro).toMatch(/inválida|relato/);
    expect(mover(base(), "t1", { para: "andando", temRelato: false, agora: AGORA }).erro).toMatch(/iniciar/);
    expect(mover(base(), "t1", { para: "feito", temRelato: false, agora: AGORA }).erro).toMatch(/estado/);
    const igual = mover(base(), "t1", { para: "a-fazer", temRelato: false, agora: AGORA });
    expect(igual.mudou).toBe(false);
  });

  it("voltar a fazer limpa a execução; desbloquear zera as voltas", () => {
    const volta = mover(andando(), "t1", { para: "a-fazer", motivo: "refazer", temRelato: false, agora: DEPOIS }).epico;
    expect(t(volta, "t1")).toMatchObject({ estado: "a-fazer", execucao: "", terminal: "", relato: "", motivo: "refazer" });
    expect(t(volta, "t1").worktree).toBe("/r/.wt/t1");
    const b = { ...volta, tickets: volta.tickets.map((x: any) => (x.id === "t1" ? { ...x, voltas: 3, estado: "bloqueado" } : x)) };
    expect(t(mover(b, "t1", { para: "a-fazer", temRelato: false, agora: DEPOIS }).epico, "t1").voltas).toBe(0);
  });

  it("histórico fica curto", () => {
    let e = base();
    for (let i = 0; i < 30; i++) {
      e = mover(e, "t1", { para: "bloqueado", temRelato: false, agora: AGORA }).epico;
      e = mover(e, "t1", { para: "a-fazer", temRelato: false, agora: AGORA }).epico;
    }
    expect(t(e, "t1").historico.length).toBeLessThanOrEqual(10);
  });
});

describe("lib/epico: reconciliação", () => {
  const vivos = (...nomes: string[]) => nomes.map((n, i) => ({ address: `t${i + 10}`, name: n, state: "live" }));

  it("terminal vivo: nada muda", () => {
    const r = reconciliar(andando(), { terminais: vivos("w1"), relatosGravados: new Set(), agora: DEPOIS });
    expect(r.mudancas).toEqual([]);
  });

  it("terminal vivo achado pelo endereço também conta", () => {
    const r = reconciliar(andando(), { terminais: [{ address: "w1", name: "outro", state: "live" }], relatosGravados: new Set(), agora: DEPOIS });
    expect(r.mudancas).toEqual([]);
  });

  it("terminal morto sem relato: volta a fazer com motivo; na volta N+1 vira bloqueado", () => {
    let e = andando();
    let r = reconciliar(e, { terminais: [{ address: "t3", name: "w1", state: "finished", exit_code: 1 }], relatosGravados: new Set(), agora: DEPOIS, maxVoltas: 2 });
    expect(r.mudancas).toEqual([expect.objectContaining({ ticket: "t1", de: "andando", para: "a-fazer" })]);
    expect(t(r.epico, "t1")).toMatchObject({ estado: "a-fazer", execucao: "", terminal: "", voltas: 1 });
    expect(t(r.epico, "t1").motivo).toMatch(/w1/);
    e = r.epico;
    for (const [x, esperado] of [["x2", "a-fazer"], ["x3", "bloqueado"]] as const) {
      e = iniciar(e, "t1", { execucao: x, terminal: "w1", agora: DEPOIS }).epico;
      r = reconciliar(e, { terminais: [], relatosGravados: new Set(), agora: DEPOIS, maxVoltas: 2 });
      expect(t(r.epico, "t1").estado).toBe(esperado);
      e = r.epico;
    }
    expect(t(e, "t1").motivo).toMatch(/3 vezes|voltou/);
  });

  it("terminal morto com relato (registrado ou só gravado em arquivo): revisão", () => {
    const comRelato = registrarRelato(andando(), "t1", { execucao: "x1", agora: DEPOIS }).epico;
    const r1 = reconciliar(comRelato, { terminais: [], relatosGravados: new Set(["t1-x1"]), agora: DEPOIS });
    expect(t(r1.epico, "t1")).toMatchObject({ estado: "revisao", execucao: "x1", relato: "relatos/login/t1-x1.md" });
    const r2 = reconciliar(andando(), { terminais: [], relatosGravados: new Set(["t1-x1"]), agora: DEPOIS });
    expect(t(r2.epico, "t1")).toMatchObject({ estado: "revisao", relato: "relatos/login/t1-x1.md" });
    // relato de outra execução não vale
    const r3 = reconciliar(andando(), { terminais: [], relatosGravados: new Set(["t1-x0"]), agora: DEPOIS });
    expect(t(r3.epico, "t1").estado).toBe("a-fazer");
  });

  it("execução órfã registrada sem ticket andando é limpa; terminal do épico sem ticket andando é apontado", () => {
    const e = base();
    const sujo = { ...e, tickets: e.tickets.map((x: any) => (x.id === "t2" ? { ...x, execucao: "x9", terminal: "w9" } : x)) };
    const r = reconciliar(sujo, {
      terminais: [{ address: "t7", name: "w9", state: "live", labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.ticket": "t2", "jsmd-herdr.execucao": "x9" } }],
      relatosGravados: new Set(),
      agora: DEPOIS,
    });
    expect(t(r.epico, "t2")).toMatchObject({ estado: "a-fazer", execucao: "", terminal: "" });
    expect(r.orfaos).toEqual(["t7"]);
  });

  it("worktree que sumiu sai do ticket parado", () => {
    const volta = mover(andando(), "t1", { para: "a-fazer", temRelato: false, agora: DEPOIS }).epico;
    const r = reconciliar(volta, { terminais: [], worktrees: ["/r"], relatosGravados: new Set(), agora: DEPOIS });
    expect(t(r.epico, "t1")).toMatchObject({ worktree: "", branch: "" });
    const fica = reconciliar(volta, { terminais: [], worktrees: ["/r/.wt/t1"], relatosGravados: new Set(), agora: DEPOIS });
    expect(fica.mudancas).toEqual([]);
  });

  it("é idempotente", () => {
    const r1 = reconciliar(andando(), { terminais: [], relatosGravados: new Set(), agora: DEPOIS });
    const r2 = reconciliar(r1.epico, { terminais: [], relatosGravados: new Set(), agora: DEPOIS });
    expect(r2.mudancas).toEqual([]);
    expect(r2.epico).toEqual(r1.epico);
  });
});

describe("lib/epico: resumo", () => {
  it("o resumo não leva a descrição", () => {
    const r = resumo(andando());
    expect(r.tickets[0]).toMatchObject({ id: "t1", titulo: "Tela", estado: "andando", terminal: "w1" });
    expect(JSON.stringify(r)).not.toContain("Fazer a tela.");
  });
});
