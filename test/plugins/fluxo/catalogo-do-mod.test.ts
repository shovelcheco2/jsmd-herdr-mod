// A ponte do catálogo (G04): até o G09 a equipe do `shared` é a fonte; o catálogo sai dela em memória e só o backup vai
// para arquivo, uma vez. Os calços da plataforma respondem por `fx`.
import { beforeEach, describe, expect, it } from "vitest";
import { usarPlugins } from "../../../mod/jsmd-herdr/lib/registro.js";
import { catalogoDoMod, disponibilidadeDoMod } from "../../../mod/jsmd-herdr/plugins/fluxo/gestor-do-mod.js";
import { programas } from "../../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { migrarEquipeParaCatalogo } from "../../../mod/jsmd-herdr/plugins/fluxo/catalogo.js";
import { fx, zerar } from "../../calco/herdr.js";
import { TODOS } from "../../plugins.ts";

const DADOS = "/casa/.config/herdr-app/data/jsmd-herdr-mod";
const CATALOGO = `${DADOS}/catalogo.json`;
const BACKUP = `${DADOS}/equipe-antes-do-catalogo.json`;
const EQUIPE = "jsmd-herdr.equipe";
const antiga = () => ({
  v: 1,
  pastas: { "p-loja": { provedores: ["claude", "codex"], gestor: { programa: "claude", modelo: "opus", esforco: "high", quandoUsar: "Decidir." }, trabalhadores: [{ programa: "codex", modelo: "gpt-5", esforco: "low", quandoUsar: "Revisar." }], simultaneos: 4 } },
});
const gravacoes = (): any[] => fx.chamadas.writeTextFile;

beforeEach(() => {
  zerar();
  usarPlugins(TODOS);
});

describe("catalogoDoMod", () => {
  it("(a) com a equipe no shared e sem arquivos: grava só o backup, com o shared cru, e devolve o catálogo migrado", async () => {
    fx.compartilhado[EQUIPE] = antiga();
    const cat = await catalogoDoMod();
    expect(cat).toEqual(migrarEquipeParaCatalogo(antiga()));
    const g = gravacoes();
    expect(g).toHaveLength(1);
    expect(g[0].caminho).toBe(BACKUP);
    expect(JSON.parse(g[0].texto)).toEqual(antiga());
    expect(fx.arquivos[CATALOGO]).toBeUndefined();
  });
  it("(b) a segunda chamada não grava e devolve o mesmo catálogo", async () => {
    fx.compartilhado[EQUIPE] = antiga();
    const primeiro = await catalogoDoMod();
    const antes = gravacoes().length;
    expect(await catalogoDoMod()).toEqual(primeiro);
    expect(gravacoes()).toHaveLength(antes);
  });
  it("(c) com o shared vazio não há gravação e o catálogo é vazio", async () => {
    expect(await catalogoDoMod()).toEqual({ v: 1, perfis: [], pastas: {} });
    expect(gravacoes()).toEqual([]);
  });
  it("(d) catálogo em arquivo quebrado não lança e cai na migração", async () => {
    fx.arquivos[CATALOGO] = "{lixo";
    fx.compartilhado[EQUIPE] = antiga();
    expect(await catalogoDoMod()).toEqual(migrarEquipeParaCatalogo(antiga()));
  });
  it("(e) corrida: o backup que outro escritor criou no meio não é sobrescrito e nada lança", async () => {
    fx.compartilhado[EQUIPE] = antiga();
    fx.conferirEsperado = true;
    fx.arquivos[BACKUP] = "ANTIGO";
    fx.responderLeitura = (caminho: string) => (caminho === BACKUP ? null : fx.arquivos[caminho]);
    await expect(catalogoDoMod()).resolves.toEqual(migrarEquipeParaCatalogo(antiga()));
    expect(fx.arquivos[BACKUP]).toBe("ANTIGO");
  });
  it("(f) com um catalogo.json válido, ele é lido e não há backup", async () => {
    const arquivo = { v: 1, perfis: [{ id: "claude-sonnet", programa: "claude", modelo: "sonnet", esforco: "medium", bomEm: "x" }], pastas: { p: { gestor: "claude-sonnet", trabalhadores: ["claude-sonnet"], aprovar: true } } };
    fx.arquivos[CATALOGO] = JSON.stringify(arquivo);
    fx.compartilhado[EQUIPE] = antiga();
    const cat = await catalogoDoMod();
    expect(cat.perfis.map((p: any) => p.id)).toEqual(["claude-sonnet"]);
    expect(cat.pastas.p.aprovar).toBe(true);
    expect(gravacoes()).toEqual([]);
  });
  it("(h) arquivo legível mas que não é um catálogo v1 (null, {}, {v:2}) não esconde a equipe: cai na migração", async () => {
    for (const lixo of ["null", "{}", '{"v":2,"perfis":[],"pastas":{}}', "[]", "7"]) {
      zerar();
      fx.arquivos[CATALOGO] = lixo;
      fx.compartilhado[EQUIPE] = antiga();
      expect(await catalogoDoMod(), lixo).toEqual(migrarEquipeParaCatalogo(antiga()));
    }
  });
  it("não grava o catalogo.json em nenhum caso", async () => {
    fx.compartilhado[EQUIPE] = antiga();
    await catalogoDoMod();
    await catalogoDoMod();
    expect(gravacoes().some((g: any) => g.caminho === CATALOGO)).toBe(false);
  });
});

describe("disponibilidadeDoMod", () => {
  const cat = () => migrarEquipeParaCatalogo(antiga());
  it("monta o ambiente do roteador: plugins ligados, provedores da pasta, contas e agora", () => {
    fx.compartilhado["jsmd-herdr.contas"] = { v: 1, lidoEm: 1, itens: [{ id: "codex", esgotada: true }] };
    const d: any = disponibilidadeDoMod("p-loja", cat());
    expect(d.pluginsLigados).toEqual(programas());
    expect(d.pluginsLigados).toContain("codex");
    expect(d.provedoresDaPasta).toEqual(["claude", "codex"]);
    expect(d.contas).toEqual({ v: 1, lidoEm: 1, itens: [{ id: "codex", esgotada: true }] });
    expect(typeof d.agora).toBe("number");
    expect(d).not.toHaveProperty("programasInstalados");
  });
  it("(g) com todos os plugins fora, só o claude está ligado", () => {
    usarPlugins([]);
    expect((disponibilidadeDoMod("p-loja", cat()) as any).pluginsLigados).toEqual(["claude"]);
  });
  it("pasta que o catálogo não conhece: só o claude liberado", () => {
    expect((disponibilidadeDoMod("fantasma", cat()) as any).provedoresDaPasta).toEqual(["claude"]);
  });
});
