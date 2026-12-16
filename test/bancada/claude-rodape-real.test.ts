// O rodapé do claude DE VERDADE com tarefas em segundo plano (teste marcado: só roda com `REAL=1`; HERDR-89). Mede o
// que o core informa (status, since, turn) enquanto o claude tem um shell e um subagente rodando em segundo plano depois
// do fim do turno, e grava três telas: com tarefas (`tarefas`), com a lista de subagentes (`subagentes`) e o rodapé vazio
// depois que tudo acaba (`vazio`). As amostras alimentam o leitor puro `lib/rodape.js`.
//
// Isolamento: core isolado (`nucleoIsolado`, ambiente limpo, sem `CLAUDECODE`/`CLAUDE_CODE_*`, `AGENT_NOTIFY_OFF=1`),
// pasta descartável em `$XDG_RUNTIME_DIR/as-clrodape-*`, `claude --model haiku --effort low` pelo caminho absoluto do
// binário, só as ferramentas `Bash(sleep:*)` e `Agent` liberadas (`--allowedTools`). O login é o do usuário.
// EFEITO COLATERAL CONHECIDO: este teste CONFIA na pasta descartável (o diálogo de confiança é respondido com as teclas
// que `lerDialogoDoClaude` devolve), e o claude grava a entrada dela no `~/.claude.json` (aceito pelo usuário em
// 2026-12-15). O teste nunca lê o conteúdo desse arquivo.
// `AS_SAIDA=<pasta>` guarda a medida (`medida.json`) e todas as telas distintas vistas. Com `AS_GRAVAR=1`, as três telas
// vão para `test/fixtures/claude/rodape-<versão>-{tarefas,subagentes,vazio}.txt`, sem caminhos: a pasta vira `<pasta>` e
// a casa vira `<casa>`.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lerDialogoDoClaude } from "../../mod/jsmd-herdr/lib/dialogo-de-confianca.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const json = (s: string): any => {
  try {
    return JSON.parse(s.trim().split("\n").filter(Boolean).at(-1) ?? "");
  } catch {
    return null;
  }
};
const palavra = (st: any) => (typeof st === "string" ? st : st?.state ?? null);
const REGUA = /^\s*─{8,}\s*$/;
/** As linhas não vazias abaixo da última régua (o rodapé). */
const abaixoDaRegua = (texto: string) => {
  const linhas = texto.split(/\r?\n/);
  let i = -1;
  linhas.forEach((l, k) => {
    if (REGUA.test(l)) i = k;
  });
  return i < 0 ? null : linhas.slice(i + 1).filter((l) => l.trim() !== "");
};

const PROMPT = [
  "Do exactly these two things, both in the background, then end your turn at once:",
  "1. Use the Bash tool with run_in_background set to true to run: sleep 45",
  "2. Use the Agent tool with subagent_type general-purpose and run_in_background set to true, with the task:",
  "'Use the Bash tool to run sleep 30 (not in the background), then reply with the single word done.'",
  "After launching both, reply only with the word started. Do not wait for them.",
].join(" ");

describe.skipIf(!process.env.REAL)("claude de verdade: o rodapé com tarefas em segundo plano", () => {
  let nucleo: NucleoIsolado;
  let raiz = "";
  let pasta = "";
  let claude = "";

  beforeAll(async () => {
    // aqui e não no corpo do describe: pulado (sem REAL), o arquivo não procura o claude (test/real-pulado.test.ts)
    claude = execFileSync("sh", ["-c", "command -v claude"], { encoding: "utf8" }).trim();
    raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-clrodape-"));
    pasta = join(raiz, "loja");
    mkdirSync(pasta);
    nucleo = await nucleoIsolado();
  }, 60_000);

  afterAll(async () => {
    try {
      await nucleo?.hc(["kill", "cl", "--json"]);
    } finally {
      await nucleo?.parar();
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  it("o core e o rodapé com um shell e um subagente em segundo plano, e depois que acabam", async () => {
    const sem = (t: string) => t.split(pasta).join("<pasta>").split(raiz).join("<raiz>").split(homedir()).join("<casa>");
    const get = async () => json((await nucleo.hc(["get", "cl", "--json"])).stdout);
    const ler = async () => {
      const l = json((await nucleo.hc(["read", "cl", "--json"])).stdout);
      return typeof l?.text === "string" ? l.text : "";
    };
    const t0 = Date.now();
    const r = await nucleo.hc(["run", "--bg", "--json", "--name", "cl", "--cwd", pasta, "--", claude, "--model", "haiku", "--effort", "low", "--allowedTools", "Bash(sleep:*)", "Agent"]);
    expect(r.code, r.stderr).toBe(0);

    // 1. Confia na pasta descartável e espera o idle da subida.
    let g: any = null;
    let confiou = false;
    while (Date.now() - t0 < 60_000) {
      g = await get();
      if (palavra(g?.status) === "blocked" && !confiou) {
        const d = lerDialogoDoClaude(await ler());
        if (d) {
          await nucleo.hc(["keys", "cl", ...d.teclas, "--json"]);
          confiou = true;
        }
      }
      if (palavra(g?.status) === "idle") break;
      await dorme(500);
    }
    expect(palavra(g?.status), JSON.stringify(g?.status)).toBe("idle");

    // 2. O prompt; o turno que o `hc send` devolve.
    const enviado = json((await nucleo.hc(["send", "cl", PROMPT, "--json"])).stdout);
    const turnoDoEnvio = typeof enviado?.turn === "number" ? enviado.turn : g?.turn ?? 0;
    const m0 = Date.now();

    // 3. Amostras a cada 500 ms até o core dar o fim do turno com o rodapé sem tarefas, ou 150 s. A tela de tarefas e a
    // de subagentes valem só com o turno do claude parado NA TELA (sem "esc to interrupt" no rodapé): é a hora em que o
    // claude respondeu e só o que roda em segundo plano segue. O que o core diz nessa hora é a medida (Q7).
    const amostras: any[] = [];
    const telas = new Map<string, string>();
    let tarefas: string | null = null;
    let subagentes: string | null = null;
    let vazio: string | null = null;
    let fimDoTurno: any = null;
    let getCru: any = null;
    const COM_TAREFA = /general-purpose|\b\d+\s+(background tasks?|shells?|monitors?)\b/i;
    while (Date.now() - m0 < 150_000) {
      g = await get();
      getCru ??= g;
      const texto = await ler();
      const rodape = abaixoDaRegua(texto);
      const junto = (rodape ?? []).join("\n");
      const st = palavra(g?.status);
      const acabou = (st === "idle" || st === "done") && (g?.turn ?? 0) > turnoDoEnvio;
      const paradoNaTela = rodape !== null && !/esc to interrupt/.test(junto);
      amostras.push({ ms: Date.now() - m0, status: g?.status, since: g?.since, turn: g?.turn, acabou, paradoNaTela, rodape });
      if (!telas.has(texto)) telas.set(texto, `${Date.now() - m0} ms, ${st}, turn ${g?.turn}`);
      if (acabou && !fimDoTurno) fimDoTurno = { ms: Date.now() - m0, status: g?.status, since: g?.since, turn: g?.turn };
      if (paradoNaTela && !subagentes && /general-purpose/.test(junto) && /tokens/.test(junto)) subagentes = texto;
      if (paradoNaTela && !tarefas && !/general-purpose/.test(junto) && /\b\d+\s+(background tasks?|shells?|monitors?)\b/i.test(junto)) tarefas = texto;
      if (acabou && rodape?.length && !COM_TAREFA.test(junto)) {
        vazio = texto;
        break;
      }
      await dorme(500);
    }
    const depois = await get();
    const versao = /(\d+\.\d+\.\d+)$/.exec(realpathSync(claude))?.[1] ?? "x";
    const medida = {
      versao, turnoDoEnvio, fimDoTurno, camposDoGet: getCru && Object.keys(getCru),
      depoisDeEsvaziar: depois && { status: depois.status, since: depois.since, turn: depois.turn },
      // Q7: o que o core diz enquanto o rodapé mostra tarefas com o turno parado na tela.
      statusComTarefas: [...new Set(amostras.filter((a) => a.paradoNaTela && COM_TAREFA.test((a.rodape ?? []).join("\n"))).map((a) => palavra(a.status)))],
      sinces: [...new Set(amostras.map((a) => a.since))],
      amostras: amostras.map((a) => ({ ...a, rodape: a.rodape?.map(sem) })),
    };
    if (process.env.AS_SAIDA) {
      writeFileSync(join(process.env.AS_SAIDA, "medida.json"), JSON.stringify(medida, null, 1));
      let k = 0;
      for (const [texto, quando] of telas) writeFileSync(join(process.env.AS_SAIDA, `tela-${String(k++).padStart(3, "0")}.txt`), `# ${quando}\n${sem(texto)}`);
    }
    if (process.env.AS_GRAVAR) {
      const dir = join(import.meta.dirname, "../fixtures/claude");
      if (tarefas) writeFileSync(join(dir, `rodape-${versao}-tarefas.txt`), sem(tarefas));
      if (subagentes) writeFileSync(join(dir, `rodape-${versao}-subagentes.txt`), sem(subagentes));
      if (vazio) writeFileSync(join(dir, `rodape-${versao}-vazio.txt`), sem(vazio));
    }
    // Cada tela gravada tem a régua e ao menos uma linha embaixo; a de subagentes cita o general-purpose.
    for (const [nome, tela] of [["tarefas", tarefas], ["subagentes", subagentes], ["vazio", vazio]] as const) {
      expect(tela, `tela ${nome}`).toBeTruthy();
      expect(abaixoDaRegua(tela!)?.length ?? 0, `rodapé da tela ${nome}`).toBeGreaterThan(0);
    }
    expect(subagentes).toMatch(/general-purpose/);
    expect(fimDoTurno, "o turno acabou").toBeTruthy();
  }, 5 * 60_000);
});
