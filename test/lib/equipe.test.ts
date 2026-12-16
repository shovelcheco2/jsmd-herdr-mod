import { describe, expect, it } from "vitest";
import {
  PADROES, acrescentarMembro, padraoDoPrograma, programas, argvDe, bloquearProvedor, definirGestor, definirLimites, editarMembro,
  equipeDaPasta, lerEquipe, liberarProvedor, removerMembro,
} from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";

const congelar = <T,>(v: T): T => {
  if (v && typeof v === "object") for (const x of Object.values(v)) congelar(x);
  return Object.freeze(v);
};
const vazio = () => lerEquipe(null);

describe("padrões do D76", () => {
  it("pasta sem equipe: gestor Claude Sonnet médio, um trabalhador Claude Sonnet, 2 simultâneos, worktree nova, PR com clique, teto 80%", () => {
    const e = equipeDaPasta(vazio(), "p1");
    expect(e.provedores).toEqual(["claude"]);
    expect(e.gestor).toMatchObject({ programa: "claude", modelo: "sonnet", esforco: "medium" });
    expect(e.trabalhadores).toHaveLength(1);
    expect(e.trabalhadores[0]).toMatchObject({ programa: "claude", modelo: "sonnet" });
    expect(e.simultaneos).toBe(2);
    expect(e.worktree).toBe("nova");
    expect(e.pr).toBe("com-clique");
    expect(e.tetoUso5h).toBe(80);
    expect(e).toMatchObject({ paraGestor: "", paraTrabalhadores: "" });
    expect(PADROES.simultaneos).toBe(2);
  });
  it("pasta desconhecida não grava nada no estado", () => {
    const s = vazio();
    equipeDaPasta(s, "px");
    expect(s).toEqual({ v: 1, pastas: {} });
  });
});

describe("lerEquipe: normalização de lixo", () => {
  it("lixo vira estado vazio", () => {
    for (const lixo of [null, undefined, 7, "x", [], { v: 2 }, { v: 1, pastas: 3 }, { v: 1, pastas: [] }]) {
      expect(lerEquipe(lixo)).toEqual({ v: 1, pastas: {} });
    }
  });
  it("campos inválidos voltam ao padrão; números são limitados", () => {
    const s = lerEquipe({
      v: 1,
      pastas: {
        p1: { simultaneos: "abc", worktree: "x", pr: "sempre", tetoUso5h: "x", instrucoes: 5, provedores: "claude", trabalhadores: "no", gestor: 3 },
        p2: { simultaneos: 99, tetoUso5h: 500 },
        p3: { simultaneos: 0, tetoUso5h: 0 },
        p4: { simultaneos: 3.7, tetoUso5h: 55.5 },
      },
    });
    const a = equipeDaPasta(s, "p1");
    expect(a).toMatchObject({ simultaneos: 2, worktree: "nova", pr: "com-clique", tetoUso5h: 80, paraGestor: "", paraTrabalhadores: "", provedores: ["claude"] });
    expect(a.trabalhadores).toHaveLength(1);
    expect(equipeDaPasta(s, "p2")).toMatchObject({ simultaneos: 8, tetoUso5h: 100 });
    expect(equipeDaPasta(s, "p3")).toMatchObject({ simultaneos: 1, tetoUso5h: 1 });
    expect(equipeDaPasta(s, "p4")).toMatchObject({ simultaneos: 3, tetoUso5h: 55 });
  });
  it("membro lixo: programa desconhecido sai; modelo e esforço com caracteres perigosos voltam ao padrão", () => {
    const s = lerEquipe({
      v: 1,
      pastas: {
        p1: {
          provedores: ["claude", "bash", "codex", "claude"],
          gestor: { programa: "claude", modelo: "opus; rm -rf /", esforco: "$(x)" },
          trabalhadores: [null, 4, { programa: "rm" }, { programa: "claude", modelo: "haiku", esforco: "low", quandoUsar: "x".repeat(900) }, { programa: "codex", modelo: "m`x`" }],
        },
      },
    });
    const e = equipeDaPasta(s, "p1");
    expect(e.provedores).toEqual(["claude", "codex"]);
    expect(e.gestor.modelo).toBe("sonnet");
    expect(e.gestor.esforco).toBe("medium");
    expect(e.trabalhadores).toHaveLength(2);
    expect(e.trabalhadores[0]).toMatchObject({ programa: "claude", modelo: "haiku", esforco: "low" });
    expect(e.trabalhadores[0].quandoUsar.length).toBeLessThanOrEqual(300);
    expect(e.trabalhadores[1].modelo).toBe(padraoDoPrograma("codex").modelo);
  });
  it("id de pasta perigoso é ignorado", () => {
    const s = lerEquipe(JSON.parse('{"v":1,"pastas":{"__proto__":{"simultaneos":5},"p1":{"simultaneos":3}}}'));
    expect(Object.keys(s.pastas)).toEqual(["p1"]);
    expect(({} as any).simultaneos).toBeUndefined();
  });
  it("é idempotente e devolve o mesmo objeto quando já normalizado", () => {
    const a = acrescentarMembro(liberarProvedor(vazio(), "p1", "codex"), "p1", { programa: "codex" });
    expect(lerEquipe(JSON.parse(JSON.stringify(a)))).toEqual(a);
    expect(lerEquipe(a)).toBe(a);
  });
});

describe("provedores liberados (D64)", () => {
  it("liberar e bloquear", () => {
    let s = liberarProvedor(vazio(), "p1", "codex");
    expect(equipeDaPasta(s, "p1").provedores).toEqual(["claude", "codex"]);
    s = liberarProvedor(s, "p1", "codex");
    expect(equipeDaPasta(s, "p1").provedores).toEqual(["claude", "codex"]);
    s = bloquearProvedor(s, "p1", "codex");
    expect(equipeDaPasta(s, "p1").provedores).toEqual(["claude"]);
  });
  it("liberar programa desconhecido não muda nada", () => {
    const s = vazio();
    expect(liberarProvedor(s, "p1", "bash")).toBe(s);
  });
  it("bloquear tira os membros do provedor, trabalhadores e gestor", () => {
    let s = liberarProvedor(vazio(), "p1", "codex");
    s = acrescentarMembro(s, "p1", { programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" });
    s = definirGestor(s, "p1", { programa: "codex" });
    expect(equipeDaPasta(s, "p1").gestor.programa).toBe("codex");
    s = bloquearProvedor(s, "p1", "codex");
    const e = equipeDaPasta(s, "p1");
    expect(e.trabalhadores.map((m: any) => m.programa)).toEqual(["claude"]);
    expect(e.gestor).toMatchObject({ programa: "claude", modelo: "sonnet" });
  });
  it("não deixa a pasta sem nenhum provedor", () => {
    const s = bloquearProvedor(vazio(), "p1", "claude");
    expect(equipeDaPasta(s, "p1").provedores).toEqual(["claude"]);
  });
  it("sem claude liberado, o gestor e o trabalhador padrão vêm do primeiro provedor liberado", () => {
    let s = liberarProvedor(vazio(), "p1", "codex");
    s = bloquearProvedor(s, "p1", "claude");
    const e = equipeDaPasta(s, "p1");
    expect(e.provedores).toEqual(["codex"]);
    expect(e.gestor.programa).toBe("codex");
    expect(e.trabalhadores.map((m: any) => m.programa)).toEqual(["codex"]);
  });
  it("membro de provedor não liberado não entra, nem ao acrescentar nem ao ler", () => {
    const s = acrescentarMembro(vazio(), "p1", { programa: "codex" });
    expect(equipeDaPasta(s, "p1").trabalhadores.map((m: any) => m.programa)).toEqual(["claude"]);
    const lido = lerEquipe({ v: 1, pastas: { p1: { provedores: ["claude"], gestor: { programa: "agy" }, trabalhadores: [{ programa: "kiro" }, { programa: "claude" }] } } });
    const e = equipeDaPasta(lido, "p1");
    expect(e.gestor.programa).toBe("claude");
    expect(e.trabalhadores.map((m: any) => m.programa)).toEqual(["claude"]);
  });
  it("os programas são o Claude e os dos plugins instalados (todos aqui)", () => {
    expect([...programas()].sort()).toEqual(["agy", "claude", "codex", "cursor", "kiro"]);
  });
});

describe("edição de membros e limites", () => {
  it("acrescentar, editar e remover trabalhador; pastas são independentes", () => {
    let s = liberarProvedor(vazio(), "p1", "codex");
    s = acrescentarMembro(s, "p1", { programa: "codex", modelo: "gpt-5.6-sol", esforco: "high", quandoUsar: "Código difícil" });
    expect(equipeDaPasta(s, "p1").trabalhadores).toHaveLength(2);
    s = editarMembro(s, "p1", 1, { esforco: "low", quandoUsar: "Trivial" });
    expect(equipeDaPasta(s, "p1").trabalhadores[1]).toMatchObject({ programa: "codex", modelo: "gpt-5.6-sol", esforco: "low", quandoUsar: "Trivial" });
    s = removerMembro(s, "p1", 0);
    expect(equipeDaPasta(s, "p1").trabalhadores.map((m: any) => m.programa)).toEqual(["codex"]);
    expect(equipeDaPasta(s, "p2").trabalhadores.map((m: any) => m.programa)).toEqual(["claude"]);
  });
  it("editar com índice fora, ou para programa não liberado, não muda nada", () => {
    const s = vazio();
    expect(editarMembro(s, "p1", 5, { esforco: "low" })).toBe(s);
    expect(editarMembro(s, "p1", 0, { programa: "codex" })).toBe(s);
    expect(removerMembro(s, "p1", 9)).toBe(s);
  });
  it("remover o último trabalhador volta ao padrão do provedor", () => {
    const s = removerMembro(vazio(), "p1", 0);
    expect(equipeDaPasta(s, "p1").trabalhadores).toHaveLength(1);
  });
  it("editar o gestor", () => {
    const s = definirGestor(vazio(), "p1", { programa: "claude", modelo: "opus", esforco: "high" });
    expect(equipeDaPasta(s, "p1").gestor).toMatchObject({ modelo: "opus", esforco: "high" });
    const t = editarMembro(s, "p1", "gestor", { esforco: "low" });
    expect(equipeDaPasta(t, "p1").gestor).toMatchObject({ modelo: "opus", esforco: "low" });
  });
  it("limites", () => {
    const s = definirLimites(vazio(), "p1", { simultaneos: 4, worktree: "mesma", pr: "nunca", tetoUso5h: 60, paraGestor: "  Falar em português  ", paraTrabalhadores: "Rodar os testes" });
    expect(equipeDaPasta(s, "p1")).toMatchObject({ simultaneos: 4, worktree: "mesma", pr: "nunca", tetoUso5h: 60, paraGestor: "Falar em português", paraTrabalhadores: "Rodar os testes" });
    const t = definirLimites(s, "p1", { simultaneos: 1000, pr: "xyz" });
    expect(equipeDaPasta(t, "p1")).toMatchObject({ simultaneos: 8, pr: "com-clique", worktree: "mesma" });
  });
  it("o campo único antigo de instruções vira os dois textos por papel; o novo vale mais, mesmo vazio", () => {
    const velho = lerEquipe({ v: 1, pastas: { p1: { instrucoes: "Nada sai da máquina." } } });
    expect(equipeDaPasta(velho, "p1")).toMatchObject({ paraGestor: "Nada sai da máquina.", paraTrabalhadores: "Nada sai da máquina." });
    expect(equipeDaPasta(velho, "p1")).not.toHaveProperty("instrucoes");
    const novo = lerEquipe({ v: 1, pastas: { p1: { instrucoes: "velho", paraGestor: "só gestor", paraTrabalhadores: "" } } });
    expect(equipeDaPasta(novo, "p1")).toMatchObject({ paraGestor: "só gestor", paraTrabalhadores: "" });
    // gravar qualquer mudança grava já migrado
    const gravado = definirLimites(velho, "p1", { simultaneos: 3 });
    expect(gravado.pastas.p1).toMatchObject({ paraGestor: "Nada sai da máquina.", paraTrabalhadores: "Nada sai da máquina." });
    expect(gravado.pastas.p1).not.toHaveProperty("instrucoes");
  });
  it("não muta a entrada (congelada) e devolve o mesmo objeto sem mudança", () => {
    const s = congelar(vazio());
    const a = liberarProvedor(s, "p1", "codex");
    expect(s).toEqual({ v: 1, pastas: {} });
    expect(liberarProvedor(a, "p1", "codex")).toBe(a);
    expect(definirLimites(a, "p1", { simultaneos: 2 })).toBe(a);
  });
});

describe("argvDe", () => {
  it("claude", () => {
    expect(argvDe({ programa: "claude", modelo: "haiku", esforco: "low" })).toEqual(["claude", "--model", "haiku", "--effort", "low"]);
    expect(argvDe({ programa: "claude", modelo: "sonnet", esforco: "medium" }, { tarefa: "faça x" })).toEqual(["claude", "--model", "sonnet", "--effort", "medium", "faça x"]);
  });
  it("codex (medido 2.2)", () => {
    expect(argvDe({ programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" })).toEqual([
      "codex", "--no-daemon", "-m", "gpt-5.6-luna", "-c", "model_reasoning_effort=low", "-s", "workspace-write", "-a", "on-request",
    ]);
    expect(argvDe({ programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" }, { tarefa: "t" })!.at(-1)).toBe("t");
  });
  it("agy, kiro e cursor", () => {
    expect(argvDe({ programa: "agy", modelo: "gemini-4-neon", esforco: "medium" })).toEqual(["agy", "--model", "gemini-4-neon-medium"]);
    expect(argvDe({ programa: "agy", modelo: "gemini-4-neon-low", esforco: "low" })).toEqual(["agy", "--model", "gemini-4-neon-low"]);
    expect(argvDe({ programa: "kiro", modelo: "claude-sonnet-5.5", esforco: "medium" })).toEqual(["kiro-cli", "chat", "--model", "claude-sonnet-5.5"]);
    expect(argvDe({ programa: "cursor", modelo: "composer-2.5", esforco: "medium" })).toEqual(["cursor-agent", "--model", "composer-2.5"]);
    expect(argvDe({ programa: "cursor", modelo: "grok-4.7", esforco: "high" })).toEqual(["cursor-agent", "--model", "grok-4.7-high"]);
  });
  it("programa desconhecido: null; tarefa vazia não entra; nunca usa flags de bypass", () => {
    expect(argvDe({ programa: "bash", modelo: "x", esforco: "y" })).toBeNull();
    expect(argvDe(null as any)).toBeNull();
    expect(argvDe({ programa: "claude", modelo: "haiku", esforco: "low" }, { tarefa: "" })).toHaveLength(5);
    for (const p of programas()) {
      const v = argvDe(padraoDoPrograma(p), { tarefa: "t" })!.join(" ");
      expect(v).not.toMatch(/dangerously|bypass|trust-all|yolo| -a$/);
    }
  });
  it("membro com campos sujos usa os padrões do programa", () => {
    expect(argvDe({ programa: "claude", modelo: "a b", esforco: "" })).toEqual(["claude", "--model", "sonnet", "--effort", "medium"]);
  });
});
