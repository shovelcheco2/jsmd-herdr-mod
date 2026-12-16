// O contrato do plugin embutido e o registro (lib/plugins.js, D81): sem plugin, só o Claude; com os nossos, cada um no
// seu lugar; o que não segue o contrato fica fora sem derrubar o núcleo. E cada plugin do repositório diz no
// `plugin.json` (que o instalador lê sem importar código) o mesmo que o `plugin.js` registra.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IDS_DOS_PLUGINS_NOSSOS, gerarIndice, montarRegistro } from "../../mod/jsmd-herdr/lib/plugins.js";
import pets from "../../mod/jsmd-herdr/plugins/pets/plugin.js";
import { TODOS } from "../plugins.ts";

const PASTA = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins");

describe("montarRegistro", () => {
  it("sem plugin: só o Claude, sem equipe extra, sem confiança nem esperas", () => {
    const r = montarRegistro([]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude"]);
    expect(r.provedores[0]).toMatchObject({ nome: "Claude", programa: "icons/claude.svg", leitor: true, plugin: null });
    expect(r).toMatchObject({ plugins: [], erros: [], equipe: [], confianca: [], esperas: null });
  });

  it("com os nossos: provedores na posição de cada um, equipe, a confiança do codex e as esperas", () => {
    const r = montarRegistro([...TODOS].reverse());
    expect(r.erros).toEqual([]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude", "codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"]);
    expect(r.provedores.filter((p: any) => p.leitor).map((p: any) => p.id).sort()).toEqual(["agy", "claude", "codex", "deepseek", "grok", "kiro"]);
    expect(r.provedores.find((p: any) => p.id === "deepseek")).toMatchObject({ saldo: true, chave: { arquivo: "deepseek.key" } });
    expect(r.equipe.map((e: any) => e.programa).sort()).toEqual(["agy", "codex", "cursor", "kiro"]);
    expect(r.confianca.map((c: any) => [c.programa, c.folga])).toEqual([["codex", 1]]);
    expect(r.esperas?.plugin).toBe("esperas");
  });

  it("ícone do provedor no próprio plugin (icone): vira o caminho na casa; nome torto ou com pasta fica fora; programa do herdr-app vence", () => {
    const r = montarRegistro([
      { id: "um", provedores: [{ id: "um", icone: "um.svg" }, { id: "dois", icone: "../fora.svg" }, { id: "tres", icone: "a/b.svg" }, { id: "quatro", icone: "x.svg", programa: "icons/x.svg" }] },
    ]);
    const de = (id: string) => r.provedores.find((p: any) => p.id === id)?.programa;
    expect(de("um")).toBe("mods/jsmd-herdr/plugins/um/um.svg");
    expect([de("dois"), de("tres")]).toEqual([null, null]);
    expect(de("quatro")).toBe("icons/x.svg");
    const ds = montarRegistro(TODOS).provedores.find((p: any) => p.id === "deepseek");
    expect(ds?.programa).toBe("mods/jsmd-herdr/plugins/deepseek/deepseek.svg");
    expect(readFileSync(join(PASTA, "deepseek", "deepseek.svg"), "utf8")).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/);
    expect(readFileSync(join(PASTA, "fireworks", "fireworks.svg"), "utf8")).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/);
  });

  it("fundo: só `true` passa (ícone escuro que pede fundo claro no tema escuro); Grok, Cursor e Fireworks pedem", () => {
    const r = montarRegistro([{ id: "um", provedores: [{ id: "a", fundo: true }, { id: "b", fundo: "sim" }, { id: "c" }] }]);
    expect(r.provedores.filter((p: any) => p.fundo).map((p: any) => p.id)).toEqual(["a"]);
    const comFundo = montarRegistro(TODOS).provedores.filter((p: any) => p.fundo).map((p: any) => p.id).sort();
    expect(comFundo).toEqual(["cursor", "fireworks", "grok"]);
  });

  it("tolerante: lixo, id repetido, provedor sem id ou que toma o Claude e equipe sem argv ficam fora, com o motivo", () => {
    const r = montarRegistro([
      null, 3, { id: "X maiúsculo" },
      { id: "um", provedores: [{ id: "um", nome: "Um" }, { nome: "sem id" }, { id: "claude" }], equipe: [{ programa: "um", padrao: {} }] },
      { id: "um", provedores: [{ id: "dois" }] },
      { default: { id: "tres", provedores: [{ id: "um" }, { id: "tres", posicao: -1 }] } },
    ]);
    expect(r.plugins.map((p: any) => p.id)).toEqual(["um", "tres"]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude", "tres", "um"]);
    expect(r.equipe).toEqual([]);
    expect(r.erros.length).toBeGreaterThanOrEqual(6);
  });

  it("sem plugin: devolve config.secoes e entrada.acoes vazios", () => {
    const r = montarRegistro([]);
    expect(r.config).toEqual({ secoes: [] });
    expect(r.entrada).toEqual({ acoes: [] });
    expect(r.erros).toEqual([]);
  });

  it("config.secoes: valida campos, ordena por posicao e recusa id inválido, repetido ou do núcleo sem afetar as demais", () => {
    const render = () => null;
    const criar = () => ({ ok: true });
    const soltar = () => {};
    const r = montarRegistro([
      {
        id: "um",
        config: {
          secoes: [
            { id: "segunda", nome: "Segunda", icone: "sliders", dica: "Dica da segunda", posicao: 20, criar, soltar, render },
            { id: "padrao", nome: "Padrão", icone: "gear", dica: "Sem posição", render },
            { id: "X Ruim", nome: "Ruim", icone: "gear", dica: "Id inválido", render },
            { id: "sem-render", nome: "Sem render", icone: "gear", dica: "Falta render" },
            { id: "sem-dica", nome: "Sem dica", icone: "gear", render },
            { id: "aparencia", nome: "Fake", icone: "gear", dica: "Colide com o núcleo", render },
          ],
        },
      },
      {
        id: "dois",
        config: {
          secoes: [
            { id: "primeira", nome: "Primeira", icone: "folder", dica: "Dica da primeira", posicao: 5, render },
            { id: "segunda", nome: "Repetida", icone: "folder", dica: "Id repetido", render },
          ],
        },
      },
    ]);
    expect(r.config.secoes.map((s: any) => s.id)).toEqual(["primeira", "segunda", "padrao"]);
    expect(r.config.secoes[1]).toEqual({
      id: "segunda", nome: "Segunda", icone: "sliders", dica: "Dica da segunda", posicao: 20,
      criar, soltar, render, plugin: "um",
    });
    expect(r.config.secoes[2]).toEqual({
      id: "padrao", nome: "Padrão", icone: "gear", dica: "Sem posição", posicao: 1000,
      criar: null, soltar: null, render, plugin: "um",
    });
    expect(r.erros).toHaveLength(5);
    expect(r.erros.some((e: string) => /aparencia.*núcleo/.test(e))).toBe(true);
    expect(r.erros.some((e: string) => /segunda.*repetida/.test(e))).toBe(true);

    const custom = montarRegistro(
      [{ id: "p", config: { secoes: [{ id: "reservada", nome: "R", icone: "gear", dica: "D", render }] } }],
      { secoesDoNucleo: ["reservada"] },
    );
    expect(custom.config.secoes).toEqual([]);
    expect(custom.erros).toHaveLength(1);
    expect(custom.erros[0]).toMatch(/núcleo/);
  });

  it("entrada.acoes: guarda { plugin, f } na ordem dos plugins e registra erro para entradas inválidas", () => {
    const f1 = () => null;
    const f2 = () => null;
    const f3 = () => null;
    const r = montarRegistro([
      { id: "a", entrada: { acoes: [f1, "nao-funcao", f2] } },
      { id: "b", entrada: { acoes: [f3] } },
      { id: "c", entrada: { acoes: "nao-lista" } },
      { id: "d", entrada: 42 },
    ]);
    expect(r.entrada.acoes).toEqual([
      { plugin: "a", f: f1 },
      { plugin: "a", f: f2 },
      { plugin: "b", f: f3 },
    ]);
    expect(r.erros).toHaveLength(3);
  });
});

describe("gerarIndice", () => {
  it("um import estático por plugin, sem import() dinâmico (D46); vazio exporta a lista vazia; ids inválidos e repetidos saem", () => {
    expect(gerarIndice([])).toContain("export const PLUGINS = [];");
    const t = gerarIndice(["codex", "meu-plugin", "codex", "../fora", "X"]);
    expect(t).toContain('import p_codex from "./codex/plugin.js";');
    expect(t).toContain('import p_meu_plugin from "./meu-plugin/plugin.js";');
    expect(t).toContain("export const PLUGINS = [p_codex, p_meu_plugin];");
    expect(t).not.toContain("import(");
    expect(t).not.toContain("fora");
  });
});

describe("os plugins do repositório", () => {
  const pastas = readdirSync(PASTA, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

  const doRepositorio = [...TODOS, pets];

  it("o catálogo inclui pets, que os testes da barra ligam só quando pedem", () => {
    expect(pastas).toEqual(["agy", "codex", "cursor", "deepseek", "esperas", "fireworks", "fluxo", "grok", "kiro", "pets", "portas"]);
    expect(doRepositorio.map((p) => p.id).sort()).toEqual(pastas);
    expect(TODOS.map((p) => p.id)).not.toContain("pets");
    expect([...IDS_DOS_PLUGINS_NOSSOS].sort()).toEqual(pastas.filter((p) => !["esperas", "fluxo", "portas", "pets"].includes(p)));
  });

  it.each(pastas)("%s: o plugin.json diz o mesmo que o plugin.js", (id) => {
    const m = JSON.parse(readFileSync(join(PASTA, id, "plugin.json"), "utf8"));
    const p: any = doRepositorio.find((x) => x.id === id);
    expect(m).toMatchObject({ id, nome: p.nome, forma: "embutido" });
    expect(typeof m.descricao).toBe("string");
    expect(m.provedores).toEqual((p.provedores ?? []).map((x: any) => x.id));
    expect(m.programas).toEqual((p.equipe ?? []).map((x: any) => x.programa));
    expect(m.delegate).toBe((p.provedores ?? []).some((x: any) => x.agente));
    // plugin com tela (MP-b): o bloco do layout e a tecla do plugin.json batem com as janelas do plugin.js
    expect((m.layout?.janelas ?? []).map((b: any) => b.id)).toEqual((p.janelas ?? []).map((j: any) => j.id));
    expect(m.teclas ?? {}).toEqual(Object.fromEntries((p.janelas ?? []).filter((j: any) => j.tecla).map((j: any) => [j.tecla, `jsmd-herdr.topo.janela:${j.id}`])));
  });

  it("plugin sem vista não importa a plataforma (só o que o contrato passa, ctx); só o arquivo de vista do plugin com tela importa", () => {
    for (const id of pastas) {
      const comTela = Boolean((doRepositorio.find((x) => x.id === id) as any)?.vistas);
      for (const f of readdirSync(join(PASTA, id)).filter((x) => x.endsWith(".js"))) {
        const texto = readFileSync(join(PASTA, id, f), "utf8");
        if (comTela && f === "vista.js") continue; // a exceção do AGENTS.md: a vista do plugin importa como qualquer vista
        if (id === "pets" && ["carta.js", "colecao-vista.js"].includes(f)) continue; // os dois overlays do plugin
        // o fluxo tem mais de uma tela (Épicos, a seção da Config, a promoção da Entrada) e as pontes com a plataforma;
        // o plugin.js e os módulos puros (epico, equipe, gestor, orientacoes, rotulos-do-epico) seguem proibidos
        if (id === "fluxo" && ["pecas-epicos.js", "config-gestor.js", "entrada-acoes.js", "gestor-do-mod.js", "tickets-do-mod.js"].includes(f)) continue;
        expect(texto, `${id}/${f}`).not.toMatch(/from "(herdr|gpui-kit|gpui-base)"/);
      }
    }
  });
});
