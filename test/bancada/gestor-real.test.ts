// M3 com o Claude DE VERDADE (teste marcado: só roda com `REAL=1`, entra no `make test-real`). Um gestor (Haiku, esforço
// baixo) recebe a primeira mensagem do mod (só o caminho das orientações e o id do épico), delega UM ticket trivial a um
// trabalhador (Haiku, esforço baixo) numa worktree nova, e o ticket tem de chegar a "pronto" ou "revisão" com relato e commit. Gasto
// mínimo: no máximo um gestor e um trabalhador, os dois `claude --model haiku --effort low`.
//
// Parte do arranjo é a do teste com agentes falsos (`gestor.test.ts`), sem a janela: core isolado (`nucleoIsolado`,
// ambiente limpo, sem `CLAUDECODE`/`CLAUDE_CODE_*`, `AGENT_NOTIFY_OFF=1`), uma casa descartável em
// `$XDG_RUNTIME_DIR/as-real-*` com o programa de tickets e o `node` (o `instalar`), um repositório git descartável.
// O gestor sobe pelo mesmo caminho de `gestor-do-mod.js#iniciarGestor`, com as mesmas funções puras de `lib/gestor.js`
// (esse arquivo importa `herdr` e só roda dentro do app): grava as orientações da pasta, `hc run --bg` com os rótulos,
// espera a subida e manda a primeira mensagem. O que o mod deixa para a pessoa (o diálogo de confiança) o teste faz: o
// claude informa `blocked {kind: permission, msg: "trust this folder"}` (pesquisa da M0, 2.3 e 6.8) e a opção marcada é "No, exit": passa com `hc keys <t> down enter` (medido em 2026-12-02)
// Vale para as duas pastas: a do repositório e a da worktree do trabalhador.
//
// EFEITO COLATERAL CONHECIDO: o diálogo de confiança grava as pastas descartáveis em `~/.claude.json` (o claude não tem
// opção sem isso). As entradas ficam lá depois que as pastas somem; não há como evitar sem mexer no arquivo do usuário.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { equipeDaPasta, lerEquipe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { DADOS, argsDoInicio, caminhosDoGestor, nomeDoGestor, orientacoesEfetivas, primeiraMensagem } from "../../mod/jsmd-herdr/plugins/fluxo/gestor.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const TICKETS = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const PASTA = "p-real";
const EPICO = "real";
const LIMITE_MS = 7.5 * 60_000;
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const json = (s: string): any => {
  try {
    return JSON.parse(s.trim().split("\n").filter(Boolean).at(-1) ?? "");
  } catch {
    return null;
  }
};

describe.skipIf(!process.env.REAL)("M3 com o claude de verdade: gestor Haiku delega um ticket a um trabalhador Haiku", () => {
  let nucleo: NucleoIsolado;
  let raiz = "";
  let casa = "";
  let repo = "";
  let gestor = "";
  let parar = false;
  const vistos = new Set<string>(); // terminais com rótulo de ticket que o vigia viu (os trabalhadores)
  const confiados = new Map<string, number>(); // terminal → quando mandamos o Enter pela última vez

  const tk = (args: string[]) => JSON.parse(execFileSync("node", [TICKETS, ...args, "--casa", casa], { encoding: "utf8" }).trim());
  const arquivo = (nome: string, texto: string) => (writeFileSync(join(raiz, nome), texto), join(raiz, nome));
  const ticketsDoEpico = () => tk(["listar", "--epico", EPICO]).epicos[0].tickets as any[];
  const hcJson = async (args: string[]) => json((await nucleo.hc([...args, "--json"])).stdout);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });

  /** Vigia: passa o diálogo de confiança de qualquer terminal que o claude bloqueie por isso, e anota os trabalhadores. */
  const permitidos = new Map<string, number>();
  const aprovacoes: string[] = [];
  async function vigiar() {
    while (!parar) {
      try {
        for (const t of (await hcJson(["ls"]))?.terminals ?? []) {
          const g = await hcJson(["get", t.address]);
          if (!g) continue;
          if (g.labels?.["jsmd-herdr.ticket"]) vistos.add(g.address);
          const st = g.status;
          const trava = st?.state === "blocked" && /trust/i.test(JSON.stringify(st));
          if (trava && Date.now() - (confiados.get(g.address) ?? 0) > 4000) {
            confiados.set(g.address, Date.now());
            await nucleo.hc(["keys", g.address, "down", "enter"]); // a marcada é "No, exit": seta para "Yes, I trust this folder" e Enter
          } else if (st?.state === "blocked" && !trava && Date.now() - (permitidos.get(g.address) ?? 0) > 4000) {
            // No produto, o pedido de permissão (editar, rodar comando) aparece ao usuário em "Precisa de você"; aqui o
            // teste faz esse papel: a opção marcada é "Yes", e o Enter aprova uma vez. Conta para o relato.
            permitidos.set(g.address, Date.now());
            aprovacoes.push(String(st?.msg ?? st?.kind ?? "permissão"));
            await nucleo.hc(["keys", g.address, "enter"]);
          }
        }
      } catch {
        // o core pode estar parando
      }
      await dorme(1000);
    }
  }

  /** Onde o fluxo parou: estado dos tickets, `hc ls` e o fim da tela do gestor e dos trabalhadores. */
  async function diagnostico() {
    const partes = [`tickets: ${JSON.stringify(ticketsDoEpico().map((t) => ({ id: t.id, estado: t.estado, relato: !!t.relato, execucao: t.execucao, worktree: t.worktree })))}`];
    partes.push(`hc ls: ${(await nucleo.hc(["ls", "--json"])).stdout.trim()}`);
    const lista = (await hcJson(["ls"]))?.terminals ?? [];
    for (const t of lista) {
      const tela = (await nucleo.hc(["read", t.address, "--lines", "40"])).stdout.trim().split("\n").slice(-25).join("\n");
      partes.push(`--- tela de ${t.address} (${t.name}) ---\n${tela}`);
    }
    return partes.join("\n");
  }

  async function esperar(f: () => boolean | Promise<boolean>, ms: number, passo: string) {
    const fim = Date.now() + ms;
    while (!(await f())) {
      if (Date.now() > fim) throw new Error(`o fluxo parou em: ${passo}\n${await diagnostico()}`);
      await dorme(1500);
    }
  }

  beforeAll(async () => {
    raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-real-"));
    casa = join(raiz, "casa");
    repo = join(raiz, "loja");
    mkdirSync(repo);
    git(repo, "init", "-q", "-b", "main");
    git(repo, "config", "user.email", "t@x");
    git(repo, "config", "user.name", "t");
    writeFileSync(join(repo, "LEIAME.md"), "# loja\n");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "início");
    instalar({ casa });
    instalarPlugins({ casa, nomes: ["codex", "fluxo"] }); // o codex vem do plugin (D79), o gestor do fluxo;
    // o programa de tickets em <casa>/mods/jsmd-herdr/scripts e o node em data/jsmd-herdr-mod/node
    nucleo = await nucleoIsolado();
  }, 120_000);

  afterAll(async () => {
    parar = true;
    try {
      // Parar a árvore como o mod: o gestor primeiro (a cascata leva os filhos), depois quem sobrar.
      if (nucleo) {
        if (gestor) await nucleo.hc(["kill", gestor, "--json"]);
        for (const t of (await hcJson(["ls"]))?.terminals ?? []) await nucleo.hc(["kill", t.address, "--json"]);
      }
    } finally {
      await nucleo?.parar();
      if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
    }
  }, 60_000);

  it("o ticket trivial chega a pronto: relato gravado, OLA.txt commitado na worktree, um só trabalhador", async () => {
    // A equipe da pasta: gestor e trabalhador Haiku/low, um por vez.
    const equipe = equipeDaPasta(
      lerEquipe({
        v: 1,
        pastas: {
          [PASTA]: {
            provedores: ["claude"],
            gestor: { programa: "claude", modelo: "haiku", esforco: "low" },
            trabalhadores: [{ programa: "claude", modelo: "haiku", esforco: "low" }],
            simultaneos: 1,
          },
        },
      }),
      PASTA,
    );
    tk(["epico-novo", "--pasta", PASTA, "--id", EPICO, "--titulo", "Teste real"]);
    const tituloDoTicket = "Criar o OLA.txt";
    const descricao = "Crie o arquivo OLA.txt, com a palavra ola, na raiz da worktree e faça commit.";
    tk(["ticket-novo", "--epico", EPICO, "--titulo", tituloDoTicket, "--descricao-arquivo", arquivo("ticket.md", descricao)]);
    expect(ticketsDoEpico()).toHaveLength(1);

    // As orientações efetivas da pasta, onde o mod as grava.
    const caminhos = caminhosDoGestor(casa, PASTA, { node: process.execPath });
    const ori = orientacoesEfetivas({ equipe, idDaPasta: PASTA, caminhos });
    mkdirSync(caminhos.orientacoes, { recursive: true });
    writeFileSync(caminhos.gestor, ori.gestor);
    writeFileSync(caminhos.trabalhador, ori.trabalhador);
    expect(existsSync(caminhos.tickets)).toBe(true);

    const vigia = vigiar();
    try {
      // `iniciarGestor`: hc run --bg com os rótulos, espera a subida (aqui passando a confiança), primeira mensagem.
      const args = argsDoInicio({ idDoEpico: EPICO, cwd: repo, equipe });
      expect(args).not.toBeNull();
      expect(args!.join(" ")).toContain("--model haiku --effort low");
      const criado = json((await nucleo.hc(args!)).stdout);
      expect(criado?.address, "hc run do gestor").toBeTruthy();
      gestor = criado.address;
      expect(criado.name).toBe(nomeDoGestor(EPICO));
      await esperar(async () => (await hcJson(["get", gestor]))?.status?.state === "idle", 90_000, "o gestor subir até o idle (diálogo de confiança da pasta do repositório?)");
      const primeira = primeiraMensagem({ idDoEpico: EPICO, caminhoDoGestor: caminhos.gestor });
      const enviada = await nucleo.hc(["send", gestor, primeira, "--json"]);
      expect(enviada.code, `hc send da primeira mensagem: ${enviada.stderr || enviada.stdout}`).toBe(0);
      // Só o caminho das orientações e o id: nada de texto de ticket nem do épico.
      for (const texto of [tituloDoTicket, "OLA.txt", "Teste real", descricao]) expect(primeira).not.toContain(texto);
      expect(primeira).toContain(caminhos.gestor);

      // "revisão" também fecha o ciclo: com PR só por clique (D76), o gestor deixa o trabalho pronto localmente e
      // esperando a decisão do usuário (medido em 2026-12-02: o Haiku escolheu "revisão" depois de ler o relato).
      await esperar(() => ticketsDoEpico().every((t) => t.estado === "pronto" || t.estado === "revisao"), LIMITE_MS, "o ticket chegar a pronto ou revisão (ver o estado dele, o hc ls e a tela do gestor abaixo)");
    } finally {
      parar = true;
      writeFileSync(join(raiz, "aprovacoes.json"), JSON.stringify(aprovacoes)); // o que o teste aprovou no papel do usuário
      await vigia;
    }

    // O ticket em pronto, com relato gravado.
    const [t] = ticketsDoEpico();
    expect(["pronto", "revisao"]).toContain(t.estado);
    expect(t.relato, "relato registrado no ticket").toBeTruthy();
    const relato = join(casa, DADOS, t.relato);
    expect(existsSync(relato), `relato em ${relato}`).toBe(true);
    expect(statSync(relato).size).toBeGreaterThan(0);

    // OLA.txt commitado numa worktree nova (a única além da principal), com o conteúdo pedido.
    const wts = git(repo, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9)).filter((p) => p !== repo);
    expect(wts, `worktrees de ${repo}`).toHaveLength(1);
    const wt = wts[0];
    expect(readFileSync(join(wt, "OLA.txt"), "utf8").toLowerCase()).toContain("ola");
    expect(git(wt, "log", "--format=%s", "-1", "--", "OLA.txt").trim(), "commit que toca o OLA.txt").not.toBe("");
    expect(git(wt, "status", "--porcelain", "--", "OLA.txt").trim(), "OLA.txt sem alteração pendente").toBe("");
    expect(git(repo, "log", "--format=%s", "-1", "main").trim(), "a main não leva o commit do trabalhador").toBe("início");

    // Um só trabalhador lançado: uma só execução "andando" no histórico e um só terminal de ticket visto.
    expect(t.historico.filter((h: any) => h.para === "andando")).toHaveLength(1);
    expect([...vistos].length).toBeLessThanOrEqual(1);
  }, 9 * 60_000);
});
