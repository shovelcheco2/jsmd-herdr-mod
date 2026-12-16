// G02 (HERDR-141): a pasta do gestor de um épico com repositórios, a migração dos épicos antigos e a recusa de iniciar.
import { describe, expect, it } from "vitest";
import { PASTAS_DE_DADOS, caminhosDe } from "../../../mod/jsmd-herdr/lib/caminhos.js";
import { motivoParaNaoIniciar, pastaDoGestor, reposDaMigracao } from "../../../mod/jsmd-herdr/plugins/fluxo/gestor.js";

const HOME = "/home/u";
const DADOS = "/casa/data/jsmd-herdr-mod/gestores/p/a";
const ONDE = { cwd: "/w/loja", repo: true };
const nova = { worktree: "nova" };
const mesma = { worktree: "mesma" };
const pasta = (epico: any) => pastaDoGestor({ epico, onde: ONDE, pastaDeDados: DADOS, home: HOME });

describe("pastaDoGestor", () => {
  it("a gravada vence; só o primeiro repositório conta como repositório do gestor (até o G05)", () => {
    expect(pasta({ repos: ["/r/a", "/r/b"], pastaGestor: "/r/a" })).toEqual({ cwd: "/r/a", repo: true });
    expect(pasta({ repos: ["/r/a", "/r/b"], pastaGestor: "/r/b" })).toEqual({ cwd: "/r/b", repo: false });
    expect(pasta({ repos: ["/r/a"], pastaGestor: "/outra" })).toEqual({ cwd: "/outra", repo: false });
  });

  it("um repositório: ele", () => {
    expect(pasta({ repos: ["/r/a"], pastaGestor: "" })).toEqual({ cwd: "/r/a", repo: true });
  });

  it("vários: a raiz comum se está ao menos dois níveis abaixo da HOME; senão (ou fora da HOME) a pasta de dados", () => {
    expect(pasta({ repos: ["/home/u/w/a/front", "/home/u/w/a/back"] })).toEqual({ cwd: "/home/u/w/a", repo: false });
    expect(pasta({ repos: ["/home/u/w/front", "/home/u/w/back"] })).toEqual({ cwd: DADOS, repo: false });
    expect(pasta({ repos: ["/home/u/a", "/home/u/b"] })).toEqual({ cwd: DADOS, repo: false });
    expect(pasta({ repos: ["/srv/x", "/opt/y"] })).toEqual({ cwd: DADOS, repo: false });
    expect(pasta({ repos: ["/srv/w/a/x", "/srv/w/a/y"] })).toEqual({ cwd: DADOS, repo: false });
    // segmento parecido não é raiz comum
    expect(pasta({ repos: ["/home/u/w/ab/x", "/home/u/w/a/y"] })).toEqual({ cwd: DADOS, repo: false });
  });

  it("sem repos: o cálculo de hoje (onde o gestor nasce pela pasta)", () => {
    expect(pasta({ repos: [] })).toEqual(ONDE);
    expect(pasta(null)).toEqual(ONDE);
  });

  it("a pasta de dados é própria por épico e o instalador a cria", () => {
    expect(caminhosDe("/casa").gestorDoEpico("p", "a")).toBe(DADOS);
    expect(PASTAS_DE_DADOS).toContain("gestores");
  });
});

describe("reposDaMigracao", () => {
  it("repositório: a pasta; sem repositório: vazio; não se sabe: null (não grava nem avisa)", () => {
    expect(reposDaMigracao({ cwd: "/w/loja", repo: true })).toEqual(["/w/loja"]);
    expect(reposDaMigracao({ cwd: "/x", repo: false })).toEqual([]);
    expect(reposDaMigracao({ cwd: "/x", repo: null })).toBeNull();
    expect(reposDaMigracao({ cwd: null, repo: false })).toEqual([]);
  });
});

describe("motivoParaNaoIniciar com repos", () => {
  it("com repos e pasta neutra: a mesma pasta não recusa; worktree nova recusa (até o G05) e sugere o primeiro repositório", () => {
    expect(motivoParaNaoIniciar({ cwd: "/d", repo: false }, mesma, ["/r/a", "/r/b"])).toBeNull();
    const m = motivoParaNaoIniciar({ cwd: "/d", repo: false }, nova, ["/r/a", "/r/b"]);
    expect(m).toContain("/r/a");
    expect(m).toMatch(/Mesma pasta/);
  });

  it("sem repos, fora de repositório e worktree nova: orienta a escolher os repositórios do tópico", () => {
    const m = motivoParaNaoIniciar({ cwd: "/x", repo: false }, nova, []);
    expect(m).toContain("não é um repositório git");
    expect(m).toContain("repositórios do tópico");
  });
});
