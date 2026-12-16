// M3 na janela isolada (display virtual, core isolado), com agentes FALSOS (`test/fixtures/m3/claude-falso.mjs` no PATH
// do core como `claude`): o mod inicia o gestor de um épico pela janela Épicos, o gestor falso segue as orientações que
// o mod gravou (lê o arquivo, reconcilia, delega em worktrees de um repositório descartável, espera, lê os relatos) e
// os tickets chegam a "pronto" na janela. Mais: o limite de simultâneos, a equipe restrita, matar o gestor no meio,
// parar a árvore com um filho `--outlive-parent`. NADA de agente de verdade. AS_CAPTURAS=<pasta> guarda as capturas.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { mesclarTeclas, TECLAS } from "../../mod/jsmd-herdr/lib/teclas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const FALSO = join(import.meta.dirname, "../fixtures/m3/claude-falso.mjs");
const TICKETS = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms = 30_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(200);
  }
};

describe.skipIf(!temBancadaDeJanela())("M3: gestor e trabalhadores falsos na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-m3-"));
  const bin = join(raiz, "bin");
  const LOG = join(raiz, "falso.log");
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  const repo = (nome: string) => {
    const p = join(raiz, nome);
    mkdirSync(p, { recursive: true });
    execFileSync("git", ["init", "-q", "-b", "main", p]);
    writeFileSync(join(p, "LEIAME.md"), `# ${nome}\n`);
    execFileSync("git", ["-C", p, "add", "."]);
    execFileSync("git", ["-C", p, "-c", "user.email=t@x", "-c", "user.name=t", "commit", "-qm", "início"]);
    return p;
  };
  const loja = repo("loja");
  const trab = repo("trab");
  // uma pasta que não é repositório (a raiz do teste fica em $XDG_RUNTIME_DIR, fora de qualquer repositório)
  const solta = join(raiz, "solta");
  mkdirSync(solta, { recursive: true });

  const tk = (args: string[]) => JSON.parse(execFileSync("node", [TICKETS, ...args, "--casa", j.casa], { encoding: "utf8" }).trim());
  const arquivo = (nome: string, texto: string) => (writeFileSync(join(raiz, nome), texto), join(raiz, nome));
  const ticketsDe = (epico: string) => tk(["listar", "--epico", epico]).epicos[0].tickets as any[];
  const eventos = () => (existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const doEpico = async (epico: string) => JSON.parse((await nucleo.hc(["ls", "--json", "--label", `jsmd-herdr.epico=${epico}`])).stdout).terminals as any[];
  /** O máximo de trabalhadores ao mesmo tempo, pelos eventos de início e fim do log (do épico). */
  const maxJuntos = (epico: string) => {
    let n = 0;
    let max = 0;
    const meus = eventos().filter((e) => (e.tipo === "inicio" || e.tipo === "fim") && ticketsDe(epico).some((t) => t.id === e.ticket));
    for (const e of meus) {
      n += e.tipo === "inicio" ? 1 : -1;
      max = Math.max(max, n);
    }
    return max;
  };
  const novoEpico = (pasta: string, id: string, titulo: string, tickets: [string, string][], instrucoes?: string) => {
    tk(["epico-novo", "--pasta", pasta, "--id", id, "--titulo", titulo, ...(instrucoes ? ["--instrucoes", arquivo(`${id}-i.md`, instrucoes)] : [])]);
    for (const [t, d] of tickets) tk(["ticket-novo", "--epico", id, "--titulo", t, "--descricao-arquivo", arquivo(`${id}-${t}.md`, d)]);
  };
  const orientacoes = (pasta: string) => readFileSync(join(j.casa, "data/jsmd-herdr-mod/orientacoes", pasta, "gestor.md"), "utf8");
  const iniciar = (pasta: string, epico: string) => j.fazer(`jsmd-herdr.epicos.iniciar:${pasta}|${epico}`);

  beforeAll(async () => {
    mkdirSync(bin, { recursive: true });
    mkdirSync(capturas, { recursive: true });
    writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec node ${FALSO} "$@"\n`);
    chmodSync(join(bin, "claude"), 0o755);
    nucleo = await nucleoIsolado({ antesNoPath: [bin], extra: { FALSO_LOG: LOG, FALSO_DIR: raiz } });
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        instalarPlugins({ casa, nomes: ["codex", "fluxo"] }); // o codex e a confiança dele vêm do plugin (D79); o gestor, do fluxo
        writeFileSync(join(casa, "keys.json"), mesclarTeclas(null, TECLAS).texto);
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["jsmd-herdr.pastas"] = {
          v: 1, atribuicoes: {},
          pastas: [
            { id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: loja, maquina: null }] },
            { id: "p-trab", nome: "Trabalho", cor: "ansi4", dobrada: false, regras: [{ tipo: "caminho", caminho: trab, maquina: null }] },
            { id: "p-solta", nome: "Solta", cor: "ansi3", dobrada: false, regras: [{ tipo: "caminho", caminho: solta, maquina: null }] },
          ],
        };
        sh["jsmd-herdr.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
        // A loja liberou o Codex (e o tem na equipe); o trabalho é restrito: só o Claude, um por vez, com instruções.
        sh["jsmd-herdr.equipe"] = {
          v: 1,
          pastas: {
            "p-loja": { provedores: ["claude", "codex"], trabalhadores: [{ programa: "claude" }, { programa: "codex", quandoUsar: "Trabalho longo" }], simultaneos: 2 },
            "p-trab": { provedores: ["claude"], trabalhadores: [{ programa: "claude" }], simultaneos: 1, instrucoes: "Pasta do trabalho: nada sai da máquina." },
          },
        };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    await j.fazer("space.new", { name: "trab", folder: trab });
    await j.fazer("space.new", { name: "loja", folder: loja });
    await j.fazer("layout.select", { stack: "janelas", child: "epicos" });
    await dorme(800);
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
  });

  it("o gestor recebe só o caminho e o id, delega dois tickets em worktrees e eles chegam a pronto na janela", async () => {
    novoEpico("p-loja", "login", "Login novo", [["Tela de login", "Fazer a tela."], ["Rota da API", "POST /login."]], "Use TDD.");
    await dorme(1200);
    await j.captura(join(capturas, "m3-epicos-novo.png")); // o épico aparece pela vigia, sem clique nem terminal novo
    await iniciar("p-loja", "login");
    await ate(() => ticketsDe("login").every((t) => t.estado === "pronto"), 60_000, "os dois tickets em pronto");
    const ev = eventos();
    const msg = ev.find((e) => e.tipo === "gestor-msg" && e.epico === "login");
    expect(msg.caminho).toBe(join(j.casa, "data/jsmd-herdr-mod/orientacoes/p-loja/gestor.md"));
    for (const texto of ["Tela de login", "Rota da API", "Fazer a tela", "Login novo"]) expect(msg.msg).not.toContain(texto);
    expect(ev.find((e) => e.tipo === "instrucoes-do-epico").instrucoes).toBe("Use TDD.");
    const ori = ev.find((e) => e.tipo === "orientacoes" && e.epico === "login");
    expect(ori).toMatchObject({ limite: 2, teto: 80, worktreeNova: true });
    expect(ori.argvs.join("\n")).toContain("codex"); // a loja liberou o Codex
    expect(ev.filter((e) => e.tipo === "uso").every((e) => e.uso.ok && e.uso.cincoHoras === 14)).toBe(true);
    // cada ticket numa worktree nova, com o commit do trabalhador e o relato gravado
    for (const t of ticketsDe("login")) {
      expect(t.worktree).toMatch(new RegExp(`^${loja}-wt-${t.id}-`));
      expect(execFileSync("git", ["-C", t.worktree, "log", "--oneline", "-1"], { encoding: "utf8" })).toContain(`${t.id}: feito`);
      expect(existsSync(join(j.casa, "data/jsmd-herdr-mod", t.relato))).toBe(true);
    }
    expect(maxJuntos("login")).toBeLessThanOrEqual(2);
    await ate(async () => (await doEpico("login")).every((t) => t.name.startsWith("gestor-")), 10_000, "os trabalhadores saírem");
    await dorme(1500);
    await j.captura(join(capturas, "m3-epicos.png"));
    expect((await j.status()).errors).toEqual([]);
  });

  it("numa pasta com equipe restrita, as orientações não citam os outros provedores e o limite de 1 é respeitado", async () => {
    novoEpico("p-trab", "relatorio", "Relatório", [["Parte A", "a"], ["Parte B", "b"]]);
    await iniciar("p-trab", "relatorio");
    await ate(() => ticketsDe("relatorio").every((t) => t.estado === "pronto"), 60_000, "os tickets do trabalho em pronto");
    const texto = orientacoes("p-trab");
    expect(texto).not.toMatch(/codex|\bagy\b|kiro-cli|cursor-agent/);
    expect(texto).toContain("Pasta do trabalho: nada sai da máquina.");
    expect(texto).toMatch(/No máximo 1 trabalhadores/);
    expect(orientacoes("p-loja")).toContain("codex --no-daemon");
    expect(maxJuntos("relatorio")).toBe(1);
  });

  it("gestor morto no meio: parar a árvore alcança o filho --outlive-parent, e o reconciliar não deixa ticket em andando", async () => {
    writeFileSync(join(raiz, "travar"), "");
    novoEpico("p-loja", "lento", "Lento", [["Isto trava", "espera"], ["Isto sobrevive", "espera também"]]);
    await iniciar("p-loja", "lento");
    await ate(async () => (await doEpico("lento")).length === 3, 30_000, "o gestor e os dois trabalhadores");
    // os dois trabalhadores já com a tarefa (o gestor terminou o `hc send` do segundo)
    await ate(() => eventos().filter((e) => e.tipo === "inicio" && /trava|sobrevive/.test(e.titulo)).length === 2, 15_000, "as tarefas chegarem");
    expect(ticketsDe("lento").map((t) => t.estado)).toEqual(["andando", "andando"]);
    await dorme(1200);
    await j.captura(join(capturas, "m3-epicos-andando.png"));
    // a queda do gestor (fora da janela): a cascata leva o filho comum; o --outlive-parent fica
    const gestor = (await doEpico("lento")).find((t) => t.name.startsWith("gestor-"))!;
    await nucleo.hc(["kill", gestor.address]);
    await ate(async () => (await doEpico("lento")).length === 1, 10_000, "a cascata");
    const sobra = (await doEpico("lento"))[0];
    expect(sobra.name).toContain("t2");
    await dorme(500);
    await j.fazer("jsmd-herdr.epicos.parar-ja:p-loja|lento");
    await ate(async () => (await doEpico("lento")).length === 0, 15_000, "o filho --outlive-parent parar");
    await ate(() => ticketsDe("lento").every((t) => t.estado === "a-fazer"), 15_000, "a reconciliação");
    for (const t of ticketsDe("lento")) expect(t).toMatchObject({ execucao: "", terminal: "" });
    await j.captura(join(capturas, "m3-epicos-parado.png"));

    // de novo, sem trava: uma execução por ticket, e os dois chegam a pronto
    rmSync(join(raiz, "travar"));
    await iniciar("p-loja", "lento");
    await ate(() => ticketsDe("lento").every((t) => t.estado === "pronto"), 60_000, "os tickets lentos em pronto");
    for (const t of ticketsDe("lento")) {
      const andou = t.historico.filter((h: any) => h.para === "andando").map((h: any) => h.execucao);
      expect(new Set(andou).size).toBe(andou.length); // cada volta a andar é uma execução nova
      const inicios = eventos().filter((e) => e.tipo === "inicio" && e.ticket === t.id && andou.includes(e.exec));
      expect(inicios.filter((e) => e.exec === t.execucao)).toHaveLength(1);
    }
    expect((await j.status()).errors).toEqual([]);
  });

  it("a seção Gestor e equipe desenha, muda a equipe (o próximo gestor recebe), e o diálogo de novo ticket abre", async () => {
    await j.teclar("ctrl-comma");
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "as configurações");
    await dorme(500);
    // "Gestor e equipe" na navegação (diálogo 880x600 no meio da janela)
    await j.clicarEm(300, 410);
    await dorme(1500);
    await j.captura(join(capturas, "m3-config-gestor.png"));
    expect((await j.status()).errors).toEqual([]);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    // mudar a equipe pela seção: a pasta Trabalho passa a 2 simultâneos (um trabalhador só: o "+" sobe uma linha)
    await j.clicarEm(533, 256);
    await dorme(800);
    await j.clicarEm(694, 602);
    await dorme(800);
    await j.captura(join(capturas, "m3-config-gestor-trabalho.png"));
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "as configurações fecharem");
    novoEpico("p-trab", "relatorio2", "Relatório 2", [["Parte C", "c"], ["Parte D", "d"]]);
    await iniciar("p-trab", "relatorio2");
    await ate(() => ticketsDe("relatorio2").every((t) => t.estado === "pronto"), 60_000, "os tickets do relatório 2");
    expect(eventos().find((e) => e.tipo === "orientacoes" && e.epico === "relatorio2").limite).toBe(2);
    expect(orientacoes("p-trab")).toMatch(/No máximo 2 trabalhadores/);
    await j.fazer("jsmd-herdr.epicos.atualizar"); // o aviso de sucesso (no topo da lista) sai e o épico volta ao lugar
    await dorme(800);
    await j.clicarEm(1218, 221); // o "+ Ticket" do primeiro épico ("lento"), na linha TICKETS, à direita do "Planejar"
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o diálogo de novo ticket");
    await dorme(800);
    await j.captura(join(capturas, "m3-novo-ticket.png"));
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "o diálogo fechar");
    // G02: o diálogo de editar o épico com contexto, repositórios, pasta do gestor (com a sugestão) e espaço
    await j.fazer("jsmd-herdr.epicos.editar:p-trab|relatorio2");
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o diálogo de editar o épico");
    await dorme(1500);
    await j.captura(join(capturas, "m3-epicos-editar-repos.png"));
    expect((await j.status()).errors).toEqual([]);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "o diálogo de editar fechar");
  });

  it("gestor no diálogo de confiança: o mod não responde por você; respondido no terminal, a primeira mensagem vai sozinha, uma vez", async () => {
    writeFileSync(join(raiz, "pedir-confianca"), "");
    novoEpico("p-loja", "pasta-nova", "Pasta nova", [["Só um", "um"]]);
    await iniciar("p-loja", "pasta-nova");
    await ate(() => eventos().some((e) => e.tipo === "confianca" && e.resposta === "pedida"), 15_000, "o diálogo de confiança");
    const gestor = (await doEpico("pasta-nova"))[0];
    // o que o `hc ls --json` (a forma do `terminals()`) traz no bloqueio da subida: é nisso que a janela se apoia
    expect({ status: gestor.status, turn: gestor.turn, state: gestor.state }).toEqual({ status: "blocked", turn: 0, state: "live" });
    rmSync(join(raiz, "pedir-confianca"));
    await dorme(2500); // a janela redesenha, o gestor segue bloqueado: nada de mensagem nem de tecla por você
    expect(eventos().filter((e) => e.tipo === "confianca").map((e) => e.resposta)).toEqual(["pedida"]);
    expect(eventos().some((e) => e.tipo === "gestor-msg" && e.epico === "pasta-nova")).toBe(false);
    await j.captura(join(capturas, "m3-epicos-confianca.png"));
    // a pessoa responde no terminal do gestor (seta para baixo e Enter: "Yes, I trust this folder")
    await nucleo.hc(["keys", gestor.address, "down", "enter"]);
    await ate(() => ticketsDe("pasta-nova").every((t) => t.estado === "pronto"), 60_000, "o ticket da pasta nova em pronto");
    const msgs = eventos().filter((e) => e.tipo === "gestor-msg" && e.epico === "pasta-nova");
    expect(msgs).toHaveLength(1);
    expect(msgs[0].caminho).toBe(join(j.casa, "data/jsmd-herdr-mod/orientacoes/p-loja/gestor.md"));
    expect(eventos().some((e) => e.tipo === "msg-no-dialogo")).toBe(false);
    await dorme(1500);
    expect(eventos().filter((e) => e.tipo === "gestor-msg" && e.epico === "pasta-nova")).toHaveLength(1);
    expect((await j.status()).errors).toEqual([]);
  });

  it("gestor morto sem --outlive-parent: a janela reconcilia sozinha, sem clique, e nenhum ticket fica em andando", async () => {
    writeFileSync(join(raiz, "travar"), "");
    novoEpico("p-loja", "queda", "Queda", [["Isto trava A", "a"], ["Isto trava B", "b"]]);
    await iniciar("p-loja", "queda");
    await ate(async () => (await doEpico("queda")).length === 3, 30_000, "o gestor e os dois trabalhadores");
    await ate(() => eventos().filter((e) => e.tipo === "inicio" && /trava [AB]/.test(e.titulo)).length === 2, 15_000, "as tarefas chegarem");
    expect(ticketsDe("queda").map((t) => t.estado)).toEqual(["andando", "andando"]);
    const gestor = (await doEpico("queda")).find((t) => t.name.startsWith("gestor-"))!;
    await nucleo.hc(["kill", gestor.address]);
    await ate(async () => (await doEpico("queda")).length === 0, 10_000, "a cascata");
    await ate(() => ticketsDe("queda").every((t) => t.estado === "a-fazer"), 15_000, "a reconciliação sozinha");
    for (const t of ticketsDe("queda")) {
      expect(t).toMatchObject({ execucao: "", terminal: "" });
      expect(t.motivo).toMatch(/sumiu sem relato/);
    }
    // uma vez por mudança: o épico não volta a andar nem acumula voltas
    await dorme(2000);
    expect(ticketsDe("queda").map((t) => t.voltas)).toEqual([1, 1]);
    rmSync(join(raiz, "travar"));
    await j.captura(join(capturas, "m3-epicos-queda.png"));
    expect((await j.status()).errors).toEqual([]);
  });

  it("pasta fora de repositório com worktree nova: 'Iniciar gestor' desativado, e o comando avisa sem lançar ninguém (issue #1, B3)", async () => {
    novoEpico("p-solta", "fora", "Fora do repositório", [["Um", "um"]]);
    await j.fazer("space.new", { name: "solta", folder: solta }); // o escopo segue o espaço novo para a pasta Solta
    await j.fazer("layout.select", { stack: "janelas", child: "epicos" });
    await dorme(2500); // a leitura do repositório da pasta nova (um `git`) e o redesenho
    await j.captura(join(capturas, "m3-epicos-fora-de-repo.png"));
    await iniciar("p-solta", "fora");
    await dorme(2000);
    await j.captura(join(capturas, "m3-epicos-fora-de-repo-aviso.png"));
    expect(await doEpico("fora")).toEqual([]);
    expect(eventos().some((e) => e.tipo === "orientacoes" && e.epico === "fora")).toBe(false);
    expect((await j.status()).errors).toEqual([]);
  });
});
