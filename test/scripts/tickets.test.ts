import { execFile, execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as modelo from "../../mod/jsmd-herdr/plugins/fluxo/epico.js";

const { escrever, ler, novoEpico, novoTicket } = modelo as any;
const SCRIPT = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const execFileP = promisify(execFile);
const RAIZ = process.env.XDG_RUNTIME_DIR ?? "/tmp";
const criadas: string[] = [];
let casa = "";

type Saida = { code: number; json: any; stderr: string };
function rodar(args: string[], env: Record<string, string> = {}): Saida {
  const r = spawnSync("node", [SCRIPT, args[0], "--casa", casa, ...args.slice(1)], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", ...env },
  });
  const linhas = r.stdout.trim().split("\n");
  return { code: r.status ?? (r.signal ? 137 : -1), json: r.stdout.trim() ? JSON.parse(linhas.at(-1)!) : null, stderr: r.stderr };
}
const ok = (args: string[], env: Record<string, string> = {}) => {
  const r = rodar(args, env);
  expect(r.code, r.stderr).toBe(0);
  expect(r.json.ok).toBe(true);
  return r.json;
};
const dados = (...p: string[]) => join(casa, "data/jsmd-herdr-mod", ...p);
const arquivoDoEpico = (pasta: string, id: string) => dados("epicos", pasta, `${id}.md`);
const lerEpico = (pasta = "loja", id = "login") => ler(readFileSync(arquivoDoEpico(pasta, id), "utf8"));
const ticket = (id: string, pasta = "loja", ep = "login") => lerEpico(pasta, ep).tickets.find((t: any) => t.id === id);
const arquivo = (nome: string, conteudo: string) => {
  const p = join(casa, nome);
  writeFileSync(p, conteudo);
  return p;
};
const terminais = (lista: object[]) => arquivo(`terminais-${Math.random().toString(36).slice(2)}.json`, JSON.stringify({ hidden_finished: 0, terminals: lista }));

function epicoComDoisTickets() {
  ok(["epico-novo", "--pasta", "loja", "--titulo", "Login novo", "--id", "login", "--instrucoes", arquivo("instr.md", "Use TDD.")]);
  ok(["ticket-novo", "--epico", "login", "--titulo", "Tela", "--descricao-arquivo", arquivo("d1.md", "Fazer a tela de login.")]);
  ok(["ticket-novo", "--epico", "login", "--titulo", "API", "--origem", "entrada", "--descricao-arquivo", arquivo("d2.md", "Rota POST.")]);
}
const iniciarT1 = (execucao = "x1", env: Record<string, string> = {}) =>
  rodar(["iniciar", "--epico", "login", "--ticket", "t1", "--execucao", execucao, "--terminal", "w1", "--worktree", "/r/.wt/t1", "--branch", "as/t1"], env);

beforeEach(() => {
  casa = mkdtempSync(join(RAIZ, "as-tickets-"));
  criadas.push(casa);
});
afterAll(() => {
  for (const c of criadas) rmSync(c, { recursive: true, force: true });
});

describe("scripts/tickets.mjs: criar e ler", () => {
  it("epico-novo grava o épico na pasta certa, com instruções", () => {
    const r = ok(["epico-novo", "--pasta", "loja", "--titulo", "Login novo", "--instrucoes", arquivo("i.md", "Sem push.")]);
    expect(r.epico.id).toBe("login-novo");
    expect(existsSync(arquivoDoEpico("loja", "login-novo"))).toBe(true);
    expect(lerEpico("loja", "login-novo")).toMatchObject({ titulo: "Login novo", pasta: "loja", fonte: "local", instrucoes: "Sem push." });
    expect(existsSync(join(casa, "data/jsmd-herdr"))).toBe(false);
    // mesmo título: id novo, nunca sobrescreve
    expect(ok(["epico-novo", "--pasta", "loja", "--titulo", "Login novo"]).epico.id).toBe("login-novo-2");
    // id repetido em outra pasta é recusado (os comandos acham o épico só pelo id)
    expect(rodar(["epico-novo", "--pasta", "outra", "--titulo", "X", "--id", "login-novo"]).code).not.toBe(0);
  });

  it("ticket-novo, listar e ver; listar não leva a descrição", () => {
    epicoComDoisTickets();
    ok(["epico-novo", "--pasta", "outra", "--titulo", "Outro", "--id", "outro"]);
    const l = ok(["listar", "--pasta", "loja"]);
    expect(l.epicos).toHaveLength(1);
    expect(l.epicos[0]).toMatchObject({ id: "login", pasta: "loja", titulo: "Login novo" });
    expect(l.epicos[0].tickets.map((t: any) => [t.id, t.titulo, t.estado, t.origem])).toEqual([["t1", "Tela", "a-fazer", "local"], ["t2", "API", "a-fazer", "entrada"]]);
    expect(JSON.stringify(l)).not.toContain("Fazer a tela");
    expect(l.proximo).toBeNull();
    expect(ok(["listar"]).epicos.map((e: any) => e.id)).toEqual(["login", "outro"]);
    expect(ok(["listar", "--epico", "outro"]).epicos.map((e: any) => e.id)).toEqual(["outro"]);
    const v = ok(["ver", "--epico", "login", "--ticket", "t1"]);
    expect(v.ticket).toMatchObject({ id: "t1", titulo: "Tela", descricao: "Fazer a tela de login." });
    expect(v.epico).toMatchObject({ id: "login", instrucoes: "Use TDD." });
  });

  it("saída numa linha só; erro com código e mensagem", () => {
    epicoComDoisTickets();
    const r = spawnSync("node", [SCRIPT, "listar", "--casa", casa], { encoding: "utf8" });
    expect(r.stdout.trim().split("\n")).toHaveLength(1);
    const semCasa = spawnSync("node", [SCRIPT, "listar"], { encoding: "utf8" });
    expect(semCasa.status).not.toBe(0);
    expect(semCasa.stderr).toMatch(/--casa/);
    for (const args of [["nada"], ["ver", "--epico", "login", "--ticket", "t9"], ["ver", "--epico", "nao-existe", "--ticket", "t1"], ["ticket-novo", "--epico", "../x", "--titulo", "a"]]) {
      const e = rodar(args);
      expect(e.code).not.toBe(0);
      expect(e.json.ok).toBe(false);
      expect(e.json.erro).toBeTruthy();
      expect(e.stderr).toBeTruthy();
    }
  });

  it("listar pagina abaixo de 1 MiB e o cursor percorre tudo", () => {
    let e = novoEpico({ id: "grande", titulo: "Grande", pasta: "loja", agora: "2026-12-02T10:00:00.000Z" });
    for (let i = 0; i < 6000; i++) e = novoTicket(e, { titulo: `ticket ${i} ${"x".repeat(180)}`, descricao: "d", agora: "2026-12-02T10:00:00.000Z" }).epico;
    mkdirSync(dados("epicos", "loja"), { recursive: true });
    writeFileSync(arquivoDoEpico("loja", "grande"), escrever(e));
    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    do {
      const r = spawnSync("node", [SCRIPT, "listar", "--casa", casa, ...(cursor ? ["--pagina", cursor] : [])], { encoding: "utf8", maxBuffer: 64 << 20 });
      expect(Buffer.byteLength(r.stdout)).toBeLessThan(1 << 20);
      const j = JSON.parse(r.stdout);
      for (const ep of j.epicos) vistos.push(...ep.tickets.map((t: any) => t.id));
      cursor = j.proximo;
      expect(j.cortado).toBe(cursor !== null);
      paginas++;
    } while (cursor && paginas < 20);
    expect(paginas).toBeGreaterThan(1);
    expect(vistos).toHaveLength(6000);
    expect(new Set(vistos).size).toBe(6000);
  });
});

describe("scripts/tickets.mjs: transições", () => {
  it("iniciar, relatar, revisão e pronto; relato vai para relatos/<épico>/<ticket>-<execução>.md", () => {
    epicoComDoisTickets();
    expect(iniciarT1().code).toBe(0);
    expect(ticket("t1")).toMatchObject({ estado: "andando", execucao: "x1", terminal: "w1", worktree: "/r/.wt/t1", branch: "as/t1" });
    const pronto = rodar(["mover", "--epico", "login", "--ticket", "t1", "--estado", "pronto"]);
    expect(pronto.code).not.toBe(0);
    expect(pronto.json.erro).toMatch(/relato/);
    ok(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("rel.md", "Feito. Testes verdes.")]);
    expect(readFileSync(dados("relatos", "login", "t1-x1.md"), "utf8")).toBe("Feito. Testes verdes.");
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "revisao", "--execucao", "x1"]);
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "pronto"]);
    expect(ticket("t1")).toMatchObject({ estado: "pronto", relato: "relatos/login/t1-x1.md" });
  });

  it("pronto recusa quando o relato foi apagado do disco", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("rel.md", "ok")]);
    rmSync(dados("relatos", "login", "t1-x1.md"));
    expect(rodar(["mover", "--epico", "login", "--ticket", "t1", "--estado", "pronto"]).code).not.toBe(0);
  });

  it("uma execução por ticket; repetir o mesmo iniciar não muda nada", () => {
    epicoComDoisTickets();
    expect(iniciarT1("x1").code).toBe(0);
    const outra = iniciarT1("x2");
    expect(outra.code).not.toBe(0);
    expect(outra.json.erro).toMatch(/execução viva/);
    expect(iniciarT1("x1").code).toBe(0);
    expect(ticket("t1").execucao).toBe("x1");
  });

  it("transições inválidas, estado desconhecido e execução velha são recusados", () => {
    epicoComDoisTickets();
    expect(rodar(["mover", "--epico", "login", "--ticket", "t2", "--estado", "andando"]).code).not.toBe(0);
    expect(rodar(["mover", "--epico", "login", "--ticket", "t2", "--estado", "feito"]).code).not.toBe(0);
    ok(["mover", "--epico", "login", "--ticket", "t2", "--estado", "bloqueado", "--motivo", "falta acesso"]);
    expect(ticket("t2")).toMatchObject({ estado: "bloqueado", motivo: "falta acesso" });
    expect(rodar(["iniciar", "--epico", "login", "--ticket", "t2", "--execucao", "x5", "--terminal", "w5"]).code).not.toBe(0);
    iniciarT1();
    expect(rodar(["mover", "--epico", "login", "--ticket", "t1", "--estado", "a-fazer", "--execucao", "x0"]).code).not.toBe(0);
    expect(rodar(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x0", "--arquivo", arquivo("r.md", "a")]).code).not.toBe(0);
    expect(existsSync(dados("relatos", "login", "t1-x0.md"))).toBe(false);
  });

  it("relato repetido só regrava o arquivo", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("r.md", "primeiro")]);
    const h = ticket("t1").historico.length;
    ok(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("r.md", "segundo")]);
    expect(ticket("t1").historico).toHaveLength(h);
    expect(readFileSync(dados("relatos", "login", "t1-x1.md"), "utf8")).toBe("segundo");
  });
});

describe("scripts/tickets.mjs: reconciliar", () => {
  it("terminal morto sem relato volta a fazer; com relato vai a revisão; idempotente", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["iniciar", "--epico", "login", "--ticket", "t2", "--execucao", "y1", "--terminal", "w2"]);
    ok(["relatar", "--epico", "login", "--ticket", "t2", "--execucao", "y1", "--arquivo", arquivo("r.md", "feito")]);
    const lista = terminais([{ address: "t1", name: "w1", state: "finished", exit_code: 1 }, { address: "t2", name: "w2", state: "finished", exit_code: 0 }]);
    const r = ok(["reconciliar", "--epico", "login", "--terminais", lista]);
    expect(r.mudancas.map((m: any) => [m.ticket, m.para])).toEqual([["t1", "a-fazer"], ["t2", "revisao"]]);
    expect(ticket("t1")).toMatchObject({ estado: "a-fazer", execucao: "", voltas: 1 });
    expect(ticket("t1").motivo).toMatch(/w1/);
    expect(ticket("t2").estado).toBe("revisao");
    const antes = readFileSync(arquivoDoEpico("loja", "login"), "utf8");
    expect(ok(["reconciliar", "--epico", "login", "--terminais", lista]).mudancas).toEqual([]);
    expect(readFileSync(arquivoDoEpico("loja", "login"), "utf8")).toBe(antes);
  });

  it("terminal vivo segura o ticket; voltar N vezes bloqueia (--max-voltas)", () => {
    epicoComDoisTickets();
    iniciarT1();
    expect(ok(["reconciliar", "--epico", "login", "--terminais", terminais([{ address: "t1", name: "w1", state: "live" }])]).mudancas).toEqual([]);
    const vazio = terminais([]);
    ok(["reconciliar", "--epico", "login", "--terminais", vazio, "--max-voltas", "1"]);
    expect(ticket("t1").estado).toBe("a-fazer");
    iniciarT1("x2");
    ok(["reconciliar", "--epico", "login", "--terminais", vazio, "--max-voltas", "1"]);
    expect(ticket("t1").estado).toBe("bloqueado");
  });

  it("aponta terminal órfão do épico, limpa worktree que sumiu e recusa lista de terminais ilegível", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "a-fazer"]);
    const orfao = terminais([{ address: "t9", name: "w1", state: "live", labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.ticket": "t1", "jsmd-herdr.execucao": "x1" } }]);
    const wts = arquivo("wts.txt", "worktree /r\nHEAD abc\nbranch refs/heads/main\n\n");
    const r = ok(["reconciliar", "--epico", "login", "--terminais", orfao, "--worktrees", wts]);
    expect(r.orfaos).toEqual(["t9"]);
    expect(ticket("t1")).toMatchObject({ worktree: "", branch: "" });
    const lixo = arquivo("lixo.json", "{não é json");
    expect(rodar(["reconciliar", "--epico", "login", "--terminais", lixo]).code).not.toBe(0);
    expect(rodar(["reconciliar", "--epico", "login", "--terminais", arquivo("obj.json", "{\"x\":1}")]).code).not.toBe(0);
  });
});

describe("scripts/tickets.mjs: quedas e trava", () => {
  it("queda entre lançar e registrar (antes de gravar): trava velha quebrada, ticket livre, uma execução", () => {
    epicoComDoisTickets();
    const caiu = iniciarT1("x1", { AS_TICKETS_QUEDA: "iniciar:antes-de-gravar" });
    expect(caiu.code).not.toBe(0);
    expect(existsSync(dados("epicos", "loja", "login.lock"))).toBe(true); // a trava do morto ficou
    expect(ticket("t1").estado).toBe("a-fazer");
    expect(ok(["reconciliar", "--epico", "login", "--terminais", terminais([])]).mudancas).toEqual([]);
    expect(iniciarT1("x2").code).toBe(0);
    expect(ticket("t1").execucao).toBe("x2");
    expect(existsSync(dados("epicos", "loja", "login.lock"))).toBe(false);
  });

  it("queda entre lançar e registrar (gravou, não respondeu): retry com a mesma execução vale, outra não; sem terminal volta a fazer", () => {
    epicoComDoisTickets();
    const caiu = iniciarT1("x1", { AS_TICKETS_QUEDA: "iniciar:depois-de-gravar" });
    expect(caiu.code).not.toBe(0);
    expect(ticket("t1").estado).toBe("andando");
    expect(iniciarT1("x2").code).not.toBe(0);
    expect(iniciarT1("x1").code).toBe(0);
    ok(["reconciliar", "--epico", "login", "--terminais", terminais([])]);
    expect(ticket("t1")).toMatchObject({ estado: "a-fazer", execucao: "" });
  });

  it("queda entre o relato e a gravação: reconciliar acha o relato e leva a revisão; pronto também o aceita", () => {
    epicoComDoisTickets();
    iniciarT1();
    const caiu = rodar(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("r.md", "feito")], { AS_TICKETS_QUEDA: "relatar:antes-de-gravar" });
    expect(caiu.code).not.toBe(0);
    expect(existsSync(dados("relatos", "login", "t1-x1.md"))).toBe(true);
    expect(ticket("t1").relato).toBe("");
    ok(["reconciliar", "--epico", "login", "--terminais", terminais([])]);
    expect(ticket("t1")).toMatchObject({ estado: "revisao", execucao: "x1", relato: "relatos/login/t1-x1.md" });
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "pronto"]);
  });

  it("queda no meio da escrita não corrompe o épico (temporário + rename)", () => {
    epicoComDoisTickets();
    const antes = readFileSync(arquivoDoEpico("loja", "login"), "utf8");
    expect(iniciarT1("x1", { AS_TICKETS_QUEDA: "gravar:antes-do-rename" }).code).not.toBe(0);
    expect(readFileSync(arquivoDoEpico("loja", "login"), "utf8")).toBe(antes);
    expect(iniciarT1("x1").code).toBe(0);
    expect(readdirSync(dados("epicos", "loja")).filter((n) => n.includes(".tmp"))).toEqual([]);
  });

  it("trava viva: espera curta e desiste com código próprio", () => {
    epicoComDoisTickets();
    writeFileSync(dados("epicos", "loja", "login.lock"), JSON.stringify({ pid: process.pid, desde: Date.now() }));
    const t0 = Date.now();
    const r = rodar(["ticket-novo", "--epico", "login", "--titulo", "X"]);
    const dt = Date.now() - t0;
    expect(r.code).toBe(4);
    expect(r.json.erro).toMatch(/ocupad/);
    expect(dt).toBeGreaterThan(1500);
    expect(dt).toBeLessThan(6000);
    rmSync(dados("epicos", "loja", "login.lock"));
  });

  it("dois (e mais) processos ao mesmo tempo não perdem ticket", async () => {
    epicoComDoisTickets();
    const n = 8;
    const rs = await Promise.all(
      Array.from({ length: n }, (_, i) => execFileP("node", [SCRIPT, "ticket-novo", "--casa", casa, "--epico", "login", "--titulo", `paralelo ${i}`])),
    );
    const ids = rs.map((r) => JSON.parse(r.stdout).ticket.id);
    expect(new Set(ids).size).toBe(n);
    const e = lerEpico();
    expect(e.tickets).toHaveLength(n + 2);
    expect(e.tickets.map((t: any) => t.titulo).filter((s: string) => s.startsWith("paralelo")).sort()).toEqual(Array.from({ length: n }, (_, i) => `paralelo ${i}`).sort());
    expect(existsSync(dados("epicos", "loja", "login.lock"))).toBe(false);
  });

  it("duas execuções disputando o mesmo ticket: só uma ganha", async () => {
    epicoComDoisTickets();
    const rs = await Promise.allSettled(
      ["x1", "x2", "x3", "x4"].map((x) =>
        execFileP("node", [SCRIPT, "iniciar", "--casa", casa, "--epico", "login", "--ticket", "t1", "--execucao", x, "--terminal", `w-${x}`]),
      ),
    );
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(ticket("t1").historico.filter((h: any) => h.para === "andando")).toHaveLength(1);
  });
});

describe("scripts/tickets.mjs: Node", () => {
  it("só usa módulos do Node, o caminhos.js do núcleo e os puros do plugin", () => {
    const fonte = readFileSync(SCRIPT, "utf8");
    const imports = [...fonte.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const i of imports) expect(i.startsWith("node:") || i === "./epico.js" || i === "../../lib/caminhos.js" || i === "./rotulos-do-epico.js", i).toBe(true);
    expect(execFileSync("node", [SCRIPT, "--versao"], { encoding: "utf8" })).toMatch(/"node":"\>=18"/);
  });
});

describe("scripts/tickets.mjs: M3 (gestor)", () => {
  it("reconciliar aceita a lista de terminais no próprio argumento ($(hc ls --json))", () => {
    epicoComDoisTickets();
    expect(iniciarT1().code).toBe(0);
    const vivo = JSON.stringify({ hidden_finished: 0, terminals: [{ address: "t3", name: "w1", state: "live" }] });
    expect(ok(["reconciliar", "--epico", "login", "--terminais", vivo]).mudancas).toEqual([]);
    const r = ok(["reconciliar", "--epico", "login", "--terminais", '{"terminals":[]}']);
    expect(r.mudancas).toEqual([expect.objectContaining({ ticket: "t1", de: "andando", para: "a-fazer" })]);
    expect(rodar(["reconciliar", "--epico", "login", "--terminais", "{quebrado"]).code).toBe(2);
  });

  it("relatar com o ticket já em pronto é recusado e não reescreve o relato", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("r.md", "o aceito")]);
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "pronto", "--execucao", "x1"]);
    const r = rodar(["relatar", "--epico", "login", "--ticket", "t1", "--execucao", "x1", "--arquivo", arquivo("r2.md", "atrasado")]);
    expect(r.code).toBe(1);
    expect(r.json.erro).toMatch(/pronto/);
    expect(readFileSync(dados("relatos", "login", "t1-x1.md"), "utf8")).toBe("o aceito");
    expect(ticket("t1").estado).toBe("pronto");
  });

  it("reconciliar aceita as worktrees no próprio argumento ($(git worktree list --porcelain)); o gestor não é órfão", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "a-fazer"]);
    const vivos = JSON.stringify({ terminals: [
      { address: "t5", name: "gestor-login", state: "live", labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.papel": "gestor" } },
      { address: "t9", name: "w1", state: "live", labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.ticket": "t1", "jsmd-herdr.execucao": "x1" } },
    ] });
    const r = ok(["reconciliar", "--epico", "login", "--terminais", vivos, "--worktrees", "worktree /r\nHEAD abc\nbranch refs/heads/main\n"]);
    expect(r.orfaos).toEqual(["t9"]);
    expect(ticket("t1")).toMatchObject({ worktree: "", branch: "" });
  });

  it("o gestor acha os órfãos pela lista do épico (hc ls --json não traz rótulos); o gestor e o planejador não são órfãos", () => {
    epicoComDoisTickets();
    iniciarT1();
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "a-fazer"]);
    // a forma medida de `hc ls --json`: sem `labels`
    const todos = JSON.stringify({ terminals: [
      { address: "t5", name: "gestor-login", state: "live" },
      { address: "t6", name: "plan-login", state: "live" },
      { address: "t9", name: "w1", state: "live" },
      { address: "t10", name: "outro", state: "live" },
    ] });
    // `hc ls --json --label jsmd-herdr.epico=login`: os mesmos, só os do épico, também sem `labels`
    const doEpico = JSON.stringify({ terminals: [
      { address: "t5", name: "gestor-login", state: "live" },
      { address: "t6", name: "plan-login", state: "live" },
      { address: "t9", name: "w1", state: "live" },
    ] });
    // sem a lista do épico, nada aparece (o que acontecia com o gestor)
    expect(ok(["reconciliar", "--epico", "login", "--terminais", todos]).orfaos).toEqual([]);
    expect(ok(["reconciliar", "--epico", "login", "--terminais", todos, "--terminais-do-epico", doEpico]).orfaos).toEqual(["t9"]);
    // o trabalhador do ticket andando não é órfão
    iniciarT1("x2");
    expect(ok(["reconciliar", "--epico", "login", "--terminais", todos, "--terminais-do-epico", doEpico]).orfaos).toEqual([]);
    expect(ticket("t1").estado).toBe("andando");
    expect(rodar(["reconciliar", "--epico", "login", "--terminais", todos, "--terminais-do-epico", "{quebrado"]).code).toBe(2);
    // `$(hc ls --json --label …)` com o hc falhando chega vazio: erro de uso que aponta o hc, não "arquivo não existe"
    for (const vazio of ["", "\n"]) {
      const r = rodar(["reconciliar", "--epico", "login", "--terminais", todos, "--terminais-do-epico", vazio]);
      expect(r.code).toBe(2);
      expect(r.json.erro).toMatch(/--terminais-do-epico veio vazio: o `hc ls` falhou/);
    }
  });

  it("--worktrees vazio ou com o erro do git (fora de repositório) é erro de uso, não conferência pulada em silêncio", () => {
    epicoComDoisTickets();
    iniciarT1();
    for (const wts of ["", "\n", "fatal: not a git repository (or any of the parent directories): .git"]) {
      const r = rodar(["reconciliar", "--epico", "login", "--terminais", '{"terminals":[]}', "--worktrees", wts]);
      expect(r.code, JSON.stringify(wts)).toBe(2);
      expect(r.json.erro).toMatch(/não é um repositório/);
    }
    expect(ticket("t1").estado).toBe("andando"); // nada mudou
  });

  it("os dados moram onde o mod e o instalador dizem (lib/caminhos.js)", async () => {
    const { DADOS } = await import("../../mod/jsmd-herdr/lib/caminhos.js");
    epicoComDoisTickets();
    expect(existsSync(join(casa, DADOS, "epicos", "loja", "login.md"))).toBe(true);
  });

  it("instrucoes troca as do épico; listar --epico as traz, listar da pasta não", () => {
    epicoComDoisTickets();
    expect(ok(["listar", "--epico", "login"]).epicos[0].instrucoes).toBe("Use TDD.");
    expect(ok(["instrucoes", "--epico", "login", "--arquivo", arquivo("n.md", "Sem dependência nova.\n")]).mudou).toBe(true);
    expect(ok(["instrucoes", "--epico", "login", "--arquivo", arquivo("n2.md", "Sem dependência nova.")]).mudou).toBe(false);
    expect(lerEpico().instrucoes).toBe("Sem dependência nova.");
    expect(lerEpico().tickets).toHaveLength(2);
    expect(ok(["listar", "--pasta", "loja"]).epicos[0]).not.toHaveProperty("instrucoes");
    ok(["instrucoes", "--epico", "login", "--arquivo", arquivo("vazio.md", "")]);
    expect(ok(["listar", "--epico", "login"]).epicos[0].instrucoes).toBe("");
    expect(rodar(["instrucoes", "--epico", "nao-ha", "--arquivo", arquivo("x.md", "x")]).code).toBe(3);
  });

  it("titulo troca o título do épico (o id e o arquivo ficam); vazio é recusado", () => {
    epicoComDoisTickets();
    expect(ok(["titulo", "--epico", "login", "--titulo", "Login de novo"]).mudou).toBe(true);
    expect(ok(["titulo", "--epico", "login", "--titulo", "  Login de novo  "]).mudou).toBe(false);
    expect(lerEpico().titulo).toBe("Login de novo");
    expect(lerEpico().id).toBe("login");
    expect(lerEpico().tickets).toHaveLength(2);
    expect(rodar(["titulo", "--epico", "login", "--titulo", "   "]).code).not.toBe(0);
    expect(rodar(["titulo", "--epico", "nao-ha", "--titulo", "x"]).code).toBe(3);
  });
});

describe("scripts/tickets.mjs: propostas do planejador (M7)", () => {
  const propor = (titulo: string, extra: string[] = []) => ok(["proposta-nova", "--epico", "login", "--titulo", titulo, "--descricao-arquivo", arquivo(`p-${titulo}.md`, `Faça ${titulo}.\n\nPronto quando: o teste passa.`), ...extra]);

  it("proposta-nova, propostas e propostas --proposta; o listar do gestor não vê proposta nem o texto dela", () => {
    epicoComDoisTickets();
    expect(propor("Modelo").proposta).toMatchObject({ id: "p1", titulo: "Modelo", depende: [] });
    expect(propor("Rota", ["--depende", "p1"]).proposta.depende).toEqual(["p1"]);
    expect(propor("Painel", ["--depende", "p1,t2"]).proposta.depende).toEqual(["p1", "t2"]);
    const l = ok(["propostas", "--pasta", "loja"]);
    expect(l.epicos).toHaveLength(1);
    expect(l.epicos[0]).toMatchObject({ id: "login", pasta: "loja" });
    expect(l.epicos[0].propostas.map((p: any) => [p.id, p.titulo, p.depende])).toEqual([["p1", "Modelo", []], ["p2", "Rota", ["p1"]], ["p3", "Painel", ["p1", "t2"]]]);
    expect(JSON.stringify(l)).not.toContain("Pronto quando"); // a linha não leva o texto
    const um = ok(["propostas", "--epico", "login", "--proposta", "p3"]);
    expect(um.proposta.descricao).toBe("Faça Painel.\n\nPronto quando: o teste passa.");
    expect(um.proposta.dependencias).toEqual([{ id: "p1", tipo: "proposta", titulo: "Modelo" }, { id: "t2", tipo: "ticket", titulo: "API", estado: "a-fazer" }]);
    // o listar do gestor (com e sem --epico): só tickets
    for (const args of [["listar", "--epico", "login"], ["listar", "--pasta", "loja"], ["listar"]]) {
      const j = JSON.stringify(ok(args));
      for (const x of ["Modelo", "Rota", "Painel", "Pronto quando", "Faça", "\"p1\"", "propostas"]) expect(j).not.toContain(x);
    }
    expect(ok(["listar", "--epico", "login"]).epicos[0].tickets.map((t: any) => t.id)).toEqual(["t1", "t2"]);
    expect(ok(["listar", "--pasta", "loja"]).epicos[0].temInstrucoes).toBe(true);
  });

  it("aprovar vira ticket a fazer com origem planejador e as dependências; aprovada antes da outra, liga depois", () => {
    epicoComDoisTickets();
    propor("Modelo");
    propor("Painel", ["--depende", "p1,t2"]);
    const a = ok(["aprovar", "--epico", "login", "--proposta", "p2"]).ticket;
    expect(a).toMatchObject({ id: "t3", titulo: "Painel", estado: "a-fazer", origem: "planejador", proposta: "p2", depende: ["t2"], dependePendente: ["p1"] });
    expect(ok(["ver", "--epico", "login", "--ticket", "t3"]).ticket.descricao).toContain("Faça Painel.");
    ok(["aprovar", "--epico", "login", "--proposta", "p1"]);
    const t3 = ok(["listar", "--epico", "login"]).epicos[0].tickets.find((t: any) => t.id === "t3");
    expect(t3).toMatchObject({ depende: ["t2", "t4"], dependePendente: [] });
    expect(ok(["propostas", "--epico", "login"]).epicos).toEqual([]);
    expect(rodar(["aprovar", "--epico", "login", "--proposta", "p1"]).code).toBe(1);
  });

  it("descartar some com a proposta; quem dependia fica sem a dependência, com aviso", () => {
    epicoComDoisTickets();
    propor("Modelo");
    propor("Painel", ["--depende", "p1"]);
    ok(["aprovar", "--epico", "login", "--proposta", "p2"]);
    const d = ok(["descartar", "--epico", "login", "--proposta", "p1"]);
    expect(d.avisados).toEqual(["t3"]);
    expect(ok(["propostas", "--epico", "login"]).epicos).toEqual([]);
    expect(ticket("t3")).toMatchObject({ dependePendente: [], aviso: expect.stringContaining("p1 foi descartada") });
    expect(rodar(["propostas", "--epico", "login", "--proposta", "p1"]).code).toBe(3);
  });

  it("descrição com cerca e cabeçalho falsos não cria ticket nem proposta", () => {
    epicoComDoisTickets();
    const falso = "x\n```\n## Tickets\n\n### t9: falso\n- estado: pronto\n````\n## Propostas\n### p8: falsa\n- depende: t1\n---";
    ok(["proposta-nova", "--epico", "login", "--titulo", "Boa\n### t7: injetado", "--descricao-arquivo", arquivo("falso.md", falso)]);
    expect(ok(["listar", "--epico", "login"]).epicos[0].tickets.map((t: any) => t.id)).toEqual(["t1", "t2"]);
    const ps = ok(["propostas", "--epico", "login"]).epicos[0].propostas;
    expect(ps.map((p: any) => p.id)).toEqual(["p1"]);
    expect(ps[0].titulo).toBe("Boa ### t7: injetado");
    expect(ok(["propostas", "--epico", "login", "--proposta", "p1"]).proposta.descricao).toBe(falso);
    ok(["aprovar", "--epico", "login", "--proposta", "p1"]);
    expect(lerEpico().tickets.map((t: any) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(lerEpico().propostas).toEqual([]);
  });

  it("iniciar recusa o ticket com dependência fora de pronto (o gestor que ignorar a orientação não lança)", () => {
    epicoComDoisTickets();
    propor("Depois da API", ["--depende", "t2"]);
    ok(["aprovar", "--epico", "login", "--proposta", "p1"]); // t3 depende de t2
    const r = rodar(["iniciar", "--epico", "login", "--ticket", "t3", "--execucao", "x9", "--terminal", "w9"]);
    expect(r.code).toBe(1);
    expect(r.json.erro).toMatch(/depende de t2 \(a-fazer\)/);
    expect(ticket("t3").estado).toBe("a-fazer");
  });

  it("uso: --proposta inválida, propostas --proposta sem --epico, dependência inexistente", () => {
    epicoComDoisTickets();
    expect(rodar(["aprovar", "--epico", "login", "--proposta", "t1"]).code).toBe(2);
    expect(rodar(["propostas", "--proposta", "p1"]).code).toBe(2);
    expect(rodar(["proposta-nova", "--epico", "login", "--titulo", "X", "--depende", "p5"]).code).toBe(1);
    expect(rodar(["proposta-nova", "--epico", "login", "--titulo", "X", "--depende", "../x"]).code).toBe(1);
  });
});

describe("scripts/tickets.mjs: tetos da M7 (revisão)", () => {
  const MAX = String(64 * 1024); // AS_TICKETS_MAX_EPICO: o teto baixo do teste (as propostas somam no máximo 1/4 dele)
  const env = { AS_TICKETS_MAX_EPICO: MAX };

  it("a soma das descrições das propostas tem teto bem abaixo do épico; descartar pela janela continua valendo", () => {
    epicoComDoisTickets();
    const grande = arquivo("grande.md", "x".repeat(6000));
    for (let i = 0; i < 2; i++) ok(["proposta-nova", "--epico", "login", "--titulo", `P${i}`, "--descricao-arquivo", grande], env);
    const r = rodar(["proposta-nova", "--epico", "login", "--titulo", "Demais", "--descricao-arquivo", grande], env);
    expect(r.code).toBe(1);
    expect(r.json.erro).toMatch(/já somam .* aprove ou descarte/);
    ok(["descartar", "--epico", "login", "--proposta", "p1"], env);
    ok(["proposta-nova", "--epico", "login", "--titulo", "Cabe", "--descricao-arquivo", grande], env);
    expect(ok(["listar", "--epico", "login"], env).epicos[0].tickets).toHaveLength(2);
  });

  it("a gravação que passaria do tamanho máximo do épico é recusada e o épico segue legível", () => {
    epicoComDoisTickets();
    const desc = arquivo("d.md", "y".repeat(20 * 1024));
    let recusou: any = null;
    for (let i = 0; i < 6 && !recusou; i++) {
      const r = rodar(["ticket-novo", "--epico", "login", "--titulo", `T${i}`, "--descricao-arquivo", desc], env);
      if (r.code !== 0) recusou = r;
    }
    expect(recusou?.code).toBe(1);
    expect(recusou.json.erro).toMatch(/passaria do tamanho máximo .* nada foi gravado/);
    expect(statSync(arquivoDoEpico("loja", "login")).size).toBeLessThanOrEqual(Number(MAX));
    // todo comando segue funcionando
    expect(ok(["listar", "--epico", "login"], env).epicos[0].tickets.length).toBeGreaterThan(2);
    ok(["mover", "--epico", "login", "--ticket", "t1", "--estado", "bloqueado", "--motivo", "x"], env);
  });

  it("dependências acima de 32 são recusadas (sem corte calado); ticket-novo não aceita a origem planejador", () => {
    epicoComDoisTickets();
    for (let i = 0; i < 33; i++) ok(["proposta-nova", "--epico", "login", "--titulo", `P${i}`]);
    const ids = Array.from({ length: 33 }, (_, i) => `p${i + 1}`).join(",");
    const r = rodar(["proposta-nova", "--epico", "login", "--titulo", "Muitas", "--depende", ids]);
    expect(r.code).toBe(1);
    expect(r.json.erro).toMatch(/dependências demais \(33; no máximo 32\)/);
    const o = rodar(["ticket-novo", "--epico", "login", "--titulo", "Falso aprovado", "--origem", "planejador"]);
    expect(o.code).toBe(1);
    expect(o.json.erro).toMatch(/só vem de aprovar/);
  });
});
