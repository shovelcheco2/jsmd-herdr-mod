// O diálogo de confiança da pasta com o codex DE VERDADE (teste marcado: só roda com `REAL=1`; pesquisa 6.12, D77).
// Mede: o texto do diálogo na tela, a tecla que confia (a que `plugins/codex/confianca.js#lerDialogo` tira da tela), se o estado
// aparece no `hc` depois de confiar, quanto tempo cada passo leva, e um turno curto para conferir que a tarefa anda.
// Gasto mínimo: um codex no modelo mais barato (`gpt-5.6-luna`) com esforço `low`, um turno de uma palavra; um segundo
// codex numa pasta sem git só para ver se o diálogo aparece lá (nenhuma tecla, nenhum turno).
//
// Isolamento: core isolado (`nucleoIsolado`, ambiente limpo), pastas descartáveis em `$XDG_RUNTIME_DIR/as-cxreal-*`,
// nunca confiadas, e um `CODEX_HOME` descartável dentro delas: a confiança vai para o `config.toml` DELE, não para o
// `~/.codex/config.toml`. O login é o do usuário, por um link para o `~/.codex/auth.json` (nada é copiado). O teste
// confere o hash do `~/.codex/config.toml` e do `~/.codex/auth.json` antes e depois, e que o link continua link.
// RISCO do link: se o codex renovar o token no meio do teste, escreve no `auth.json` de verdade (ou troca o link por um
// arquivo e deixa o de verdade com o token velho). Rode só com o `last_refresh` recente (pesquisa 6.12).
// `AS_SAIDA=<pasta>` guarda a medida (`medida.json`) e a tela (sem caminhos: a pasta vira `<pasta>`).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { argvDe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { candidato } from "../../mod/jsmd-herdr/lib/confianca.js";
import { lerDialogo } from "../../mod/jsmd-herdr/plugins/codex/confianca.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const palavra = (st: any) => (typeof st === "string" ? st : st?.state ?? null);
const hash = (p: string) => (existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex") : null);
const CONFIG = join(homedir(), ".codex", "config.toml");
const AUTH = join(homedir(), ".codex", "auth.json");

describe.skipIf(!process.env.REAL)("codex de verdade: o diálogo de confiança da pasta", () => {
  let nucleo: NucleoIsolado;
  let raiz = "";
  let home = "";
  let pasta = "";
  let semGit = "";
  const configAntes = hash(CONFIG);
  const authAntes = hash(AUTH);

  beforeAll(async () => {
    raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-cxreal-"));
    home = join(raiz, "codex-home");
    mkdirSync(home);
    symlinkSync(AUTH, join(home, "auth.json"));
    pasta = join(raiz, "wt");
    mkdirSync(pasta);
    execFileSync("git", ["-C", pasta, "init", "-q", "-b", "main"]);
    writeFileSync(join(pasta, "LEIAME.md"), "# descartável\n");
    execFileSync("git", ["-C", pasta, "add", "."]);
    execFileSync("git", ["-C", pasta, "-c", "user.email=t@x", "-c", "user.name=t", "commit", "-qm", "início"]);
    semGit = join(raiz, "solta");
    mkdirSync(semGit);
    nucleo = await nucleoIsolado({ extra: { CODEX_HOME: home } });
  }, 60_000);

  afterAll(async () => {
    try {
      for (const n of ["cx", "cx2"]) await nucleo?.hc(["kill", n, "--json"]);
    } finally {
      await nucleo?.parar();
      if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
    }
  }, 60_000);

  it("a tela mostra o diálogo sem estado no hc; a tecla da tela confia; depois o estado aparece e um turno anda", async () => {
    const saida = process.env.AS_SAIDA || raiz;
    mkdirSync(saida, { recursive: true });
    const sem = (s: string) => s.split(pasta).join("<pasta>").split(semGit).join("<pasta>").split(raiz).join("<raiz>").split(homedir()).join("~");
    const get = async (t: string) => JSON.parse((await nucleo.hc(["get", t, "--json"])).stdout);
    const tela = async (t: string) => JSON.parse((await nucleo.hc(["read", t, "--json"])).stdout).text as string;
    // com o CODEX_HOME descartável: até o `--version` cria uma pasta temporária em `$CODEX_HOME/tmp` (medido)
    const medida: Record<string, any> = { versao: execFileSync("codex", ["--version"], { encoding: "utf8", env: { ...process.env, CODEX_HOME: home } }).trim() };
    const argv = argvDe({ programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" })!;
    medida.argv = argv;

    // 1. Sobe e espera o diálogo aparecer na tela (o hc não diz nada: sem estado).
    const t0 = Date.now();
    const criado = JSON.parse((await nucleo.hc(["run", "--bg", "--json", "--name", "cx", "--cwd", pasta, "--", ...argv])).stdout);
    expect(criado.address).toBeTruthy();
    let dialogo = null;
    let texto = "";
    while (Date.now() - t0 < 30_000) {
      texto = await tela("cx");
      dialogo = lerDialogo(texto);
      if (dialogo) break;
      await dorme(250);
    }
    medida.msAteODialogo = Date.now() - t0;
    medida.tela = sem(texto);
    writeFileSync(join(saida, `confianca-${medida.versao.split(" ").pop()}.txt`), medida.tela);
    expect(dialogo, `a tela não mostrou o diálogo em 30 s:\n${medida.tela}`).not.toBeNull();
    medida.teclas = dialogo!.teclas;
    medida.opcao = dialogo!.opcao;
    const noDialogo = await get("cx");
    medida.noDialogo = { status: noDialogo.status, reported: noDialogo.reported, turn: noDialogo.turn, state: noDialogo.state };
    expect(candidato(noDialogo), "o mod o tomaria por codex na subida").toBe(true);
    // o `hc wait` da subida não volta no diálogo: só no tempo esgotado
    const w0 = Date.now();
    const espera = await nucleo.hc(["wait", "cx", "--json", "--timeout", "3"]);
    medida.waitNoDialogo = { ms: Date.now() - w0, code: espera.code, saida: espera.stdout.trim() };

    // 2. A pasta solta (sem git): o diálogo aparece também? Só olha (8 s; a abertura mostra o campo de mensagem antes
    // do diálogo, então ele não serve de sinal); nenhuma tecla.
    await nucleo.hc(["run", "--bg", "--json", "--name", "cx2", "--cwd", semGit, "--", ...argv]);
    const s0 = Date.now();
    let textoSolto = "";
    while (Date.now() - s0 < 8_000) {
      textoSolto = await tela("cx2");
      if (lerDialogo(textoSolto)) break;
      await dorme(250);
    }
    medida.semGit = { dialogo: lerDialogo(textoSolto), ms: Date.now() - s0, tela: sem(textoSolto) };
    await nucleo.hc(["kill", "cx2", "--json"]);

    // 3. Confia com a tecla que a tela diz, e espera o estado aparecer.
    const k0 = Date.now();
    const teclou = await nucleo.hc(["keys", "cx", ...dialogo!.teclas, "--json"]);
    expect(teclou.code, teclou.stderr).toBe(0);
    let depois = await get("cx");
    while (Date.now() - k0 < 20_000 && depois.status == null) {
      await dorme(200);
      depois = await get("cx");
    }
    medida.msAteOEstado = Date.now() - k0;
    medida.depois = { status: depois.status, reported: depois.reported, turn: depois.turn, state: depois.state, report: depois.report ?? null };
    medida.telaDepois = sem(await tela("cx"));
    expect(depois.status, "o codex informa estado depois de confiar").not.toBeNull();
    expect(candidato(depois)).toBe(false);
    // a linha do tempo depois de confiar, sem tarefa: que estados vêm e se o turno anda sozinho
    const linha: { ms: number; status: string | null; turn: number }[] = [];
    while (Date.now() - k0 < 10_000) {
      const x = await get("cx");
      const ponto = { ms: Date.now() - k0, status: palavra(x.status), turn: x.turn };
      if (!linha.length || linha.at(-1)!.status !== ponto.status || linha.at(-1)!.turn !== ponto.turn) linha.push(ponto);
      await dorme(200);
    }
    medida.depoisDeConfiar = linha;

    // 4. Onde a confiança foi gravada: no config.toml do CODEX_HOME descartável.
    const configDescartavel = existsSync(join(home, "config.toml")) ? readFileSync(join(home, "config.toml"), "utf8") : null;
    medida.configDescartavel = configDescartavel && sem(configDescartavel);
    expect(configDescartavel ?? "").toContain(pasta);

    // 5. Um turno curto: a tarefa anda (turn sobe além do que estava).
    const turnoAntes = (await get("cx")).turn;
    const m0 = Date.now();
    const enviado = await nucleo.hc(["send", "cx", "Responda só com a palavra ok.", "--json"]);
    medida.send = enviado.stdout.trim();
    let g = await get("cx");
    while (Date.now() - m0 < 120_000 && !(g.turn > turnoAntes && ["idle", "done"].includes(palavra(g.status)!))) {
      await dorme(500);
      g = await get("cx");
    }
    medida.turno = { ms: Date.now() - m0, antes: turnoAntes, status: palavra(g.status), turn: g.turn };
    expect(g.turn).toBeGreaterThan(turnoAntes);

    // 6. Nada fora da pasta descartável: a config de verdade igual, o login intacto (o link segue link).
    medida.configDeVerdadeIgual = hash(CONFIG) === configAntes;
    medida.authIgual = hash(AUTH) === authAntes;
    medida.authAindaLink = lstatSync(join(home, "auth.json")).isSymbolicLink();
    writeFileSync(join(saida, "medida.json"), JSON.stringify(medida, null, 2));
    expect(medida.configDeVerdadeIgual, "~/.codex/config.toml mudou").toBe(true);
    expect(medida.authAindaLink).toBe(true);
    // O link escreve no arquivo de verdade: uma renovação do token no meio do teste mudaria o login do usuário (risco
    // registrado na pesquisa 6.12). Se mudou, o teste avisa.
    expect(medida.authIgual, "~/.codex/auth.json mudou (renovação de token pelo link?)").toBe(true);
  }, 5 * 60_000);
});
