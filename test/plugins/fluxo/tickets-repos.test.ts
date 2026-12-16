// G02 (HERDR-141): o programa de tickets com repos, espaco, pasta-gestor, contexto, configurar, iniciar com listas e o
// reconciliar com um `--worktrees <repo>=<saída>` por repositório.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as modelo from "../../../mod/jsmd-herdr/plugins/fluxo/epico.js";

const { ler } = modelo as any;
const SCRIPT = join(import.meta.dirname, "../../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const RAIZ = process.env.XDG_RUNTIME_DIR ?? "/tmp";
const criadas: string[] = [];
let casa = "";

type Saida = { code: number; json: any; stderr: string };
function rodar(args: string[]): Saida {
  const r = spawnSync("node", [SCRIPT, args[0], "--casa", casa, ...args.slice(1)], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } });
  const linhas = r.stdout.trim().split("\n");
  return { code: r.status ?? -1, json: r.stdout.trim() ? JSON.parse(linhas.at(-1)!) : null, stderr: r.stderr };
}
const ok = (args: string[]) => {
  const r = rodar(args);
  expect(r.code, r.stderr).toBe(0);
  expect(r.json.ok).toBe(true);
  return r.json;
};
const arquivoDoEpico = (id = "loja") => join(casa, "data/jsmd-herdr-mod/epicos/p", `${id}.md`);
const texto = (id = "loja") => readFileSync(arquivoDoEpico(id), "utf8");
const sha = (id = "loja") => createHash("sha256").update(texto(id)).digest("hex");
const lerEpico = (id = "loja") => ler(texto(id));
const tk = (id: string) => lerEpico().tickets.find((t: any) => t.id === id);
const arquivo = (nome: string, conteudo: string) => {
  const p = join(casa, nome);
  writeFileSync(p, conteudo);
  return p;
};
const VAZIO = '{"terminals":[]}';
const doisRepos = () => ok(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--repos", "/r/front,/r/back"]);

beforeEach(() => {
  casa = mkdtempSync(join(RAIZ, "as-tickets-repos-"));
  criadas.push(casa);
});
afterAll(() => {
  for (const c of criadas) rmSync(c, { recursive: true, force: true });
});

describe("G02 tickets.mjs: épico com repos, espaço, pasta do gestor e contexto", () => {
  it("epico-novo grava os quatro; listar --epico e ver os mostram idênticos; o listar geral só diz se há contexto", () => {
    ok(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--repos", "/r/front,/r/back", "--espaco", "s1", "--pasta-gestor", "/r",
      "--contexto", arquivo("ctx.md", "links: https://x\nnotas")]);
    const um = ok(["listar", "--epico", "loja"]).epicos[0];
    expect(um).toMatchObject({ repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", contexto: "links: https://x\nnotas", temContexto: true });
    const geral = ok(["listar"]).epicos[0];
    expect(geral).toMatchObject({ repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", temContexto: true });
    expect(geral.contexto).toBeUndefined();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    const v = ok(["ver", "--epico", "loja", "--ticket", "t1"]);
    expect(v.epico).toMatchObject({ repos: ["/r/front", "/r/back"], espaco: "s1", pastaGestor: "/r", contexto: "links: https://x\nnotas" });
  });

  it("--repos aceita array JSON (caminho com vírgula); caminho relativo é erro de uso", () => {
    ok(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--repos", '["/r/a,b","/r/c"]']);
    expect(lerEpico().repos).toEqual(["/r/a,b", "/r/c"]);
    const r = rodar(["epico-novo", "--pasta", "p", "--titulo", "X", "--id", "x", "--repos", "relativo"]);
    expect(r.code).toBe(2);
    expect(rodar(["epico-novo", "--pasta", "p", "--titulo", "X", "--id", "x", "--pasta-gestor", "rel"]).code).toBe(2);
    expect(existsSync(arquivoDoEpico("x"))).toBe(false);
  });

  it("contexto acima de 64 KiB é recusado (código 1, como as instruções) e nenhum épico nasce", () => {
    const r = rodar(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--contexto", arquivo("g.md", "x".repeat(64 * 1024 + 1))]);
    expect(r.code).toBe(1);
    expect(existsSync(arquivoDoEpico())).toBe(false);
  });

  it("contexto e configurar mudam só o que foi pedido", () => {
    ok(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--repos", "/r/front", "--espaco", "s1", "--instrucoes", arquivo("i.md", "Use TDD.")]);
    const antes = texto();
    ok(["contexto", "--epico", "loja", "--arquivo", arquivo("c.md", "o doc")]);
    expect(lerEpico()).toMatchObject({ contexto: "o doc", espaco: "s1", repos: ["/r/front"], instrucoes: "Use TDD." });
    const comContexto = texto();
    expect(comContexto.replace(/\n## Contexto\n\n```contexto\no doc\n```\n/, "")).toBe(antes);
    const r = ok(["configurar", "--epico", "loja", "--espaco", "s2"]);
    expect(r).toMatchObject({ mudou: true, avisos: [], repos: ["/r/front"] });
    expect(texto()).toBe(comContexto.replace("espaco: s1", "espaco: s2"));
    ok(["configurar", "--epico", "loja", "--pasta-gestor", "/r/front"]);
    expect(lerEpico()).toMatchObject({ pastaGestor: "/r/front", espaco: "s2", contexto: "o doc" });
  });

  it("configurar --repos-se-vazio grava só num épico sem repos; junto com --repos é erro de uso", () => {
    ok(["epico-novo", "--pasta", "p", "--titulo", "Velho", "--id", "velho"]);
    // um ticket antigo com worktree: a migração não grava repositório indefinido nele
    ok(["ticket-novo", "--epico", "velho", "--titulo", "x"]);
    ok(["iniciar", "--epico", "velho", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1", "--worktree", "/w/a", "--branch", "b"]);
    const r = ok(["configurar", "--epico", "velho", "--repos-se-vazio", '["/w/loja"]']);
    expect(r).toMatchObject({ mudou: true, repos: ["/w/loja"] });
    expect(lerEpico("velho").repos).toEqual(["/w/loja"]);
    expect(texto("velho")).not.toContain("null");
    const s = sha("velho");
    expect(ok(["configurar", "--epico", "velho", "--repos-se-vazio", '["/w/outra"]'])).toMatchObject({ mudou: false, repos: ["/w/loja"] });
    expect(sha("velho")).toBe(s);
    expect(rodar(["configurar", "--epico", "velho", "--repos", "/a", "--repos-se-vazio", "/b"]).code).toBe(2);
  });

  it("configurar --repos que tira um repositório em uso avisa e mantém o ticket", () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x", "--repos", "/r/back"]);
    const r = ok(["configurar", "--epico", "loja", "--repos", "/r/front"]);
    expect(r.avisos).toEqual(["t1"]);
    expect(tk("t1").repos).toEqual(["/r/back"]);
  });

  it("ticket-novo --repos fora do épico sai com 1 e o arquivo não muda; com o épico sem repos, aceita", () => {
    doisRepos();
    const s = sha();
    const r = rodar(["ticket-novo", "--epico", "loja", "--titulo", "x", "--repos", "/r/outro"]);
    expect(r.code).toBe(1);
    expect(sha()).toBe(s);
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x", "--repos", "/r/back"]);
    expect(tk("t1").repos).toEqual(["/r/back"]);
    ok(["epico-novo", "--pasta", "p", "--titulo", "Livre", "--id", "livre"]);
    ok(["ticket-novo", "--epico", "livre", "--titulo", "x", "--repos", "/qualquer"]);
  });
});

describe("G02 tickets.mjs: iniciar e reconciliar por repositório", () => {
  it("iniciar recusa repositório fora da lista com 1, sem mudar o arquivo", () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    const s = sha();
    const r = rodar(["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1", "--repos", "/r/outro", "--worktrees", "/w/o"]);
    expect(r.code).toBe(1);
    expect(sha()).toBe(s);
  });

  it("iniciar com as listas grava as três; a forma antiga segue valendo", () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    ok(["ticket-novo", "--epico", "loja", "--titulo", "y"]);
    const r = ok(["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1", "--repos", "/r/front,/r/back", "--worktrees", "/w/f,/w/b", "--branches", "f,b"]);
    expect(r.ticket).toMatchObject({ repos: ["/r/front", "/r/back"], worktrees: ["/w/f", "/w/b"], branches: ["f", "b"], worktree: "/w/f", branch: "f" });
    ok(["iniciar", "--epico", "loja", "--ticket", "t2", "--execucao", "x2", "--terminal", "w2", "--worktree", "/w/y", "--branch", "y"]);
    expect(tk("t2")).toMatchObject({ worktrees: ["/w/y"], branches: ["y"] });
    expect(texto()).toContain('- worktrees: ["/w/y"]');
  });

  const preparar = () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    ok(["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1", "--repos", "/r/front,/r/back", "--worktrees", "/w/f,/w/b", "--branches", "f,b"]);
    ok(["mover", "--epico", "loja", "--ticket", "t1", "--estado", "a-fazer"]);
  };

  it("um --worktrees <repo>=<porcelain> por repositório: só o par que sumiu é limpo (cada ocorrência vale)", () => {
    preparar();
    const r = ok(["reconciliar", "--epico", "loja", "--terminais", VAZIO,
      "--worktrees", "/r/front=worktree /r/front\nHEAD a\n\nworktree /w/f\nHEAD b\n", "--worktrees", "/r/back=worktree /r/back\nHEAD c\n"]);
    expect(r.mudancas).toEqual([expect.objectContaining({ ticket: "t1", motivo: expect.stringContaining("/w/b") })]);
    expect(tk("t1")).toMatchObject({ worktrees: ["/w/f"], branches: ["f"], repos: ["/r/front", "/r/back"] });
  });

  it("repositório cujo git falhou (vazio ou fatal) não limpa nada dele e volta em avisos", () => {
    preparar();
    const s = sha();
    const r = ok(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "/r/front=worktree /r/front\n\nworktree /w/f\n", "--worktrees", "/r/back="]);
    expect(r.mudancas).toEqual([]);
    expect(r.avisos).toEqual([expect.stringContaining("/r/back")]);
    expect(sha()).toBe(s);
    const f = ok(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "/r/front=worktree /r/front\n\nworktree /w/f\n", "--worktrees", "/r/back=fatal: not a git repository"]);
    expect(f.mudancas).toEqual([]);
  });

  it("repositório com '=' no caminho casa pelo do épico", () => {
    ok(["epico-novo", "--pasta", "p", "--titulo", "Loja", "--id", "loja", "--repos", '["/r/a=b"]']);
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    ok(["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1", "--repos", '["/r/a=b"]', "--worktrees", "/w/x"]);
    ok(["mover", "--epico", "loja", "--ticket", "t1", "--estado", "a-fazer"]);
    ok(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "/r/a=b=worktree /r/a=b\n"]);
    expect(tk("t1").worktrees).toEqual([]);
  });

  it("a forma antiga (um --worktrees) segue; repetir a antiga ou misturar as formas é erro de uso", () => {
    preparar();
    const r = ok(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "worktree /r/front\n\nworktree /w/b\n"]);
    expect(r.mudancas).toHaveLength(1);
    expect(tk("t1").worktrees).toEqual(["", "/w/b"]);
    expect(rodar(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "worktree /a\n", "--worktrees", "worktree /b\n"]).code).toBe(2);
    expect(rodar(["reconciliar", "--epico", "loja", "--terminais", VAZIO, "--worktrees", "worktree /a\n", "--worktrees", "/r/back=worktree /r/back\n"]).code).toBe(2);
  });

  it("iniciar com --worktrees ou --branches em JSON ilegível é erro de uso, sem mudar o arquivo (HERDR-144)", () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "x"]);
    const s = sha();
    const base = ["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x1", "--terminal", "w1"];
    const w = rodar([...base, "--worktrees", "[bad"]);
    expect(w.code, w.stderr).toBe(2);
    expect(w.json.erro).toContain("--worktrees");
    const b = rodar([...base, "--branches", '["f",']);
    expect(b.code, b.stderr).toBe(2);
    expect(b.json.erro).toContain("--branches");
    expect(sha()).toBe(s);
  });

  it("--repos com mais de 16 repositórios é erro de uso, sem mudar o arquivo (HERDR-145)", () => {
    doisRepos();
    const s = sha();
    const dezessete = Array.from({ length: 17 }, (_, i) => `/r/${i}`).join(",");
    const r = rodar(["configurar", "--epico", "loja", "--repos", dezessete]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.json.erro).toContain("16");
    expect(sha()).toBe(s);
    // 16 distintos (com um repetido) ainda valem.
    ok(["configurar", "--epico", "loja", "--repos", Array.from({ length: 16 }, (_, i) => `/r/${i}`).concat("/r/0").join(",")]);
    expect(lerEpico().repos).toHaveLength(16);
  });

  it("iniciar de novo só com --repos em outra ordem leva cada par com o seu repositório (HERDR-146)", () => {
    preparar();
    ok(["iniciar", "--epico", "loja", "--ticket", "t1", "--execucao", "x2", "--terminal", "w2", "--repos", "/r/back,/r/front"]);
    expect(tk("t1")).toMatchObject({ repos: ["/r/back", "/r/front"], worktrees: ["/w/b", "/w/f"], branches: ["b", "f"] });
  });

  it("só --worktrees se repete: outra opção repetida segue valendo a última", () => {
    doisRepos();
    ok(["ticket-novo", "--epico", "loja", "--titulo", "a", "--titulo", "b"]);
    expect(tk("t1").titulo).toBe("b");
  });
});
