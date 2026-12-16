import { afterEach, beforeEach, expect, it, vi } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import pets from "../../mod/jsmd-herdr/plugins/pets/plugin.js";
import { achar, clicar, entrar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { zerarLimites } from "../../mod/jsmd-herdr/lib/limites-do-mod.js";
import { montar } from "../calco/montar.ts";
import { TODOS } from "../plugins.ts";
import { aba, espaco } from "./cena.ts";

const ELENCO = "jsmd-herdr.pets.elenco";
const arquivo = () => fx.casa + "/data/jsmd-herdr-mod/pets/colecao.json";
const abrir = (view: string, props = {}) => montar(JsmdHerdr, { props: { view, ...props } });
let casa = 0;
function agente(address: string, status = "idle") {
  return { address, status, space: "s", space_name: "Loja", tab: "t", pane: address,
    title: "Revisão da loja", program: { key: "claude", name: "Claude", icon: "icons/claude.svg", tint: true } };
}
beforeEach(() => {
  zerar();
  zerarLimites();
  usarPlugins([...TODOS, pets]);
  fx.casa = "/tmp/as-pets-calco-" + ++casa;
  fx.conferirEsperado = true;
  fx.espacos = [espaco("s", "Loja", { active: true, tabs: [aba("t", "Revisão da loja")] })];
  fx.agentes = [agente("a")];
});
afterEach(() => usarPlugins(TODOS));

it("ovo até 999 ms, nasce em 1 s mesmo se o prompt já terminou e não duplica ao redesenhar ou reabrir", async () => {
  const barra = abrir("barra");
  barra.render();
  await barra.assentar();
  expect(estilo(achar(barra.render(), "ovo-a"), "tooltip")).toContain("primeiro prompt");
  expect(fx.arquivos[arquivo()]).toBeUndefined();
  expect(barra.cx.timers.filter(t => t.tipo === "after")).toHaveLength(0);
  fx.agentes[0].status = "working";
  barra.render();
  await barra.avancar(999);
  fx.agentes[0].status = "idle";
  expect(achar(barra.render(), "ovo-a")).toBeTruthy();
  expect(fx.compartilhado[ELENCO]).toBeUndefined();
  await barra.avancar(1);
  await barra.assentar();
  expect(achar(barra.render(), "pet-a")).toBeTruthy();
  expect(fx.compartilhado[ELENCO].a).toMatchObject({ endereco: "a", espaco: "Loja" });
  expect(JSON.parse(fx.arquivos[arquivo()]).encontros).toEqual([fx.compartilhado[ELENCO].a]);
  await barra.avancar(60_000);
  const outra = abrir("barra");
  outra.render();
  await outra.assentar();
  expect(achar(outra.render(), "pet-a")).toBeTruthy();
  expect(fx.chamadas.writeTextFile.filter((x: any) => x.caminho === arquivo())).toHaveLength(1);
  // o relógio de 1 min, a vigia dos limites de 5 min (HERDR-100) e o ovo
  expect(barra.cx.timers.map(t => [t.tipo, t.ms])).toEqual([["every", 60_000], ["every", 300_000], ["after", 1000]]);
});

it("clique no pet consome o evento, carta acompanha o agente e ✦ abre as 18 espécies com o encontro selecionável", async () => {
  fx.agentes[0].status = "working";
  const barra = abrir("barra");
  barra.render();
  await barra.avancar(1000);
  await barra.assentar();
  const pet = fx.compartilhado[ELENCO].a;
  const parar = vi.fn();
  clicar(barra.render(), "pet-a", { stop_propagation: parar });
  expect(parar).toHaveBeenCalledOnce();
  expect(fx.chamadas.run).toEqual([]);
  expect(fx.overlays[0]).toMatchObject({ kind: "popup", width: 272, height: 432, props: { view: "pets-carta", endereco: "a" } });
  const carta = abrir("pets-carta", { ...fx.overlays[0].props, overlay: "c" });
  expect(texto(carta.render())).toContain(pet.nome);
  expect(texto(carta.render())).toContain("Paciência");
  clicar(barra.render(), "pets-colecao", barra.cx);
  expect(fx.overlays[1]).toMatchObject({ kind: "dialog", width: 880, height: 580, props: { view: "pets-colecao" } });
  const colecao = abrir("pets-colecao", { overlay: "d" });
  colecao.render();
  await colecao.assentar();
  const grade = colecao.render();
  expect(todos(grade).filter((x: any) => x.elId?.startsWith("especie-"))).toHaveLength(18);
  expect(texto(grade).match(/\?\?\?/g)).toHaveLength(17);
  clicar(grade, "especie-" + pet.especie, colecao.cx);
  expect(texto(colecao.render())).toContain("● com você");
  clicar(colecao.render(), "encontro-" + pet.id, colecao.cx);
  expect(texto(colecao.render())).toContain(pet.nome);
  fx.agentes = [];
  expect(texto(carta.render())).toContain("Este pet foi embora: o agente fechou.");
  expect(texto(colecao.render())).toContain("encerrado");
  clicar(carta.render(), "fechar-carta", carta.cx);
  clicar(colecao.render(), "fechar-colecao", colecao.cx);
  expect(fx.fechados).toEqual(["c", "d"]);
});

it("coleção vazia acompanha nascimentos em memória, limpa mortos só ao nascer outro e conserva os encontros", async () => {
  const colecao = abrir("pets-colecao");
  colecao.render();
  await colecao.assentar();
  expect(texto(colecao.render())).toContain("Nenhum pet encontrado ainda");
  const barra = abrir("barra");
  fx.agentes[0].status = "working";
  barra.render();
  await barra.avancar(1000);
  expect(texto(colecao.render())).toContain("1 encontrado");
  fx.agentes = [];
  fx.terminais = [{ address: "a", state: "finished" }];
  barra.render();
  expect(fx.compartilhado[ELENCO].a).toBeTruthy();
  fx.agentes = [agente("b", "working")];
  barra.render();
  await barra.avancar(1000);
  expect(Object.keys(fx.compartilhado[ELENCO])).toEqual(["b"]);
  expect(texto(colecao.render())).toContain("2 encontrados");
  expect(JSON.parse(fx.arquivos[arquivo()]).encontros).toHaveLength(2);
  expect(fx.chamadas.readTextFile.filter((x: any) => x.caminho === arquivo())).toHaveLength(3);
});

it("coleção corrompida preserva bytes, avisa no diálogo e deixa o ícone do programa na barra", async () => {
  fx.arquivos[arquivo()] = "{estragado";
  fx.agentes[0].status = "working";
  const barra = abrir("barra");
  barra.render();
  await barra.avancar(1000);
  const colecao = abrir("pets-colecao");
  colecao.render();
  await colecao.assentar();
  expect(texto(colecao.render())).toMatch(/Não consegui ler a coleção: .*O arquivo não foi sobrescrito/);
  expect(fx.arquivos[arquivo()]).toBe("{estragado");
  expect(fx.chamadas.writeTextFile.filter((x: any) => x.caminho === arquivo())).toEqual([]);
  expect(achar(barra.render(), "agente-a").filhos[0].arg).toBe("icons/claude.svg");
  expect(fx.chamadas.notify).toEqual([]);
});

it("checking() bloqueia gravação de elenco, coleção e SVGs mesmo ao montar cada vista", async () => {
  fx.checando = true;
  fx.agentes[0].status = "working";
  for (const view of ["barra", "pets-carta", "pets-colecao"]) {
    const v = abrir(view, { endereco: "a" });
    v.render();
    await v.avancar(2000);
    expect(v.cx.timers.filter(t => t.tipo === "after")).toEqual([]);
  }
  expect(fx.chamadas.writeTextFile).toEqual([]);
  expect(fx.chamadas.setShared).toEqual([]);
});

it("três linhas de 26 px mantêm nome, × no hover e selo no canto; filho em segundo plano não choca", async () => {
  fx.agentes = ["a", "b", "c"].map(id => agente(id, "working"));
  fx.terminais = [...fx.agentes.map((a: any) => ({ address: a.address, state: "live" })),
    { address: "filho", parent: "a", state: "live", status: "working", labels: {} }];
  const barra = abrir("barra");
  barra.render();
  await barra.avancar(1000);
  await barra.assentar();
  for (const id of ["a", "b", "c"]) {
    entrar(barra.render(), "agente-" + id, barra.cx);
    const linha = achar(barra.render(), "agente-" + id);
    expect(estilo(linha, "h")).toBe(26);
    expect(texto(linha)).toContain("Revisão da loja");
    expect(achar(linha, "fechar-" + id)).toBeTruthy();
    expect(estilo(achar(linha, "pet-" + id), "size")).toBe(20);
    const selo = achar(linha, "selo-" + id);
    expect(estilo(selo, "right")).toBe(0);
    expect(estilo(selo, "bottom")).toBe(0);
    expect(selo.filhos[0].arg).toBe("icons/claude.svg");
  }
  expect(Object.keys(fx.compartilhado[ELENCO]).sort()).toEqual(["a", "b", "c"]);
});

it("primeiro ovo cria a pasta de sprites ausente e passa do ícone do programa ao SVG", async () => {
  let pastaPronta = false;
  fx.gravar = (caminho: string) => {
    if (!pastaPronta) {
      delete fx.arquivos[caminho]; // o calço põe o texto na memória antes de chamar o gravador da cena
      throw Error("No such file or directory");
    }
  };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "mkdir" && args.at(-1) === fx.casa + "/data/jsmd-herdr-mod/pets/sprites") pastaPronta = true;
    return { code: 0, stdout: "", stderr: "" };
  };
  const barra = abrir("barra");
  expect(achar(barra.render(), "agente-a").filhos[0].arg).toBe("icons/claude.svg");
  await barra.assentar();
  expect(achar(barra.render(), "ovo-a").filhos[0].arg).toMatch(/sprites\/.*ovo\.svg$/);
});

it("ovo que vence com a barra escondida só começa a leitura no próximo desenho", async () => {
  fx.agentes[0].status = "working";
  const barra = abrir("barra");
  barra.render();
  await barra.assentar();
  barra.esconder();
  await barra.avancar(2000);
  expect(fx.chamadas.readTextFile.filter((x: any) => x.caminho === arquivo())).toEqual([]);
  expect(fx.compartilhado[ELENCO]).toBeUndefined();
  barra.mostrar();
  await barra.assentar();
  expect(fx.compartilhado[ELENCO].a).toBeTruthy();
});

it("informação tardia do terminal não choca de novo e remover/religar o plugin preserva o mesmo encontro", async () => {
  fx.agentes[0].status = "working";
  const barra = abrir("barra");
  barra.render();
  await barra.avancar(1000);
  await barra.assentar();
  const salvo = fx.arquivos[arquivo()];
  fx.terminais = [{ address: "a", state: "live", created_ms: 1234 }];
  expect(achar(barra.render(), "pet-a")).toBeTruthy();
  usarPlugins(TODOS);
  expect(achar(barra.render(), "agente-a").filhos[0].arg).toBe("icons/claude.svg");
  usarPlugins([...TODOS, pets]);
  expect(achar(barra.render(), "pet-a")).toBeTruthy();
  await barra.avancar(2000);
  expect(fx.arquivos[arquivo()]).toBe(salvo);
});

it("escolhe um encontro anterior da mesma espécie e o clique no restante da linha foca o agente", async () => {
  const sorte = vi.spyOn(Math, "random");
  try {
    sorte.mockReturnValue(0.01);
    const barra = abrir("barra");
    fx.agentes[0].status = "working";
    barra.render();
    await barra.avancar(1000);
    const primeiro = fx.compartilhado[ELENCO].a;
    // Ainda é a primeira das 18 espécies, mas o nome muda entre os dois encontros.
    sorte.mockReturnValue(0.8);
    sorte.mockReturnValueOnce(0.01);
    fx.agentes.push(agente("b", "working"));
    barra.render();
    await barra.avancar(1000);
    const segundo = fx.compartilhado[ELENCO].b;
    expect(segundo.especie).toBe(primeiro.especie);
    expect(segundo.nome).not.toBe(primeiro.nome);
    const colecao = abrir("pets-colecao");
    colecao.render();
    await colecao.assentar();
    clicar(colecao.render(), "especie-" + primeiro.especie, colecao.cx);
    const detalhe = () => achar(colecao.render(), "pet-em-destaque");
    clicar(colecao.render(), "encontro-" + primeiro.id, colecao.cx);
    expect(texto(detalhe())).toContain(primeiro.nome);
    clicar(colecao.render(), "encontro-" + segundo.id, colecao.cx);
    expect(texto(detalhe())).toContain(segundo.nome);
    clicar(barra.render(), "agente-b", barra.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "agent.focus", args: { terminal: "b" } });
  } finally { sorte.mockRestore(); }
});

it("a criação do terminal pode chegar entre o primeiro prompt e o fim do segundo do ovo", async () => {
  fx.agentes[0].status = "working";
  const barra = abrir("barra");
  barra.render();
  await barra.avancar(500);
  fx.terminais = [{ address: "a", state: "live", created_ms: 1234 }];
  fx.agentes[0].status = "idle";
  barra.render();
  await barra.avancar(500);
  expect(fx.compartilhado[ELENCO]?.a).toMatchObject({ endereco: "a" });
  expect(barra.cx.timers.filter(t => t.tipo === "after")).toHaveLength(1);
});
