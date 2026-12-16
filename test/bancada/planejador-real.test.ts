// M7 com o Claude DE VERDADE (teste marcado: só roda com `REAL=1`). Um planejador (Haiku, esforço baixo) recebe a
// primeira mensagem do mod (só o caminho das orientações dele e o id do épico) e um épico trivial tem de receber ao
// menos uma proposta pelo programa de tickets, sem nenhum ticket novo e sem mexer no repositório. Gasto mínimo: um
// planejador `claude --model haiku --effort low`, parado assim que a primeira proposta chega.
//
// O arranjo é o do `gestor-real.test.ts`, sem a janela: core isolado (`nucleoIsolado`, ambiente limpo, sem
// `CLAUDECODE`/`CLAUDE_CODE_*`, `AGENT_NOTIFY_OFF=1`), casa descartável em `$XDG_RUNTIME_DIR/as-real-*` com o programa
// de tickets e o `node` (o `instalar`), repositório git descartável. O planejador sobe pelo mesmo caminho de
// `gestor-do-mod.js#iniciarPlanejador`, com as funções puras de `lib/gestor.js`: grava as orientações, `hc run --bg` com
// os rótulos, espera a subida e manda a primeira mensagem. O que o mod deixa para a pessoa (o diálogo de confiança e os
// pedidos de permissão de ferramenta) o teste faz, como no do gestor.
//
// EFEITO COLATERAL CONHECIDO: o diálogo de confiança grava a pasta descartável em `~/.claude.json` (o claude não tem
// opção sem isso); a entrada fica lá depois que a pasta some.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { equipeDaPasta, lerEquipe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { argsDoPlanejador, caminhosDoGestor, nomeDoPlanejador, orientacoesEfetivas, primeiraMensagemDoPlanejador } from "../../mod/jsmd-herdr/plugins/fluxo/gestor.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const TICKETS = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const PASTA = "p-real";
const EPICO = "real";
const LIMITE_MS = 5 * 60_000;
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const json = (s: string): any => {
  try {
    return JSON.parse(s.trim().split("\n").filter(Boolean).at(-1) ?? "");
  } catch {
    return null;
  }
};

describe.skipIf(!process.env.REAL)("M7 com o claude de verdade: um planejador Haiku propõe ao menos um ticket", () => {
  let nucleo: NucleoIsolado;
  let raiz = "";
  let casa = "";
  let repo = "";
  let planejador = "";
  let parar = false;
  const confiados = new Map<string, number>();
  const permitidos = new Map<string, number>();
  const aprovacoes: string[] = [];

  const tk = (args: string[]) => JSON.parse(execFileSync("node", [TICKETS, ...args, "--casa", casa], { encoding: "utf8" }).trim());
  const arquivo = (nome: string, texto: string) => (writeFileSync(join(raiz, nome), texto), join(raiz, nome));
  const propostas = () => (tk(["propostas", "--epico", EPICO]).epicos[0]?.propostas ?? []) as any[];
  const hcJson = async (args: string[]) => json((await nucleo.hc([...args, "--json"])).stdout);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });

  /** Passa o diálogo de confiança e aprova uma vez cada pedido de permissão (no produto, a pessoa faz isso). */
  async function vigiar() {
    while (!parar) {
      try {
        for (const t of (await hcJson(["ls"]))?.terminals ?? []) {
          const g = await hcJson(["get", t.address]);
          const st = g?.status;
          const trava = st?.state === "blocked" && /trust/i.test(JSON.stringify(st));
          if (trava && Date.now() - (confiados.get(g.address) ?? 0) > 4000) {
            confiados.set(g.address, Date.now());
            await nucleo.hc(["keys", g.address, "down", "enter"]);
          } else if (st?.state === "blocked" && !trava && Date.now() - (permitidos.get(g.address) ?? 0) > 4000) {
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

  async function diagnostico() {
    const tela = planejador ? (await nucleo.hc(["read", planejador, "--lines", "60"])).stdout.trim().split("\n").slice(-40).join("\n") : "(sem planejador)";
    return `propostas: ${JSON.stringify(propostas())}\naprovações: ${JSON.stringify(aprovacoes)}\n--- tela do planejador ---\n${tela}`;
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
    writeFileSync(join(repo, "LEIAME.md"), "# loja\n\nUm projeto vazio.\n");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "início");
    instalar({ casa });
    instalarPlugins({ casa, nomes: ["fluxo"] }); // Épicos e o planejador são do plugin fluxo (G01b)
    nucleo = await nucleoIsolado();
  }, 120_000);

  afterAll(async () => {
    parar = true;
    try {
      if (nucleo) for (const t of (await hcJson(["ls"]))?.terminals ?? []) await nucleo.hc(["kill", t.address, "--json"]);
    } finally {
      await nucleo?.parar();
      if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
    }
  }, 60_000);

  it("o épico trivial recebe ao menos uma proposta, sem ticket novo e sem mudar o repositório", async () => {
    const equipe = equipeDaPasta(lerEquipe({ v: 1, pastas: { [PASTA]: { provedores: ["claude"], gestor: { programa: "claude", modelo: "haiku", esforco: "low" } } } }), PASTA);
    tk(["epico-novo", "--pasta", PASTA, "--id", EPICO, "--titulo", "Saudação", "--instrucoes",
      arquivo("instrucoes.md", "Criar um arquivo OLA.txt com a palavra ola na raiz do repositório. É uma tarefa só: uma proposta basta.")]);
    const caminhos = caminhosDoGestor(casa, PASTA, { node: process.execPath });
    const ori = orientacoesEfetivas({ equipe, idDaPasta: PASTA, caminhos });
    mkdirSync(caminhos.orientacoes, { recursive: true });
    writeFileSync(caminhos.planejador, ori.planejador);

    const vigia = vigiar();
    try {
      const args = argsDoPlanejador({ idDoEpico: EPICO, idDaPasta: PASTA, cwd: repo, equipe });
      expect(args!.join(" ")).toContain("--model haiku --effort low");
      const criado = json((await nucleo.hc(args!)).stdout);
      expect(criado?.address, "hc run do planejador").toBeTruthy();
      planejador = criado.address;
      expect(criado.name).toBe(nomeDoPlanejador(EPICO));
      await esperar(async () => (await hcJson(["get", planejador]))?.status?.state === "idle", 90_000, "o planejador subir até o idle");
      const primeira = primeiraMensagemDoPlanejador({ idDoEpico: EPICO, caminhoDoPlanejador: caminhos.planejador });
      expect(primeira).not.toContain("OLA.txt");
      const enviada = await nucleo.hc(["send", planejador, primeira, "--json"]);
      expect(enviada.code, `hc send: ${enviada.stderr || enviada.stdout}`).toBe(0);
      await esperar(() => propostas().length >= 1, LIMITE_MS, "a primeira proposta chegar");
    } finally {
      parar = true;
      writeFileSync(join(raiz, "aprovacoes.json"), JSON.stringify(aprovacoes));
      await vigia;
      if (planejador) await nucleo.hc(["kill", planejador, "--json"]); // gasto mínimo: para assim que propôs
    }

    const [p] = propostas();
    expect(p.titulo.length).toBeGreaterThan(0);
    const inteira = tk(["propostas", "--epico", EPICO, "--proposta", p.id]).proposta;
    expect(inteira.descricao.length).toBeGreaterThan(0);
    // propor não cria ticket nem mexe no repositório
    expect(tk(["listar", "--epico", EPICO]).epicos[0].tickets).toEqual([]);
    expect(git(repo, "status", "--porcelain").trim(), "o planejador não muda o repositório").toBe("");
    expect(git(repo, "log", "--format=%s").trim()).toBe("início");
  }, 8 * 60_000);
});
