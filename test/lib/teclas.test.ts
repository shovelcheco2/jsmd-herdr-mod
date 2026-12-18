import { describe, expect, it } from "vitest";
import { JANELAS } from "../../mod/jsmd-herdr/lib/janela.js";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import { TODOS } from "../plugins.ts";
import { ACOES, TECLAS, mesclarTeclas, teclaDaJanela } from "../../mod/jsmd-herdr/lib/teclas.js";

describe("TECLAS", () => {
  it("tem a seção completa", () => {
    for (let n = 1; n <= 9; n++) expect((TECLAS as Record<string, string>)[`alt-${n}`]).toBe(`jsmd-herdr.topo.espaco:${n}`);
    expect(TECLAS["ctrl-alt-up"]).toBe("jsmd-herdr.topo.espaco-anterior");
    expect(TECLAS["ctrl-alt-down"]).toBe("jsmd-herdr.topo.espaco-seguinte");
    expect(TECLAS["alt-up"]).toBe("jsmd-herdr.topo.agente-anterior");
    expect(TECLAS["alt-down"]).toBe("jsmd-herdr.topo.agente-seguinte");
    expect(TECLAS["ctrl-space"]).toBe("jsmd-herdr.topo.precisa");
    expect(TECLAS["ctrl-alt-s"]).toBe("jsmd-herdr.topo.escopo-seguinte");
    expect(TECLAS["ctrl-alt-f"]).toBe("jsmd-herdr.topo.filtro");
    expect(TECLAS["ctrl-alt-a"]).toBe("jsmd-herdr.topo.todas");
    expect(TECLAS["ctrl-alt-g"]).toBe("jsmd-herdr.topo.geral");
    expect(TECLAS["ctrl-shift-n"]).toBe("jsmd-herdr.topo.novo-espaco");
    expect(TECLAS["ctrl-alt-e"]).toBe("jsmd-herdr.topo.capturar");
    expect(TECLAS["ctrl-alt-b"]).toBe("jsmd-herdr.topo.painel");
    expect(TECLAS["ctrl-,"]).toBe("jsmd-herdr.topo.config");
    expect(TECLAS["alt-left"]).toBe("jsmd-herdr.topo.voltar");
    expect(TECLAS["alt-right"]).toBe("jsmd-herdr.topo.avancar");
    expect(TECLAS["ctrl-tab"]).toBe("jsmd-herdr.topo.trocar:1");
    expect(TECLAS["ctrl-shift-tab"]).toBe("jsmd-herdr.topo.trocar:-1");
    expect(Object.keys(TECLAS)).toHaveLength(9 + 15 + 6 + 2);
    // as de Portas e Épicos vêm com o plugin (o instalador junta no keys.json, MP-b): sem ele, nenhuma tecla
    expect((TECLAS as Record<string, string>)["ctrl-alt-6"]).toBeUndefined();
    expect((TECLAS as Record<string, string>)["ctrl-alt-8"]).toBeUndefined();
  });
  it("uma tecla por janela do núcleo, fixa (a 6 e a 8 ficam para Portas e Épicos, que são plugins)", () => {
    const t = TECLAS as Record<string, string>;
    // a ordem da faixa mudou (2026-12-06), as teclas não: cada janela segue com a dela
    for (const j of JANELAS) expect(t[teclaDaJanela(j.id)!], j.id).toBe(`jsmd-herdr.topo.janela:${j.id}`);
    expect(Object.fromEntries(JANELAS.map((j) => [j.id, teclaDaJanela(j.id)]))).toEqual({
      git: "ctrl-alt-1", branches: "ctrl-alt-2", worktrees: "ctrl-alt-3", arquivos: "ctrl-alt-4", contas: "ctrl-alt-5", entrada: "ctrl-alt-7",
    });
    expect(teclaDaJanela("nao-existe")).toBeNull();
  });

  it("a tecla de uma janela de plugin vem do registro (com o plugin) e some sem ele", () => {
    expect(teclaDaJanela("portas")).toBe("ctrl-alt-6");
    expect(teclaDaJanela("epicos")).toBe("ctrl-alt-8");
    usarPlugins([]);
    expect(teclaDaJanela("portas")).toBeNull();
    expect(teclaDaJanela("epicos")).toBeNull();
    usarPlugins(TODOS);
  });
  it("ACOES lista as ações sem repetir nem argumento", () => {
    expect([...ACOES].sort()).toEqual([
      "agente-anterior", "capturar", "agente-seguinte", "config", "escopo-seguinte", "espaco", "espaco-anterior",
      "espaco-seguinte", "filtro", "geral", "janela", "novo-espaco", "painel", "precisa", "todas", "avancar", "trocar", "voltar", "nova-pasta",
    ].sort());
  });
});

describe("mesclarTeclas", () => {
  const sec = { "alt-1": "jsmd-herdr.topo.espaco:1", "alt-2": "jsmd-herdr.topo.espaco:2" };

  it("arquivo null vira um JSON só com a seção", () => {
    const r = mesclarTeclas(null, sec);
    expect(JSON.parse(r.texto)).toEqual({ "layout:jsmd-herdr-mod": sec });
    expect(r.texto).toBe(JSON.stringify({ "layout:jsmd-herdr-mod": sec }, null, 2) + "\n");
    expect(r.adicionadas).toEqual(["alt-1", "alt-2"]);
    expect(r.conflitos).toEqual([]);
  });
  it("seção ausente é criada no fim e preserva o resto e a ordem", () => {
    const orig = JSON.stringify({ z: { a: 1 }, "layout:outro": { x: "y" } }, null, 2);
    const r = mesclarTeclas(orig, sec);
    const obj = JSON.parse(r.texto);
    expect(Object.keys(obj)).toEqual(["z", "layout:outro", "layout:jsmd-herdr-mod"]);
    expect(obj.z).toEqual({ a: 1 });
    expect(r.texto).toContain('\n  "layout:jsmd-herdr-mod": {\n    "alt-1"');
  });
  it("seção existente: junta o que falta no fim, sem mexer na ordem", () => {
    const orig = JSON.stringify({ "layout:jsmd-herdr-mod": { b: "x", "alt-1": "jsmd-herdr.topo.espaco:1" }, fim: 1 }, null, 2);
    const r = mesclarTeclas(orig, sec);
    const obj = JSON.parse(r.texto);
    expect(Object.keys(obj)).toEqual(["layout:jsmd-herdr-mod", "fim"]);
    expect(Object.keys(obj["layout:jsmd-herdr-mod"])).toEqual(["b", "alt-1", "alt-2"]);
    expect(r.adicionadas).toEqual(["alt-2"]);
    expect(r.conflitos).toEqual([]);
  });
  it("tecla igual não conta; tecla com outro comando é conflito e não é trocada", () => {
    const orig = JSON.stringify({ "layout:jsmd-herdr-mod": { "alt-1": "jsmd-herdr.topo.espaco:1", "alt-2": "outro.comando" } });
    const r = mesclarTeclas(orig, sec);
    expect(r.adicionadas).toEqual([]);
    expect(r.conflitos).toEqual([{ tecla: "alt-2", atual: "outro.comando", nosso: "jsmd-herdr.topo.espaco:2" }]);
    expect(JSON.parse(r.texto)["layout:jsmd-herdr-mod"]["alt-2"]).toBe("outro.comando");
  });
  it("valor objeto é comparado por igualdade profunda", () => {
    const nosso = { k: { command: "c", args: { a: [1, 2], b: 1 } } };
    const igual = JSON.stringify({ s: { k: { args: { b: 1, a: [1, 2] }, command: "c" } } });
    expect(mesclarTeclas(igual, nosso, "s")).toMatchObject({ adicionadas: [], conflitos: [] });
    const dif = JSON.stringify({ s: { k: { command: "c", args: { a: [2, 1], b: 1 } } } });
    const r = mesclarTeclas(dif, nosso, "s");
    expect(r.conflitos).toHaveLength(1);
    expect(r.conflitos[0].tecla).toBe("k");
  });
  it("nome da seção é parâmetro", () => {
    const r = mesclarTeclas("{}", { a: "b" }, "layout:x");
    expect(JSON.parse(r.texto)).toEqual({ "layout:x": { a: "b" } });
  });
  it("JSON inválido lança", () => {
    expect(() => mesclarTeclas("{ nao", sec)).toThrow();
    expect(() => mesclarTeclas("[]", sec)).toThrow();
  });
  it("convive com a instalação antiga: a seção layout:jsmd-herdr dela fica como está, sem conflito", () => {
    const antiga = { "ctrl-space": "as-rail.vez", "alt-left": "as-office.back" };
    const r = mesclarTeclas(JSON.stringify({ global: { "alt-1": "space.select:1" }, "layout:jsmd-herdr": antiga }), TECLAS);
    const obj = JSON.parse(r.texto);
    expect(obj["layout:jsmd-herdr"]).toEqual(antiga);
    expect(obj["layout:jsmd-herdr-mod"]).toEqual(TECLAS);
    expect(r.conflitos).toEqual([]);
  });
});
