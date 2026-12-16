// As fontes de cada provedor rodando processos de verdade, mas com programas falsos numa pasta descartável: o `sh`
// limpo (ambiente sem Claude Code, ~/.local/bin, pasta vazia, tempo limite), o `uso.mjs` dos plugins (Codex e Kiro) e o
// `tail` do Grok. As fontes dos provedores vêm dos plugins (todos ligados por `test/setup.ts`). Nada de ~/.codex, ~/.grok ou CLIs reais: HOME e PATH são da pasta do teste.
import { execFile } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { comandoLimpo, situacao } from "../../../mod/jsmd-herdr/lib/contas/comando.js";
import { criarFontes, pastaDeUso } from "../../../mod/jsmd-herdr/lib/contas/fontes.js";
import { registro } from "../../../mod/jsmd-herdr/lib/registro.js";

const AMOSTRAS = fileURLToPath(new URL("../../fixtures/contas/", import.meta.url));
const MOD = fileURLToPath(new URL("../../../mod/jsmd-herdr", import.meta.url));
const NODE_DIR = dirname(process.execPath);

let raiz: string;
let casa: string;
let bin: string;
let casaDoApp: string;
let env: Record<string, string>;

/** O `exec` do herdr, de verdade, mas com o ambiente da pasta do teste (e um Claude Code "sujo" para limpar). */
const exec = (comando: string, args: string[], opcoes: { timeout?: number } = {}) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((ok, falha) => {
    execFile(comando, args, { env, timeout: opcoes.timeout, maxBuffer: 8 << 20 }, (e: any, stdout, stderr) => {
      if (e?.code === "ENOENT") return falha(e);
      ok({ code: typeof e?.code === "number" ? e.code : e ? 1 : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });

function programa(nome: string, corpo: string) {
  const f = join(bin, nome);
  writeFileSync(f, `#!/bin/sh\n${corpo}\n`);
  chmodSync(f, 0o755);
}

let arquivoDaChave: string;
const fontes = (lerArquivo = async (_c: string) => null as string | null): Record<string, () => Promise<any>> =>
  criarFontes({ registro: registro(), exec, lerArquivo, casa: () => casa, casaDoApp: () => casaDoApp, configDaChave: () => arquivoDaChave, agora: () => Date.parse("2026-11-12T20:00:00Z") });

beforeEach(() => {
  raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || "/tmp", "as-contas-"));
  casa = join(raiz, "casa");
  bin = join(raiz, "bin");
  casaDoApp = join(raiz, "app");
  for (const p of [casa, bin, join(casaDoApp, "mods")]) mkdirSync(p, { recursive: true });
  arquivoDaChave = join(casaDoApp, "data", "jsmd-herdr-mod", "deepseek.key");
  symlinkSync(MOD, join(casaDoApp, "mods", "jsmd-herdr"));
  env = { HOME: casa, PATH: `${bin}:/usr/bin:/bin`, CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", HC_SESSION: "x", ANTHROPIC_BASE_URL: "http://proxy" };
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("pastas do mod", () => {
  it("as pastas vazias dos CLIs ficam em data/jsmd-herdr-mod (data/jsmd-herdr é da instalação antiga, D69); nada do mod grava lá", () => {
    expect(pastaDeUso("/app", "claude")).toBe("/app/data/jsmd-herdr-mod/uso/claude");
    const arquivos = readdirSync(MOD, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && /\.(m?js)$/.test(d.name));
    const acusados = arquivos.filter((d) => /data\/jsmd-herdr[/`'"]/.test(readFileSync(join(d.parentPath, d.name), "utf8"))).map((d) => d.name);
    expect(acusados).toEqual([]);
  });
});

describe("o sh limpo", () => {
  it("tira as variáveis do Claude Code e o proxy, liga AGENT_NOTIFY_OFF, cria a pasta e roda nela", async () => {
    const pasta = join(raiz, "uso com espaço");
    const c = comandoLimpo({ argv: ["sh", "-c", "pwd; env | sort"], pasta, segundos: 5 });
    const r = await exec(c.comando, c.args, c.opcoes);
    expect(r.code).toBe(0);
    const [onde, ...vars] = r.stdout.trim().split("\n");
    expect(onde).toBe(pasta);
    expect(vars.filter((v) => /^(CLAUDE|HC_|ANTHROPIC)/.test(v))).toEqual([]);
    expect(vars).toContain("AGENT_NOTIFY_OFF=1");
    expect(vars.find((v) => v.startsWith("PATH="))).toBe(`PATH=${bin}:/usr/bin:/bin:${casa}/.local/bin`);
    expect(c.opcoes.timeout).toBe(15_000);
  });

  it("acha o programa em ~/.local/bin; ausente sai 127 e vira 'não encontrado'; tempo esgotado vira aviso", async () => {
    mkdirSync(join(casa, ".local", "bin"), { recursive: true });
    writeFileSync(join(casa, ".local", "bin", "so-local"), "#!/bin/sh\necho achei\n");
    chmodSync(join(casa, ".local", "bin", "so-local"), 0o755);
    let c = comandoLimpo({ argv: ["so-local"], segundos: 5 });
    expect((await exec(c.comando, c.args)).stdout).toBe("achei\n");
    c = comandoLimpo({ argv: ["nao-existe-xyz"], segundos: 5 });
    expect(situacao(await exec(c.comando, c.args), "nao-existe-xyz", 5)).toEqual({ aviso: { tipo: "ausente", texto: "nao-existe-xyz não encontrado" } });
    c = comandoLimpo({ argv: ["sleep", "30"], segundos: 1 });
    const t0 = Date.now();
    expect(situacao(await exec(c.comando, c.args, c.opcoes), "sleep", 1)).toEqual({ aviso: { tipo: "tempo", texto: "sem resposta em 1 s" } });
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  it("o tempo limite para o grupo de processos inteiro: o neto que o programa abriu morre junto", async () => {
    // como o claude, que abre filhos (MCP, hooks): o daemon matava o grupo; aqui é o `timeout` do coreutils
    programa("pai-de-neto", `sleep 300 &\necho $! > "$HOME/neto"\nwait`);
    const c = comandoLimpo({ argv: ["pai-de-neto"], segundos: 1 });
    expect(situacao(await exec(c.comando, c.args, c.opcoes), "pai-de-neto", 1).aviso?.tipo).toBe("tempo");
    const neto = Number(readFileSync(join(casa, "neto"), "utf8"));
    expect(neto).toBeGreaterThan(1);
    const vivo = () => {
      try {
        process.kill(neto, 0);
        return !/^State:\s+Z/m.test(readFileSync(`/proc/${neto}/status`, "utf8")); // zumbi esperando o init conta como morto
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 20 && vivo(); i++) await new Promise((r) => setTimeout(r, 100));
    const sobrou = vivo();
    if (sobrou) process.kill(neto, "SIGKILL"); // não deixa o sleep de pé se o teste falhar
    expect(sobrou).toBe(false);
  });

  it("o exec que rejeita (sh ausente ou outro erro) nunca vira exceção", () => {
    expect(situacao({ rejeitou: true, erro: new Error("spawn sh ENOENT") }, "claude", 5)).toEqual({ aviso: { tipo: "ausente", texto: "sh não encontrado" } });
    expect(situacao({ rejeitou: true, erro: new Error("boom") }, "claude", 5).aviso?.tipo).toBe("erro");
  });
});

describe("Claude pelo comando do daemon", () => {
  it("válida: roda o /usage limpo, na pasta vazia dele, e lê o resultado", async () => {
    programa("claude", `[ -n "$CLAUDECODE$ANTHROPIC_BASE_URL" ] && { echo sujo >&2; exit 9; }\npwd > "$HOME/onde"; echo "$@" > "$HOME/args"; cat "${AMOSTRAS}claude/usage.json"`);
    const r = await fontes().claude();
    expect(r.aviso).toBeUndefined();
    expect(r.leitura.janelas.map((j: any) => j.uso)).toEqual([0.14, 0.69]);
    expect(readFileSync(join(casa, "onde"), "utf8").trim()).toBe(pastaDeUso(casaDoApp, "claude"));
    expect(readFileSync(join(casa, "args"), "utf8").trim()).toBe("-p --output-format json --no-session-persistence --strict-mcp-config /usage");
  });
  it("agente próprio: o mesmo /usage, com a variável da regra no ambiente (~ é a casa) e pasta própria", async () => {
    programa("claude", `echo "$CLAUDE_CONFIG_DIR" > "$HOME/config-dir"; pwd > "$HOME/onde"; cat "${AMOSTRAS}claude/usage.json"`);
    const f = criarFontes({ registro: registro(), exec, lerArquivo: async () => null, casa: () => casa, casaDoApp: () => casaDoApp,
      agora: () => Date.parse("2026-11-12T20:00:00Z"), proprios: [{ id: "proprio-empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa" }] });
    const pessoal = await f.claude();
    expect(readFileSync(join(casa, "config-dir"), "utf8").trim()).toBe("");
    const r = await f["proprio-empresa"]();
    expect(r).toEqual(pessoal);
    expect(readFileSync(join(casa, "config-dir"), "utf8").trim()).toBe(`${casa}/.claude-empresa`);
    expect(readFileSync(join(casa, "onde"), "utf8").trim()).toBe(pastaDeUso(casaDoApp, "proprio-empresa"));
  });

  it("ausente: claude fora do PATH e de ~/.local/bin", async () => {
    expect(await fontes().claude()).toEqual({ aviso: { tipo: "ausente", texto: "claude não encontrado" } });
  });
  it("inválida: saída torta e saída vazia com erro viram aviso", async () => {
    programa("claude", `cat "${AMOSTRAS}claude/usage-invalida.txt"`);
    expect((await fontes().claude()).aviso?.tipo).toBe("erro");
    programa("claude", "echo 'quebrou' >&2; exit 3");
    expect(await fontes().claude()).toEqual({ aviso: { tipo: "erro", texto: "o claude saiu com 3: quebrou" } });
  });
});

describe("Codex pelo uso.mjs (cauda das sessões)", () => {
  beforeEach(() => programa("node", `exec "${process.execPath}" "$@"`));
  it("válida: a última leitura entre as sessões mais novas", async () => {
    env.CODEX_HOME = join(AMOSTRAS, "codex", "valida");
    const r = await fontes().codex();
    expect(r.leitura.janelas.map((j: any) => j.uso)).toEqual([0.14, 0.63]);
  });
  it("ausente: sem pasta de sessões; sem node", async () => {
    expect((await fontes().codex()).aviso?.tipo).toBe("sem-dado");
    rmSync(join(bin, "node"));
    env.PATH = "/usr/bin:/bin";
    expect(existsSync("/usr/bin/node") || existsSync("/bin/node") ? "pula" : (await fontes().codex()).aviso?.texto).toMatch(/pula|node não encontrado/);
  });
  it("inválida: linha cortada", async () => {
    env.CODEX_HOME = join(AMOSTRAS, "codex", "invalida");
    expect((await fontes().codex()).aviso?.tipo).toBe("sem-dado");
  });
  it("o script lê só o fim de um arquivo grande (acima de 1 MiB) e acha a linha", async () => {
    const pasta = join(raiz, "codex", "sessions", "2026", "12", "01");
    mkdirSync(pasta, { recursive: true });
    const linha = readFileSync(join(AMOSTRAS, "codex/valida/sessions/2026/11/30/rollout-2026-11-30T09-00-00-amostra-b.jsonl"), "utf8").split("\n")[2];
    writeFileSync(join(pasta, "rollout-grande.jsonl"), `${'{"type":"response_item","payload":{"text":"' + "x".repeat(4 << 20) + '"}}'}\n${linha}\n`);
    env.CODEX_HOME = join(raiz, "codex");
    expect((await fontes().codex()).leitura?.janelas[1].uso).toBe(0.63);
  });
});

describe("Kiro pelo uso.mjs (ACP)", () => {
  const kiro = (modo: string, ms = 3000) =>
    new Promise<string>((ok) =>
      execFile(process.execPath, [join(MOD, "plugins", "kiro", "uso.mjs"), String(ms)], { env: { ...env, PATH: `${NODE_DIR}:/usr/bin:/bin`, JSMD_HERDR_KIRO: join(AMOSTRAS, "kiro", "kiro-falso.mjs"), KIRO_FALSO: modo } }, (_e, so) => ok(String(so))),
    );
  it("válida: initialize, getUsage e a resposta numa linha", async () => {
    const o = JSON.parse(await kiro("ok"));
    expect(o.result.data.planName).toBe("KIRO STUDENT");
  });
  it("ausente: kiro-cli fora do PATH; pela fonte, vira 'kiro-cli não encontrado'", async () => {
    programa("node", `exec "${process.execPath}" "$@"`);
    expect(await fontes().kiro()).toEqual({ aviso: { tipo: "ausente", texto: "kiro-cli não encontrado" } });
  });
  it("roda na pasta vazia do Kiro, nunca onde o herdr estiver (o embrulho da jaula recusa a HOME e sai com 2)", async () => {
    programa("node", `exec "${process.execPath}" "$@"`);
    programa("kiro-cli", `pwd > "$HOME/onde"; printf '\njail: rode o agente dentro de um repositório\nmais\n' >&2; exit 2`);
    expect(await fontes().kiro()).toEqual({ aviso: { tipo: "erro", texto: "o kiro-cli saiu (2): jail: rode o agente dentro de um repositório" } });
    expect(readFileSync(join(casa, "onde"), "utf8").trim()).toBe(pastaDeUso(casaDoApp, "kiro"));
  });
  it("kiro-cli que sai sem responder e sem stderr: o código", async () => {
    programa("node", `exec "${process.execPath}" "$@"`);
    programa("kiro-cli", "exit 3");
    expect(await fontes().kiro()).toEqual({ aviso: { tipo: "erro", texto: "o kiro-cli saiu (3) sem responder" } });
  });
  it("kiro-cli que sai com 127 (o embrulho não achou o programa): ausente, como os outros, e não \"saiu (127)\"", async () => {
    expect(JSON.parse(await kiro("127"))).toEqual({ ausente: "kiro-cli" });
  });
  it("kiro-cli que sai com 126 (achou, mas não pôde rodar): erro próprio, não \"não encontrado\"", async () => {
    expect(JSON.parse(await kiro("126"))).toEqual({ erro: "não pôde rodar o kiro-cli (126: sem permissão de execução?)" });
  });
  it("inválida, recusa e mudo: aviso, nunca trava", async () => {
    expect(JSON.parse(await kiro("invalida")).result.success).toBe(false);
    expect(JSON.parse(await kiro("recusa")).erro).toBe("kiro-cli: não autenticado");
    const t0 = Date.now();
    expect(JSON.parse(await kiro("mudo", 1000)).erro).toBe("o kiro-cli não respondeu em 1 s");
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});

describe("Antigravity pelo agy --print /usage", () => {
  it("válida, ausente e inválida", async () => {
    expect(await fontes().agy()).toEqual({ aviso: { tipo: "ausente", texto: "agy não encontrado" } });
    programa("agy", `echo "$@" > "$HOME/args"; pwd > "$HOME/onde"; cat "${AMOSTRAS}agy/usage.json"`);
    const r = await fontes().agy();
    expect(r.leitura.janelas).toHaveLength(2);
    expect(readFileSync(join(casa, "args"), "utf8").trim()).toBe("--print /usage --output-format json --print-timeout 15s");
    expect(readFileSync(join(casa, "onde"), "utf8").trim()).toBe(pastaDeUso(casaDoApp, "agy"));
    programa("agy", `cat "${AMOSTRAS}agy/usage-invalida.json"`);
    expect((await fontes().agy()).aviso?.tipo).toBe("sem-dado");
    programa("agy", "exit 1");
    expect((await fontes().agy()).aviso?.tipo).toBe("erro");
  });
});

describe("Grok pelo fim do unified.jsonl", () => {
  it("válida, ausente e inválida", async () => {
    expect(await fontes().grok()).toEqual({ aviso: { tipo: "sem-dado", texto: "sem log do Grok nesta máquina" } });
    mkdirSync(join(casa, ".grok", "logs"), { recursive: true });
    copyFileSync(join(AMOSTRAS, "grok", "unified.jsonl"), join(casa, ".grok", "logs", "unified.jsonl"));
    expect((await fontes().grok()).leitura?.janelas[0].uso).toBe(0.48);
    copyFileSync(join(AMOSTRAS, "grok", "unified-invalida.jsonl"), join(casa, ".grok", "logs", "unified.jsonl"));
    expect((await fontes().grok()).aviso?.tipo).toBe("sem-dado");
  });
});

describe("esperas do delegate.sh", () => {
  it("lê o .cooldown de cada agente na pasta do delegate; ausente e lixo somem", async () => {
    const lidos: string[] = [];
    const arquivos: Record<string, string> = { codex: readFileSync(join(AMOSTRAS, "esperas/codex.cooldown"), "utf8"), kiro: "ontem" };
    const r = await fontes(async (c) => {
      lidos.push(c);
      const a = /\/(\w+)\.cooldown$/.exec(c)![1];
      if (a === "agy") throw new Error("ilegível");
      return arquivos[a] ?? null;
    }).esperas();
    expect(r).toEqual({ esperas: { codex: 1796226287000 } });
    expect(lidos).toEqual(["codex", "agy", "kiro", "grok", "cursor"].map((a) => `${casa}/.claude/orchestration/state/${a}.cooldown`));
  });
});

describe("DeepSeek pelo curl (saldo)", () => {
  // Chave FALSA: nenhuma chave de verdade entra em teste. O `curl` falso guarda o argv e a entrada e imita o `-w`.
  const CHAVE = "sk-falsa-0123456789abcdef";
  const execs: string[][] = [];
  const execQueGuarda = (comando: string, args: string[], opcoes: { timeout?: number } = {}) => (execs.push([comando, ...args]), exec(comando, args, opcoes));
  const ds = (): Promise<any> => criarFontes({ registro: registro(), exec: execQueGuarda, lerArquivo: async () => null, casa: () => casa, casaDoApp: () => casaDoApp, configDaChave: () => arquivoDaChave }).deepseek();
  const gravarChave = (texto: string, modo = 0o600) => {
    mkdirSync(dirname(arquivoDaChave), { recursive: true });
    writeFileSync(arquivoDaChave, texto);
    chmodSync(arquivoDaChave, modo);
  };
  const curlFalso = (corpo: string, http = 200, saida = 0) =>
    programa("curl", `[ "$1" = "-q" ] || { echo "sem -q: o curl leria o ~/.curlrc" >&2; exit 99; }\nprintf '%s\\n' "$@" > "$HOME/curl-args"\ncat > "$HOME/curl-stdin"\ncat "${AMOSTRAS}deepseek/${corpo}"\nprintf '\\njsmd-herdr-http ${http}\\n'\nexit ${saida}`);
  beforeEach(() => void (execs.length = 0));

  it("sem arquivo: diz que falta a chave, sem chamar o curl", async () => {
    curlFalso("saldo.json");
    expect(await ds()).toEqual({ aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" } });
    expect(existsSync(join(casa, "curl-args"))).toBe(false);
  });

  it("válida: a chave vai ao curl pela entrada (cabeçalho), nunca no argv de processo nenhum nem no resultado", async () => {
    gravarChave(`${CHAVE}\n`);
    curlFalso("saldo.json");
    const r = await ds();
    expect(r.leitura?.saldos).toEqual([{ moeda: "CNY", total: 110, concedido: 10, recarregado: 100 }]);
    expect(r.permissao).toBeUndefined();
    expect(readFileSync(join(casa, "curl-stdin"), "utf8")).toBe(`Authorization: Bearer ${CHAVE}\n`);
    const argsDoCurl = readFileSync(join(casa, "curl-args"), "utf8");
    expect(argsDoCurl).toContain("https://api.deepseek.com/user/balance");
    expect(argsDoCurl).toContain("@-");
    expect(argsDoCurl.split("\n")[0]).toBe("-q"); // primeiro argumento: o curl não lê o ~/.curlrc (um --trace-ascii lá gravaria a chave)
    expect(argsDoCurl).not.toContain(CHAVE);
    expect(JSON.stringify(execs)).not.toContain(CHAVE);
    expect(JSON.stringify(execs)).toContain(arquivoDaChave);
    expect(JSON.stringify(r)).not.toContain(CHAVE);
  });

  it("tolera espaço nas pontas e o \\r do Windows; chave com espaço no meio ou vazia é recusada", async () => {
    curlFalso("saldo.json");
    gravarChave(`  ${CHAVE}\r\nsegunda linha ignorada\n`);
    expect((await ds()).leitura?.saldos[0].total).toBe(110);
    expect(readFileSync(join(casa, "curl-stdin"), "utf8")).toBe(`Authorization: Bearer ${CHAVE}\n`);
    gravarChave(`${CHAVE} \t\r\n`); // espaço antes do \r do Windows
    expect((await ds()).leitura?.saldos[0].total).toBe(110);
    expect(readFileSync(join(casa, "curl-stdin"), "utf8")).toBe(`Authorization: Bearer ${CHAVE}\n`);
    gravarChave("sk falsa\n");
    expect((await ds()).aviso?.texto).toBe("o arquivo da chave precisa ter só a chave, numa linha");
    gravarChave("");
    expect((await ds()).aviso?.texto).toBe("o arquivo da chave precisa ter só a chave, numa linha");
  });

  it("permissão mais aberta que 0600 avisa, e o saldo vem mesmo assim", async () => {
    gravarChave(CHAVE, 0o644);
    curlFalso("saldo.json");
    const r = await ds();
    expect(r.permissao).toBe("644");
    expect(r.leitura?.saldos[0].moeda).toBe("CNY");
  });

  it("chave atrás de um link: vale o modo do arquivo de verdade, não o 777 do link", async () => {
    const real = join(raiz, "cofre", "ds.key");
    mkdirSync(dirname(real), { recursive: true });
    writeFileSync(real, CHAVE);
    chmodSync(real, 0o600);
    mkdirSync(dirname(arquivoDaChave), { recursive: true });
    symlinkSync(real, arquivoDaChave);
    curlFalso("saldo.json");
    let r = await ds();
    expect(r.permissao).toBeUndefined();
    expect(r.leitura?.saldos[0].moeda).toBe("CNY");
    chmodSync(real, 0o640);
    r = await ds();
    expect(r.permissao).toBe("640");
  });

  it("recusa (401), falha do curl e resposta inválida viram aviso sem o corpo", async () => {
    gravarChave(CHAVE);
    curlFalso("recusada.json", 401);
    const r = await ds();
    expect(r.aviso?.texto).toMatch(/recusou a chave \(401\)/);
    expect(JSON.stringify(r)).not.toMatch(/fals|api key/i);
    programa("curl", "cat >/dev/null; exit 6");
    expect((await ds()).aviso?.texto).toBe("sem rede: não achou api.deepseek.com");
    curlFalso("saldo-invalido.json");
    expect((await ds()).aviso?.tipo).toBe("sem-dado");
  });

  it("sem curl no sistema: diz para instalar, nunca erro", async () => {
    gravarChave(CHAVE);
    // um PATH só com o que o sh limpo e o script usam (o curl de verdade do sistema fica de fora)
    const so = join(raiz, "so-o-basico");
    mkdirSync(so);
    for (const p of ["sh", "env", "awk", "timeout", "stat", "mkdir"]) {
      const onde = ["/usr/bin", "/bin"].map((d) => join(d, p)).find((x) => existsSync(x));
      if (onde) symlinkSync(onde, join(so, p));
    }
    env.PATH = so;
    expect((await ds()).aviso).toEqual({ tipo: "ausente", texto: "curl não encontrado: instale o curl para ver o saldo" });
  });
});
