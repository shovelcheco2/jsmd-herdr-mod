// Cada leitor das contas com a amostra gravada (válida), sem a fonte (ausente) e com lixo (inválida). As amostras
// estão em test/fixtures/contas, sem caminhos pessoais nem ids de conta.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lerSaidaDoAgy, lerUsoDoAgy, nomeDoGrupo } from "../../../mod/jsmd-herdr/plugins/agy/uso.js";
import { lerRenovacao, lerSaidaDoClaude, lerUsoDoClaude } from "../../../mod/jsmd-herdr/lib/contas/claude.js";
import { lerSaidaDoCodex, limiteDaLinha } from "../../../mod/jsmd-herdr/plugins/codex/uso.js";
import { lerEspera } from "../../../mod/jsmd-herdr/plugins/esperas/esperas.js";
import { lerCaudaDoGrok, limiteDaLinhaDoGrok } from "../../../mod/jsmd-herdr/plugins/grok/uso.js";
import { lerSaidaDoKiro, lerUsoDoKiro } from "../../../mod/jsmd-herdr/plugins/kiro/uso.js";

const amostra = (rel: string) => readFileSync(new URL(`../../fixtures/contas/${rel}`, import.meta.url), "utf8");
const AGORA = Date.parse("2026-11-12T20:00:00Z");

describe("Claude (/usage)", () => {
  it("válida: 5 h, semana e o teto de cada modelo, com a renovação no fuso do texto", () => {
    const r = lerSaidaDoClaude(amostra("claude/usage.json"), AGORA);
    expect(r.aviso).toBeUndefined();
    const l = r.leitura!;
    expect(l.janelas.map((j: any) => [j.nome, j.uso])).toEqual([["five_hour", 0.14], ["seven_day", 0.69]]);
    // "Nov 13, 12:09am (America/Fortaleza)" = 03:09 UTC
    expect(l.janelas[0].renovaEm).toBe(Date.parse("2026-11-13T03:09:00Z"));
    expect(l.porModelo).toEqual([{ nome: "Fable", uso: 1, renovaEm: Date.parse("2026-11-13T08:59:00Z") }]);
    expect(l.lidoEm).toBe(AGORA);
  });

  it("formato de 2026-12 (claude 2.1.345): '· day 5 of 7 ·' entre o uso e a renovação, e sem a linha da sessão", () => {
    const agora = Date.parse("2026-12-15T12:00:00Z");
    const l = lerSaidaDoClaude(amostra("claude/usage-dia-da-semana.json"), agora).leitura!;
    // "Dec 18, 6am (America/Fortaleza)" = 09:00 UTC
    expect(l.janelas).toEqual([{ nome: "seven_day", uso: 0.51, renovaEm: Date.parse("2026-12-18T09:00:00Z") }]);
    expect(l.porModelo).toEqual([{ nome: "Fable", uso: 0.53, renovaEm: Date.parse("2026-12-18T09:00:00Z") }]);
    // segmento desconhecido em qualquer posição, e renovação ausente
    expect(lerUsoDoClaude("Current session: 7% used · algo novo", agora)?.janelas).toEqual([{ nome: "five_hour", uso: 0.07 }]);
  });

  it("ausente de dado: o /usage sem as linhas vira aviso; erro do claude (sem login) diz o motivo", () => {
    expect(lerSaidaDoClaude(amostra("claude/usage-sem-dado.json"), AGORA)).toEqual({ aviso: { tipo: "sem-dado", texto: "o /usage não trouxe 5 h nem semana" } });
    expect(lerSaidaDoClaude(amostra("claude/usage-erro.json"), AGORA).aviso).toEqual({ tipo: "erro", texto: "o /usage falhou: Not logged in · Please run /login" });
    expect(lerSaidaDoClaude("", AGORA).aviso?.tipo).toBe("erro");
  });

  it("inválida: texto que não é JSON, JSON sem result, e linhas tortas não lançam", () => {
    expect(lerSaidaDoClaude(amostra("claude/usage-invalida.txt"), AGORA).aviso?.texto).toBe("o claude respondeu algo que não é JSON");
    expect(lerSaidaDoClaude("null", AGORA).aviso?.tipo).toBe("erro");
    expect(lerSaidaDoClaude('{"result": 3}', AGORA).aviso?.texto).toBe("o /usage falhou: sem result");
    expect(lerUsoDoClaude("Current session: muito used\nCurrent week (all models): 69% used · resets amanhã", AGORA)?.janelas).toEqual([{ nome: "seven_day", uso: 0.69 }]);
    expect(lerUsoDoClaude(undefined, AGORA)).toBeUndefined();
  });

  it("renovação: só hora (hoje ou amanhã), data sem ano adiante, fuso inválido vira o local", () => {
    const agora = Date.parse("2026-12-31T12:00:00Z");
    expect(lerRenovacao("Jan 1, 5am (UTC)", agora)).toBe(Date.parse("2027-01-01T05:00:00Z"));
    expect(lerRenovacao("11am (UTC)", agora)).toBe(Date.parse("2027-01-01T11:00:00Z"));
    expect(lerRenovacao("1pm (UTC)", agora)).toBe(Date.parse("2026-12-31T13:00:00Z"));
    expect(lerRenovacao("qualquer coisa", agora)).toBeUndefined();
    expect(lerRenovacao("13:99pm (UTC)", agora)).toBeUndefined();
    expect(lerRenovacao("Dec 31, 1pm (Nao/Existe)", agora)).toBeTypeOf("number");
  });
});

describe("Codex (rate_limits das sessões)", () => {
  const saida = (pasta: string) =>
    ["29/rollout-2026-11-29T08-00-00-amostra-a.jsonl", "30/rollout-2026-11-30T09-00-00-amostra-b.jsonl"]
      .map((f) => amostra(`codex/${pasta}/sessions/2026/11/${f}`).trim().split("\n").filter((l) => l.includes('"rate_limits"')).at(-1))
      .join("\n");

  it("válida: a mais recente entre as sessões; ignora o limite premium", () => {
    const linhas = amostra("codex/valida/sessions/2026/11/30/rollout-2026-11-30T09-00-00-amostra-b.jsonl").trim().split("\n");
    expect(limiteDaLinha(linhas[2])).toEqual({
      janelas: [
        { nome: "five_hour", uso: 0.14, renovaEm: 1796150000000 },
        { nome: "seven_day", uso: 0.63, renovaEm: 1796672045000 },
      ],
      lidoEm: Date.parse("2026-11-30T10:05:00.000Z"),
    });
    expect(limiteDaLinha(linhas[3])).toBeUndefined(); // premium
    const l = lerSaidaDoCodex([linhas[2], amostra("codex/valida/sessions/2026/11/29/rollout-2026-11-29T08-00-00-amostra-a.jsonl").trim().split("\n")[1]].join("\n"));
    expect(l.leitura?.janelas.map((j: any) => j.uso)).toEqual([0.14, 0.63]);
  });

  it("ausente: saída vazia (nenhuma sessão) vira aviso", () => {
    expect(lerSaidaDoCodex("")).toEqual({ aviso: { tipo: "sem-dado", texto: "nenhuma sessão recente do Codex com limite" } });
  });

  it("inválida: linha cortada e premium não viram leitura", () => {
    const linhas = amostra("codex/invalida/sessions/2026/11/30/rollout-2026-11-30T09-00-00-amostra-c.jsonl");
    expect(lerSaidaDoCodex(linhas).aviso?.tipo).toBe("sem-dado");
    expect(limiteDaLinha('{"rate_limits": {"primary": {"used_percent": "x"}}}')).toBeUndefined();
    expect(limiteDaLinha(undefined as any)).toBeUndefined();
    expect(saida("valida")).toContain("rate_limits");
  });
});

describe("Antigravity (agy /usage)", () => {
  it("válida: 5h e 7d de Gemini Models; Claude/GPT como extras em %; epoch 0 ignorado", () => {
    const l = lerUsoDoAgy(amostra("agy/usage.json"), 1000)!;
    expect(l.janelas.map((j: any) => [j.nome, j.rotulo, Math.round(j.uso * 100)])).toEqual([["five_hour", "5h", 6], ["seven_day", "7d", 4]]);
    expect(l.quotasExtras).toEqual([
      { id: "3p-5h", nome: "Claude/GPT 5h", usado: 20, limite: 100, unidade: "%", renovaEm: Date.parse("2026-11-26T19:00:00Z"), auto: true },
      { id: "3p-weekly", nome: "Claude/GPT 7d", usado: 0, limite: 100, unidade: "%", auto: true },
    ]);
  });
  it('o grupo "Claude and GPT models" (ids 3p-*) vira "Claude/GPT", nunca "3rd"; semana esgotada com renovação', () => {
    const l = lerUsoDoAgy(amostra("agy/usage-terceiros-esgotado.json"), 1000)!;
    const sem = l.quotasExtras!.find((q: any) => q.id === "3p-weekly")!;
    expect(sem).toMatchObject({ nome: "Claude/GPT 7d", usado: 100, renovaEm: Date.parse("2026-12-05T10:00:00Z") });
    expect(JSON.stringify(l)).not.toContain("3rd");
    expect(nomeDoGrupo("Claude and GPT models")).toBe("Claude/GPT");
    expect(nomeDoGrupo(undefined)).toBe("Extra");
  });
  it("ausente e inválida: sem grupos, lixo e vazio viram aviso", () => {
    expect(lerSaidaDoAgy(amostra("agy/usage-invalida.json"), 1).aviso?.tipo).toBe("sem-dado");
    expect(lerSaidaDoAgy("{lixo", 1).aviso?.tipo).toBe("sem-dado");
    expect(lerSaidaDoAgy("", 1).aviso?.tipo).toBe("sem-dado");
  });
});

describe("Kiro (kiro-cli acp)", () => {
  it("válida: créditos do plano, renovação e bônus, sem nunca expor US$", () => {
    const l = lerUsoDoKiro(JSON.parse(amostra("kiro/getUsage.json")), 2000)!;
    expect(l.plano).toBe("KIRO STUDENT");
    expect(l.janelas[0]).toMatchObject({ nome: "credit", rotulo: "créd", detalhe: "532.9/1000 créd", renovaEm: Date.parse("2026-12-01T00:00:00Z") });
    expect(l.quotasExtras).toEqual([{ id: "kiro-bonus-0", nome: "Bônus", usado: 25, limite: 100, unidade: "créd", renovaEm: Date.parse("2026-12-15T00:00:00Z"), auto: true }]);
    expect(JSON.stringify(l)).not.toMatch(/USD|US\$/i);
    const r = lerSaidaDoKiro(JSON.stringify({ result: JSON.parse(amostra("kiro/getUsage.json")) }), 2000);
    expect(r.leitura?.plano).toBe("KIRO STUDENT");
  });
  it("ausente: o script diz que o kiro-cli não existe", () => {
    expect(lerSaidaDoKiro('{"ausente":"kiro-cli"}\n', 1)).toEqual({ aviso: { tipo: "ausente", texto: "kiro-cli não encontrado" } });
    expect(lerSaidaDoKiro('{"erro":"o kiro-cli não respondeu em 15 s"}', 1).aviso?.tipo).toBe("erro");
  });
  it("inválida: resposta sem créditos, lixo e nada viram aviso", () => {
    expect(lerSaidaDoKiro(JSON.stringify({ result: JSON.parse(amostra("kiro/getUsage-invalida.json")) }), 1).aviso?.tipo).toBe("sem-dado");
    expect(lerSaidaDoKiro("{lixo", 1).aviso?.tipo).toBe("erro");
    expect(lerSaidaDoKiro("", 1).aviso?.tipo).toBe("erro");
    expect(lerUsoDoKiro(null, 1)).toBeUndefined();
  });
});

describe("Grok (unified.jsonl)", () => {
  it("válida: a última linha de créditos (semana), com o plano; o saldo pré-pago fica de fora", () => {
    const r = lerCaudaDoGrok(amostra("grok/unified.jsonl"));
    expect(r.leitura).toEqual({
      janelas: [{ nome: "seven_day", rotulo: "7d", uso: 0.48, renovaEm: Date.parse("2026-11-30T18:49:12.429Z") }],
      plano: "SuperGrok",
      lidoEm: Date.parse("2026-11-26T12:17:19.000Z"),
    });
    expect(JSON.stringify(r)).not.toContain("475");
  });
  it("ausente: log vazio vira aviso", () => {
    expect(lerCaudaDoGrok("").aviso?.tipo).toBe("sem-dado");
  });
  it("inválida: porcentagem que não é número e linha quebrada não viram leitura", () => {
    expect(lerCaudaDoGrok(amostra("grok/unified-invalida.jsonl")).aviso?.tipo).toBe("sem-dado");
    expect(limiteDaLinhaDoGrok('{"msg":"outro"}')).toBeUndefined();
  });
});

describe("esperas do delegate.sh (.cooldown)", () => {
  it("válida: a época em segundos vira ms enquanto não passou; passada some", () => {
    expect(lerEspera(amostra("esperas/codex.cooldown"), 1796000000000)).toBe(1796226287000);
    expect(lerEspera(amostra("esperas/codex.cooldown"), 1796226288000)).toBeUndefined();
  });
  it("ausente (null) e inválida (texto) somem", () => {
    expect(lerEspera(null as any, 0)).toBeUndefined();
    expect(lerEspera(amostra("esperas/kiro.cooldown"), 0)).toBeUndefined();
    expect(lerEspera("", 0)).toBeUndefined();
  });
});
