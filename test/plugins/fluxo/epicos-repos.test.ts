// G02 (HERDR-141): a janela Épicos e as pontes com os repositórios do épico (pasta do gestor, git -C por repositório,
// migração, aviso) e o diálogo com contexto, repositórios, pasta do gestor e espaço. Calços como em test/vistas/epicos.test.ts.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../../mod/jsmd-herdr/main.js";
import { configurarEpico, pararArvore } from "../../../mod/jsmd-herdr/plugins/fluxo/gestor-do-mod.js";
import { achar, clicar, estilo, texto } from "../../calco/gpui-kit.js";
import { comandar, fx, zerar } from "../../calco/herdr.js";
import { montar } from "../../calco/montar.ts";
import { aba, espaco } from "../../vistas/cena.ts";

const CASA = "/casa/.config/herdr-app";
const ok = (dado: unknown) => ({ code: 0, stdout: JSON.stringify({ ok: true, ...(dado as object) }) + "\n", stderr: "" });
let EPICO: any;
let tickets: string[][] = [];
let hcs: string[][] = [];
let gits: string[][] = [];
let gitFalha = new Set<string>();
let configurarResponde: any = { mudou: true, avisos: [], repos: [] };
const PORCELAIN = (repo: string) => `worktree ${repo}\nHEAD abc\nbranch refs/heads/main\n`;

function responder() {
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "hc") {
      hcs.push(args);
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ status: "idle", turn: 0 }), stderr: "" };
      if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    }
    if (cmd === "git") {
      if (args[2] === "worktree") gits.push(args);
      if (gitFalha.has(args[1])) return { code: 128, stdout: "", stderr: "fatal: not a git repository" };
      return { code: 0, stdout: PORCELAIN(args[1]), stderr: "" };
    }
    if (cmd === "node" && String(args[0]).endsWith("tickets.mjs")) {
      const a = args.slice(1);
      tickets.push(a);
      if (a[0] === "listar") return ok({ epicos: [EPICO], erros: [], proximo: null, cortado: false });
      if (a[0] === "configurar") return ok(configurarResponde);
      if (a[0] === "reconciliar") return ok({ epico: EPICO.id, mudancas: [], orfaos: [] });
      return ok({ mudou: true });
    }
    return { code: 0, stdout: "", stderr: "" };
  };
}
const REPO_DA_LOJA = {
  v: 1, repos: { "r-loja": { nome: "loja", comum: "/w/loja/.git", maquina: null, raiz: "" } }, sugestoes: {},
  pastas: { [JSON.stringify([null, "/w/loja"])]: { comum: "/w/loja/.git", topo: "/w/loja" } },
};
const SEM_REPO = { v: 1, repos: {}, sugestoes: {}, pastas: { [JSON.stringify([null, "/w/loja"])]: { nao: true } } };
const abertas: any[] = [];
async function aparecer(props: any = { view: "epicos" }) {
  const m = montar(JsmdHerdr, { props });
  abertas.push(m);
  m.render();
  await m.assentar();
  return m;
}
const runs = () => hcs.filter((a) => a[0] === "run");
const cwdDoRun = () => runs()[0][runs()[0].indexOf("--cwd") + 1];
const doTipo = (c: string) => tickets.filter((a) => a[0] === c);

afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
});
beforeEach(() => {
  zerar();
  tickets = [];
  hcs = [];
  gits = [];
  gitFalha = new Set();
  configurarResponde = { mudou: true, avisos: [], repos: [] };
  EPICO = { id: "login", titulo: "Login novo", pasta: "p-loja", repos: [], pastaGestor: "", espaco: "", tickets: [] };
  fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] })];
  fx.compartilhado["jsmd-herdr.pastas"] = {
    v: 1, atribuicoes: {},
    pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/w/loja", maquina: null }] }],
  };
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
  fx.compartilhado["jsmd-herdr.repos"] = REPO_DA_LOJA;
  fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { worktree: "mesma" } } };
  fx.terminais = [];
  responder();
});

describe("G02 pontes: git -C por repositório", () => {
  it("parar com dois repos: um git por repositório e um --worktrees <repo>=<saída> por repositório que respondeu", async () => {
    await pararArvore({ idDoEpico: "login", idDaPasta: "p-loja", cwd: "/r", repos: ["/r/front", "/r/back"] });
    expect(gits).toEqual([["-C", "/r/front", "worktree", "list", "--porcelain"], ["-C", "/r/back", "worktree", "list", "--porcelain"]]);
    const rec = doTipo("reconciliar")[0];
    const wts = rec.filter((_x, i) => rec[i - 1] === "--worktrees");
    expect(wts).toEqual([`/r/front=${PORCELAIN("/r/front")}`, `/r/back=${PORCELAIN("/r/back")}`]);
    gitFalha = new Set(["/r/back"]);
    tickets = [];
    await pararArvore({ idDoEpico: "login", idDaPasta: "p-loja", cwd: "/r", repos: ["/r/front", "/r/back"] });
    const rec2 = doTipo("reconciliar")[0];
    expect(rec2.filter((_x, i) => rec2[i - 1] === "--worktrees")).toEqual([`/r/front=${PORCELAIN("/r/front")}`]);
  });

  it("configurarEpico manda os repositórios em JSON", async () => {
    await configurarEpico({ idDoEpico: "login", idDaPasta: "p-loja", reposSeVazio: ["/w/loja"] });
    expect(doTipo("configurar")[0]).toEqual(["configurar", "--epico", "login", "--pasta", "p-loja", "--repos-se-vazio", '["/w/loja"]', "--casa", CASA]);
  });
});

describe("G02 janela: o gestor nasce pelos repositórios do épico", () => {
  it("vários repos com raiz comum útil: o gestor nasce nela", async () => {
    EPICO.repos = ["/casa/w/a/front", "/casa/w/a/back"];
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    expect(cwdDoRun()).toBe("/casa/w/a");
    expect(doTipo("configurar")).toEqual([]); // já tem repos: não migra
  });

  it("vários repos sem raiz comum útil: a pasta de dados própria do épico (criada antes)", async () => {
    EPICO.repos = ["/casa/a", "/casa/b"];
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    const dados = `${CASA}/data/jsmd-herdr-mod/gestores/p-loja/login`;
    expect(cwdDoRun()).toBe(dados);
    expect(fx.chamadas.exec.find((c: any) => c.comando === "mkdir")?.args).toEqual(["-p", "--", dados]);
  });

  it("a pasta do gestor gravada vale", async () => {
    EPICO.repos = ["/casa/a", "/casa/b"];
    EPICO.pastaGestor = "/casa/a";
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    expect(cwdDoRun()).toBe("/casa/a");
  });

  it("vários repos e worktree nova: recusa até o G05 e sugere o primeiro repositório", async () => {
    EPICO.repos = ["/casa/a", "/casa/b"];
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { worktree: "nova" } } };
    const m = await aparecer();
    expect(estilo(achar(m.render(), "ep-iniciar-login"), "tooltip")).toContain("/casa/a");
  });

  it("o reconciliar sozinho consulta o git em cada repositório do épico", async () => {
    EPICO.repos = ["/r/front", "/r/back"];
    EPICO.tickets = [{ id: "t1", titulo: "x", estado: "andando", execucao: "x1", terminal: "w1", relato: "", historico: [] }];
    const m = await aparecer();
    m.render();
    await m.assentar();
    expect(gits.map((a) => a[1])).toEqual(["/r/front", "/r/back"]);
    const rec = doTipo("reconciliar")[0];
    expect(rec.filter((_x, i) => rec[i - 1] === "--worktrees").map((w) => w.split("=")[0])).toEqual(["/r/front", "/r/back"]);
  });
});

describe("G02 janela: migração do épico antigo", () => {
  it("épico sem repos numa pasta que é repositório: 'Iniciar gestor' grava o repositório antes, sem reler", async () => {
    configurarResponde = { mudou: true, avisos: [], repos: ["/w/loja"] };
    const m = await aparecer();
    const lidas = doTipo("listar").length;
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    await m.assentar();
    expect(doTipo("configurar")).toEqual([["configurar", "--epico", "login", "--pasta", "p-loja", "--repos-se-vazio", '["/w/loja"]', "--casa", CASA]]);
    const iConf = tickets.findIndex((a) => a[0] === "configurar");
    expect(iConf).toBeGreaterThanOrEqual(0);
    expect(runs()).toHaveLength(1);
    expect(cwdDoRun()).toBe("/w/loja");
    expect(doTipo("listar").length).toBe(lidas + 1); // só a releitura depois da ação
  });

  it("parar também migra e reconcilia pelo repositório gravado", async () => {
    configurarResponde = { mudou: true, avisos: [], repos: ["/w/loja"] };
    const m = await aparecer();
    comandar("epicos.parar-ja:p-loja|login");
    await m.assentar();
    expect(doTipo("configurar")).toHaveLength(1);
    const rec = doTipo("reconciliar")[0];
    expect(rec[rec.indexOf("--worktrees") + 1].startsWith("/w/loja=worktree /w/loja")).toBe(true);
  });

  it("épico antigo numa pasta sem git: repos fica vazio, a vista avisa e não grava nada", async () => {
    fx.compartilhado["jsmd-herdr.repos"] = SEM_REPO;
    const m = await aparecer();
    const a = m.render();
    expect(texto(achar(a, "ep-sem-repos-login"))).toContain("escolha os repositórios do tópico");
    clicar(a, "ep-escolher-repos-login", m.cx);
    expect(fx.overlays.at(-1).props).toMatchObject({ modo: "editar-epico", epico: "login" });
    comandar("epicos.iniciar:p-loja|login");
    await m.assentar();
    expect(doTipo("configurar")).toEqual([]);
  });

  it("sem saber se a pasta é repositório (o cache não leu): nem grava nem avisa", async () => {
    fx.compartilhado["jsmd-herdr.repos"] = { v: 1, repos: {}, sugestoes: {}, pastas: {} };
    const m = await aparecer();
    expect(() => achar(m.render(), "ep-sem-repos-login")).toThrow();
  });
});

describe("G02 diálogo do épico", () => {
  const editar = async () => {
    EPICO.repos = ["/casa/w/a/front", "/casa/w/a/back"];
    EPICO.pastaGestor = "";
    EPICO.espaco = "s1";
    const antes = fx.responder;
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "node" && args[1] === "listar") {
        tickets.push(args.slice(1));
        return ok({ epicos: [{ ...EPICO, instrucoes: "Use TDD.", contexto: "o doc" }], erros: [], proximo: null, cortado: false });
      }
      return antes(cmd, args);
    };
    const m = montar(JsmdHerdr, { props: { view: "epicos", modo: "editar-epico", overlay: "ov1", pasta: "p-loja", epico: "login", titulo: "Login novo" } });
    abertas.push(m);
    m.render();
    await m.assentar();
    return m;
  };

  it("editar mostra os campos novos preenchidos e a sugestão da pasta do gestor, que muda com os repositórios", async () => {
    const m = await editar();
    let a = m.render();
    expect(achar(a, "ep-campo-repos").estado.value()).toBe("/casa/w/a/front\n/casa/w/a/back");
    expect(achar(a, "ep-campo-pasta-gestor").estado.value()).toBe("");
    expect(achar(a, "ep-campo-espaco").estado.value()).toBe("s1");
    expect(achar(a, "ep-campo-contexto").estado.value()).toBe("o doc");
    expect(texto(achar(a, "ep-sugestao-pasta-gestor"))).toContain("/casa/w/a");
    achar(a, "ep-campo-repos").estado.digitar("/casa/x\n/casa/y", m.cx);
    a = m.render();
    expect(texto(achar(a, "ep-sugestao-pasta-gestor"))).toContain("pasta de dados do épico");
  });

  it("salvar com um repo trocado chama configurar --repos em JSON; contexto igual não é regravado", async () => {
    configurarResponde = { mudou: true, avisos: [], repos: ["/casa/w/a/front"] };
    const m = await editar();
    achar(m.render(), "ep-campo-repos").estado.digitar("/casa/w/a/front", m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    expect(doTipo("configurar")).toEqual([["configurar", "--epico", "login", "--pasta", "p-loja", "--repos", '["/casa/w/a/front"]', "--casa", CASA]]);
    expect(doTipo("contexto")).toEqual([]);
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("os avisos do configurar (repo em uso) aparecem sem fechar", async () => {
    configurarResponde = { mudou: true, avisos: ["t1"], repos: ["/casa/w/a/front"] };
    const m = await editar();
    achar(m.render(), "ep-campo-repos").estado.digitar("/casa/w/a/front", m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "ep-dialogo-aviso"))).toContain("t1");
    expect(fx.fechados).toEqual([]);
  });

  it("caminho relativo é recusado no diálogo, sem chamar o programa", async () => {
    const m = await editar();
    const n = tickets.length;
    achar(m.render(), "ep-campo-repos").estado.digitar("relativo/x", m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "ep-dialogo-erro"))).toContain("relativo/x");
    expect(tickets.length).toBe(n);
  });

  it("mais de 16 repositórios é recusado no diálogo, sem chamar o programa nem cortar a lista (HERDR-145)", async () => {
    const m = await editar();
    const n = tickets.length;
    achar(m.render(), "ep-campo-repos").estado.digitar(Array.from({ length: 17 }, (_, i) => `/casa/r${i}`).join("\n"), m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "ep-dialogo-erro"))).toContain("16");
    expect(tickets.length).toBe(n);
    expect(fx.fechados).toEqual([]);
  });

  it("o comando epicos.editar abre o diálogo de editar do épico (a paleta e a bancada)", async () => {
    const m = await aparecer();
    comandar("epicos.editar:p-loja|login");
    await m.assentar();
    expect(fx.overlays.at(-1)).toMatchObject({ width: 520, height: 600, props: { view: "epicos", modo: "editar-epico", pasta: "p-loja", epico: "login", titulo: "Login novo" } });
  });

  it("novo épico: os campos vão no epico-novo; o repositório da pasta vem proposto", async () => {
    const m = montar(JsmdHerdr, { props: { view: "epicos", modo: "novo-epico", overlay: "ov2", pasta: "p-loja", nomeDaPasta: "Loja" } });
    abertas.push(m);
    const a = m.render();
    expect(achar(a, "ep-campo-repos").estado.value()).toBe("/w/loja");
    achar(a, "ep-campo-titulo").estado.digitar("Loja nova", m.cx);
    achar(a, "ep-campo-espaco").estado.digitar("s1", m.cx);
    achar(a, "ep-campo-contexto").estado.digitar("o doc", m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    const novo = doTipo("epico-novo")[0];
    expect(novo).toEqual(expect.arrayContaining(["--repos", '["/w/loja"]', "--espaco", "s1", "--contexto"]));
  });
});
