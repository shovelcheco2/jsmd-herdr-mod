import { describe, expect, it } from "vitest";
import { escolherPerfil, perfilDisponivel } from "../../../mod/jsmd-herdr/plugins/fluxo/roteamento.js";

const AGORA = 1_000_000;
const p = (id: string, programa: string) => ({ id, programa, modelo: "m", esforco: "medium", bomEm: "" });
const AGY = p("agy-pro", "agy");
const CODEX = p("codex-medio", "codex");
const OPUS = p("claude-opus", "claude");
const SONNET = p("claude-sonnet", "claude");
const catalogo = (...perfis: any[]) => ({ v: 1, perfis, pastas: {} });
/** Tudo liberado e ligado; cada teste tira o que quer. */
const tudo = (extra: any = {}) => ({ pluginsLigados: ["claude", "agy", "codex"], provedoresDaPasta: ["claude", "agy", "codex"], agora: AGORA, ...extra });
const etapa = (roteamento: any) => ({ id: "dev", roteamento });
const SEM_PERFIL = { ok: false, bloqueado: true, motivo: "sem-perfil", chamar: "decisao" };

describe("perfilDisponivel", () => {
  it("só é verdadeiro com programa instalado, plugin ligado, provedor liberado na pasta e conta sem espera", () => {
    expect(perfilDisponivel(AGY, tudo())).toBe(true);
    expect(perfilDisponivel(AGY, tudo({ pluginsLigados: ["claude"] }))).toBe(false);
    expect(perfilDisponivel(AGY, tudo({ provedoresDaPasta: ["claude"] }))).toBe(false);
    expect(perfilDisponivel(AGY, tudo({ programasInstalados: ["claude"] }))).toBe(false);
    expect(perfilDisponivel(AGY, tudo({ programasInstalados: ["agy"] }))).toBe(true);
  });
  it("sem `programasInstalados` essa condição é ignorada", () => {
    expect(perfilDisponivel(AGY, tudo({ programasInstalados: undefined }))).toBe(true);
  });
  it("o claude não precisa estar em pluginsLigados, mas precisa estar liberado na pasta", () => {
    expect(perfilDisponivel(OPUS, tudo({ pluginsLigados: [] }))).toBe(true);
    expect(perfilDisponivel(OPUS, tudo({ provedoresDaPasta: ["agy"] }))).toBe(false);
  });
  it("conta esgotada ou com espera no futuro bloqueia; espera vencida ou conta desconhecida não", () => {
    const itens = (i: any) => ({ v: 1, lidoEm: 0, itens: [{ id: "agy", ...i }] });
    expect(perfilDisponivel(AGY, tudo({ contas: itens({ esgotada: true }) }))).toBe(false);
    expect(perfilDisponivel(AGY, tudo({ contas: itens({ esperaAte: AGORA + 60_000 }) }))).toBe(false);
    expect(perfilDisponivel(AGY, tudo({ contas: itens({ esperaAte: AGORA - 1 }) }))).toBe(true);
    expect(perfilDisponivel(AGY, tudo({ contas: itens({ esgotada: false, esperaAte: null }) }))).toBe(true);
    expect(perfilDisponivel(CODEX, tudo({ contas: itens({ esgotada: true }) }))).toBe(true);
    expect(perfilDisponivel(AGY, tudo({ contas: null }))).toBe(true);
    expect(perfilDisponivel(AGY, tudo({ contas: { itens: "lixo" } }))).toBe(true);
  });
  it("perfil ou ambiente de lixo não lança e não é disponível", () => {
    for (const lixo of [null, undefined, 3, {}]) expect(perfilDisponivel(lixo as any, tudo())).toBe(false);
    expect(() => perfilDisponivel(AGY, undefined as any)).not.toThrow();
    expect(perfilDisponivel(AGY, undefined as any)).toBe(false);
  });
});

describe("escolherPerfil: fixo", () => {
  const e = etapa({ tipo: "fixo", perfis: ["claude-opus", "claude-sonnet"] });
  it("com os dois disponíveis, o primeiro", () => {
    expect(escolherPerfil({ etapa: e, catalogo: catalogo(OPUS, SONNET), disponibilidade: tudo() })).toEqual({ ok: true, id: "claude-opus", perfil: OPUS });
  });
  it("com o primeiro indisponível (fora do catálogo), cai para o próximo", () => {
    expect(escolherPerfil({ etapa: e, catalogo: catalogo(SONNET), disponibilidade: tudo() })).toEqual({ ok: true, id: "claude-sonnet", perfil: SONNET });
  });
  it("com o primeiro de um provedor bloqueado na pasta, cai para o próximo", () => {
    const f = etapa({ tipo: "fixo", perfis: ["agy-pro", "codex-medio"] });
    expect(escolherPerfil({ etapa: f, catalogo: catalogo(AGY, CODEX), disponibilidade: tudo({ provedoresDaPasta: ["codex"] }) })).toEqual({ ok: true, id: "codex-medio", perfil: CODEX });
  });
});

describe("escolherPerfil: peso", () => {
  const e = etapa({ tipo: "peso", perfis: [["agy-pro", 50], ["codex-medio", 50]] });
  const cat = catalogo(AGY, CODEX);
  it("6 tickets na mesma etapa: 3 e 3, determinístico, desempate pela ordem da lista", () => {
    const historico: any[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r: any = escolherPerfil({ etapa: e, catalogo: cat, historicoDoTopico: historico, disponibilidade: tudo() });
      expect(r.ok).toBe(true);
      expect(r.perfil).toBe(r.id === "agy-pro" ? AGY : CODEX);
      ids.push(r.id);
      historico.push({ etapa: "dev", perfil: r.id });
    }
    expect(ids).toEqual(["agy-pro", "codex-medio", "agy-pro", "codex-medio", "agy-pro", "codex-medio"]);
  });
  it("o histórico de outra etapa não conta", () => {
    const historico = Array.from({ length: 5 }, () => ({ etapa: "qa", perfil: "agy-pro" }));
    expect(escolherPerfil({ etapa: e, catalogo: cat, historicoDoTopico: historico, disponibilidade: tudo() })).toEqual({ ok: true, id: "agy-pro", perfil: AGY });
  });
  it("o peso 70/30 distribui 7 para 3 em 10 tickets", () => {
    const e7 = etapa({ tipo: "peso", perfis: [["agy-pro", 70], ["codex-medio", 30]] });
    const historico: any[] = [];
    for (let i = 0; i < 10; i++) historico.push({ etapa: "dev", perfil: (escolherPerfil({ etapa: e7, catalogo: cat, historicoDoTopico: historico, disponibilidade: tudo() }) as any).id });
    expect(historico.filter((h) => h.perfil === "agy-pro")).toHaveLength(7);
    expect(historico.filter((h) => h.perfil === "codex-medio")).toHaveLength(3);
  });
  const e70 = etapa({ tipo: "peso", perfis: [["agy-pro", 70], ["codex-medio", 30]] });
  const indisponiveis: Array<[string, any]> = [
    ["plugin fora", tudo({ pluginsLigados: ["claude", "codex"] })],
    ["não liberado na pasta", tudo({ provedoresDaPasta: ["claude", "codex"] })],
    ["conta esgotada", tudo({ contas: { itens: [{ id: "agy", esgotada: true }] } })],
    ["espera no futuro", tudo({ contas: { itens: [{ id: "agy", esperaAte: AGORA + 60_000 }] } })],
  ];
  for (const [nome, disponibilidade] of indisponiveis) {
    it(`70/30 com agy-pro indisponível (${nome}): pula e escolhe codex-medio`, () => {
      expect(escolherPerfil({ etapa: e70, catalogo: cat, disponibilidade })).toEqual({ ok: true, id: "codex-medio", perfil: CODEX });
    });
  }
  it("com a espera vencida o agy-pro volta", () => {
    const d = tudo({ contas: { itens: [{ id: "agy", esperaAte: AGORA - 1 }] } });
    expect(escolherPerfil({ etapa: e70, catalogo: cat, disponibilidade: d })).toEqual({ ok: true, id: "agy-pro", perfil: AGY });
  });
  it("peso 0, negativo ou não numérico deixa o perfil indisponível", () => {
    for (const peso of [0, -1, "x", null, NaN, Infinity]) {
      const r = etapa({ tipo: "peso", perfis: [["agy-pro", peso], ["codex-medio", 1]] });
      expect(escolherPerfil({ etapa: r, catalogo: cat, disponibilidade: tudo() })).toEqual({ ok: true, id: "codex-medio", perfil: CODEX });
    }
  });
  it("entrada de lista malformada é pulada", () => {
    const r = etapa({ tipo: "peso", perfis: ["agy-pro", null, ["codex-medio"], 7, ["codex-medio", 1]] });
    expect(escolherPerfil({ etapa: r, catalogo: cat, disponibilidade: tudo() })).toEqual({ ok: true, id: "codex-medio", perfil: CODEX });
  });
});

describe("escolherPerfil: necessidade", () => {
  const e = etapa({ tipo: "necessidade" });
  const cat = catalogo(AGY, CODEX);
  it("aceita perfil disponível com motivo e o devolve com o motivo", () => {
    expect(escolherPerfil({ etapa: e, catalogo: cat, disponibilidade: tudo(), escolhaDoTL: { perfil: "codex-medio", motivo: "ticket pequeno" } }))
      .toEqual({ ok: true, id: "codex-medio", perfil: CODEX, motivo: "ticket pequeno" });
  });
  it("recusa com um código por caso", () => {
    const d = tudo({ pluginsLigados: ["claude", "codex"] });
    const r = (escolhaDoTL: any, disponibilidade = d) => escolherPerfil({ etapa: e, catalogo: cat, disponibilidade, escolhaDoTL });
    expect(r(undefined)).toEqual({ ok: false, motivo: "sem-escolha" });
    expect(r("codex-medio")).toEqual({ ok: false, motivo: "sem-escolha" });
    expect(r({ perfil: "codex-medio" })).toEqual({ ok: false, motivo: "sem-motivo" });
    expect(r({ perfil: "codex-medio", motivo: "   " })).toEqual({ ok: false, motivo: "sem-motivo" });
    expect(r({ perfil: "fantasma", motivo: "x" })).toEqual({ ok: false, motivo: "perfil-desconhecido" });
    expect(r({ perfil: "agy-pro", motivo: "x" })).toEqual({ ok: false, motivo: "indisponivel" });
  });
});

describe("escolherPerfil: sem perfil e entradas ruins", () => {
  it("nenhum disponível em fixo, peso e necessidade: bloqueado, sem-perfil, chamar decisão", () => {
    const nada = tudo({ provedoresDaPasta: [] });
    const cat = catalogo(AGY, CODEX);
    expect(escolherPerfil({ etapa: etapa({ tipo: "fixo", perfis: ["agy-pro", "codex-medio"] }), catalogo: cat, disponibilidade: nada })).toEqual(SEM_PERFIL);
    expect(escolherPerfil({ etapa: etapa({ tipo: "peso", perfis: [["agy-pro", 1], ["codex-medio", 1]] }), catalogo: cat, disponibilidade: nada })).toEqual(SEM_PERFIL);
    expect(escolherPerfil({ etapa: etapa({ tipo: "necessidade" }), catalogo: cat, disponibilidade: nada, escolhaDoTL: { perfil: "agy-pro", motivo: "x" } })).toEqual(SEM_PERFIL);
    expect(escolherPerfil({ etapa: etapa({ tipo: "necessidade" }), catalogo: catalogo(), disponibilidade: tudo() })).toEqual(SEM_PERFIL);
  });
  it("lista vazia ou de ids fora do catálogo: sem-perfil", () => {
    expect(escolherPerfil({ etapa: etapa({ tipo: "fixo", perfis: [] }), catalogo: catalogo(AGY), disponibilidade: tudo() })).toEqual(SEM_PERFIL);
    expect(escolherPerfil({ etapa: etapa({ tipo: "fixo", perfis: ["fantasma"] }), catalogo: catalogo(AGY), disponibilidade: tudo() })).toEqual(SEM_PERFIL);
    expect(escolherPerfil({ etapa: etapa({ tipo: "fixo" }), catalogo: catalogo(AGY), disponibilidade: tudo() })).toEqual(SEM_PERFIL);
  });
  it("tipo desconhecido ou ausente é recusado com tipo-desconhecido, sem lançar", () => {
    for (const roteamento of [{ tipo: "sorteio", perfis: ["agy-pro"] }, {}, null, undefined, "fixo"]) {
      expect(escolherPerfil({ etapa: etapa(roteamento), catalogo: catalogo(AGY), disponibilidade: tudo() })).toEqual({ ok: false, motivo: "tipo-desconhecido" });
    }
    expect(() => escolherPerfil(undefined as any)).not.toThrow();
    expect(escolherPerfil({} as any)).toEqual({ ok: false, motivo: "tipo-desconhecido" });
  });
});
