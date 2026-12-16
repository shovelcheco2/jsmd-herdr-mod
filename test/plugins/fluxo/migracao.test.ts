// Roda sem calço da plataforma (`vitest.puro.config.ts`): só módulos puros, e o plugin codex descrito à mão pelo descritor dele.
import { beforeEach, describe, expect, it } from "vitest";
import { usarPlugins } from "../../../mod/jsmd-herdr/lib/registro.js";
import { migrarEquipeParaCatalogo, normalizarCatalogo } from "../../../mod/jsmd-herdr/plugins/fluxo/catalogo.js";
import { equipeGuardada, lerEquipe } from "../../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import codexPlugin from "../../../mod/jsmd-herdr/plugins/codex/plugin.js";

// Por padrão só o codex está ligado; os testes "sem plugin" chamam `usarPlugins([])`.
beforeEach(() => usarPlugins([codexPlugin]));

const claude = (modelo: string, esforco: string, quandoUsar: string) => ({ programa: "claude", modelo, esforco, quandoUsar });
const codex = (modelo: string, esforco: string, quandoUsar: string) => ({ programa: "codex", modelo, esforco, quandoUsar });
const LIMITES = { simultaneos: 3, worktree: "mesma", pr: "nunca", tetoUso5h: 60, paraGestor: "Fale pouco.", paraTrabalhadores: "Use TDD.", paraPlanejador: "Planeje curto." };

/** O perfil de um id do catálogo. */
const perfilDe = (cat: any, id: string) => cat.perfis.find((p: any) => p.id === id);
/** Os membros de uma pasta migrada, de volta no formato antigo. */
const membrosDe = (cat: any, idDaPasta: string) => {
  const p = cat.pastas[idDaPasta];
  const volta = (id: string) => {
    const { programa, modelo, esforco, bomEm } = perfilDe(cat, id);
    return { programa, modelo, esforco, quandoUsar: bomEm };
  };
  return { gestor: volta(p.gestor), trabalhadores: p.trabalhadores.map(volta) };
};

describe("migrarEquipeParaCatalogo", () => {
  it("(1) quandoUsar vira bomEm, limites e textos ficam, e o membro de plugin fora fica dormente", () => {
    usarPlugins([]); // nenhum plugin: o codex está dormente
    const antiga = {
      v: 1,
      pastas: {
        "p-loja": {
          provedores: ["claude", "codex"],
          gestor: claude("opus", "high", "Planejar e decidir."),
          trabalhadores: [codex("gpt-5", "low", "Revisão rápida."), claude("sonnet", "medium", "Código do dia a dia.")],
          ...LIMITES,
        },
      },
    };
    const cat = migrarEquipeParaCatalogo(antiga);
    expect(cat.v).toBe(1);
    const guardada = equipeGuardada(lerEquipe(antiga), "p-loja");
    const { gestor, trabalhadores } = membrosDe(cat, "p-loja");
    expect(gestor).toEqual(guardada.gestor);
    expect(trabalhadores).toEqual(guardada.trabalhadores);
    expect(trabalhadores[0]).toEqual(codex("gpt-5", "low", "Revisão rápida."));
    const pasta = cat.pastas["p-loja"];
    expect(pasta).toMatchObject({ provedores: ["claude", "codex"], ...LIMITES, aprovar: false, liberarAoConcluir: false });
    expect(cat.perfis.map((p: any) => p.programa).sort()).toEqual(["claude", "claude", "codex"]);
  });
  it("o campo único antigo `instrucoes` vira paraGestor e paraTrabalhadores", () => {
    const cat = migrarEquipeParaCatalogo({ v: 1, pastas: { p: { instrucoes: "Regra única." } } });
    expect(cat.pastas.p).toMatchObject({ paraGestor: "Regra única.", paraTrabalhadores: "Regra única.", paraPlanejador: "" });
  });
  it("(2) o mesmo programa e modelo com esforço e bomEm diferentes dá dois perfis, sem perder nada", () => {
    const antiga = {
      v: 1,
      pastas: {
        a: { gestor: claude("sonnet", "high", "Difícil."), trabalhadores: [claude("sonnet", "high", "Difícil.")] },
        b: { gestor: claude("sonnet", "medium", "Rotina."), trabalhadores: [claude("sonnet", "medium", "Rotina.")] },
      },
    };
    const cat = migrarEquipeParaCatalogo(antiga);
    expect(cat.perfis).toHaveLength(2);
    expect(new Set(cat.perfis.map((p: any) => p.id)).size).toBe(2);
    expect(membrosDe(cat, "a").gestor).toEqual(claude("sonnet", "high", "Difícil."));
    expect(membrosDe(cat, "b").gestor).toEqual(claude("sonnet", "medium", "Rotina."));
    expect(membrosDe(cat, "a").trabalhadores).toEqual([claude("sonnet", "high", "Difícil.")]);
    expect(membrosDe(cat, "b").trabalhadores).toEqual([claude("sonnet", "medium", "Rotina.")]);
  });
  it("(2b) só o bomEm diferente também dá dois perfis, de ids distintos e ainda legíveis", () => {
    const cat = migrarEquipeParaCatalogo({ v: 1, pastas: { a: { gestor: claude("sonnet", "high", "Um."), trabalhadores: [claude("sonnet", "high", "Um.")] }, b: { gestor: claude("sonnet", "high", "Dois."), trabalhadores: [claude("sonnet", "high", "Dois.")] } } });
    expect(cat.perfis).toHaveLength(2);
    expect(cat.perfis.map((p: any) => p.bomEm).sort()).toEqual(["Dois.", "Um."]);
    expect(cat.perfis.every((p: any) => /^[a-z0-9][a-z0-9-]*$/.test(p.id))).toBe(true);
  });
  it("o id do perfil é programa-modelo em minúsculas", () => {
    const cat = migrarEquipeParaCatalogo({ v: 1, pastas: { a: { gestor: claude("Sonnet", "medium", "x") } } });
    expect(cat.pastas.a.gestor).toBe("claude-sonnet");
  });
  it("(3) membro idêntico em duas pastas dá um perfil só", () => {
    const m = claude("sonnet", "medium", "Padrão.");
    const cat = migrarEquipeParaCatalogo({ v: 1, pastas: { a: { gestor: m, trabalhadores: [m] }, b: { gestor: m, trabalhadores: [m] } } });
    expect(cat.perfis).toHaveLength(1);
    expect(cat.pastas.a.gestor).toBe(cat.pastas.b.gestor);
  });
  it("(4) a saída é idempotente no normalizador", () => {
    const antiga = { v: 1, pastas: { a: { provedores: ["claude", "codex"], gestor: claude("opus", "high", "x"), trabalhadores: [codex("gpt-5", "low", "y")], ...LIMITES } } };
    const cat = migrarEquipeParaCatalogo(antiga);
    expect(normalizarCatalogo(cat)).toEqual(cat);
    expect(JSON.parse(JSON.stringify(cat))).toEqual(cat);
  });
  it("equipe vazia ou lixo dá catálogo vazio", () => {
    for (const lixo of [null, undefined, 7, "x", [], { v: 2 }, { v: 1, pastas: 3 }, { v: 1, pastas: {} }]) {
      expect(migrarEquipeParaCatalogo(lixo)).toEqual({ v: 1, perfis: [], pastas: {} });
    }
  });
  it("não muta a equipe antiga e não aceita pasta com id proibido", () => {
    const antiga = JSON.parse('{"v":1,"pastas":{"__proto__":{"gestor":{"programa":"claude"}},"constructor":{},"ok":{"gestor":{"programa":"claude","modelo":"opus"}}}}');
    const antes = JSON.stringify(antiga);
    const cat = migrarEquipeParaCatalogo(antiga);
    expect(JSON.stringify(antiga)).toBe(antes);
    expect(Object.keys(cat.pastas)).toEqual(["ok"]);
  });
});

describe("normalizarCatalogo", () => {
  const perfis = [
    { id: "claude-sonnet", programa: "claude", modelo: "sonnet", esforco: "medium", bomEm: "Dia a dia." },
    { id: "codex-gpt-5", programa: "codex", modelo: "gpt-5", esforco: "low", bomEm: "Revisão." },
  ];
  it("(5) com todos os plugins fora, o perfil codex e a pasta só com codex voltam inalterados", () => {
    usarPlugins([]);
    const cat = {
      v: 1, perfis,
      pastas: { p: { provedores: ["codex"], gestor: "codex-gpt-5", trabalhadores: ["codex-gpt-5"], simultaneos: 2, worktree: "nova", pr: "com-clique", tetoUso5h: 80, paraGestor: "", paraTrabalhadores: "", paraPlanejador: "", aprovar: true, liberarAoConcluir: false } },
    };
    expect(normalizarCatalogo(cat)).toEqual(cat);
  });
  it("(6) lixo e ids proibidos não lançam e são descartados", () => {
    for (const lixo of [null, undefined, 7, "x", [], { v: 2, perfis: [], pastas: {} }, { v: 1 }, { v: 1, perfis: 3, pastas: [] }]) {
      expect(normalizarCatalogo(lixo)).toEqual({ v: 1, perfis: [], pastas: {} });
    }
    const ruim = JSON.parse(JSON.stringify({ v: 1 }));
    ruim.perfis = [
      ...["__proto__", "constructor", "prototype"].map((id) => ({ id, programa: "claude", modelo: "m", esforco: "e", bomEm: "" })),
      { id: "claude-sonnet", programa: "claude" },
      { id: "claude-sonnet", programa: "claude", modelo: "opus" }, // id repetido
      { id: "sem-programa" }, { id: "programa-desconhecido", programa: "naoexiste" }, null, 3, "x",
    ];
    ruim.pastas = JSON.parse('{"__proto__":{},"constructor":{},"prototype":{},"p":{"gestor":"claude-sonnet","trabalhadores":["claude-sonnet","fantasma","__proto__"]}}');
    const cat = normalizarCatalogo(ruim);
    expect(cat.perfis.map((p: any) => p.id)).toEqual(["claude-sonnet"]);
    expect(cat.perfis[0].modelo).toBe("sonnet"); // o primeiro com o id ganha; o modelo que falta vem do padrão
    expect(Object.keys(cat.pastas)).toEqual(["p"]);
    expect(cat.pastas.p.trabalhadores).toEqual(["claude-sonnet"]); // referência desconhecida cai
  });
  it("(7) aprovar e liberarAoConcluir ausentes ou não booleanos viram false; só true vale", () => {
    const base = { gestor: "claude-sonnet", trabalhadores: ["claude-sonnet"] };
    const cat = normalizarCatalogo({
      v: 1, perfis,
      pastas: { a: base, b: { ...base, aprovar: "sim", liberarAoConcluir: 1 }, c: { ...base, aprovar: true, liberarAoConcluir: true } },
    });
    expect(cat.pastas.a).toMatchObject({ aprovar: false, liberarAoConcluir: false });
    expect(cat.pastas.b).toMatchObject({ aprovar: false, liberarAoConcluir: false });
    expect(cat.pastas.c).toMatchObject({ aprovar: true, liberarAoConcluir: true });
  });
  it("pasta sem provedor guardado fica só com o Claude; gestor desconhecido vira null; limites saem limitados", () => {
    const cat = normalizarCatalogo({ v: 1, perfis, pastas: { p: { provedores: ["naoexiste"], gestor: "fantasma", simultaneos: 99, tetoUso5h: -5 } } });
    expect(cat.pastas.p).toMatchObject({ provedores: ["claude"], gestor: null, trabalhadores: [], simultaneos: 8, tetoUso5h: 1 });
  });
  it("modelo e esforço inválidos voltam ao padrão do programa; especializacao e pet guardados só quando válidos", () => {
    const cat = normalizarCatalogo({
      v: 1,
      perfis: [
        { id: "a", programa: "claude", modelo: "!!", esforco: "x y", bomEm: "x", especializacao: "qa", pet: "gato" },
        { id: "b", programa: "claude", modelo: "opus", esforco: "high", especializacao: 7, pet: "" },
      ],
      pastas: {},
    });
    expect(cat.perfis[0]).toEqual({ id: "a", programa: "claude", modelo: "sonnet", esforco: "medium", bomEm: "x", especializacao: "qa", pet: "gato" });
    expect(cat.perfis[1]).toEqual({ id: "b", programa: "claude", modelo: "opus", esforco: "high", bomEm: "" });
  });
});
