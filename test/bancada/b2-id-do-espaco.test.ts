// B2 da issue jsmd-herdr-mod#1: a chave do espaço (`chaveDoEspaco`, lib/pastas.js) é a pasta de criação, e espaços
// criados na mesma pasta dividem a chave. Trocar pelo id do espaço só serve se o id sobreviver ao reinício. Esta
// medição cria dois espaços na mesma pasta na janela isolada e confere id, nome e pasta depois de (1) reiniciar só o
// herdr-app e (2) reiniciar o herdr-app e o core (o que um desligar da máquina faz). O resultado vai para o ESTADO.md deste repositório.
//
// Também mede (HERDR-77, passo 2 do plano) se o endereço de cada terminal sobrevive aos dois reinícios: a ordem
// manual dos agentes (lib/ordem.js) é uma lista de endereços. Os endereços vêm da sonda-u0 (`u0.vivos`), que marca
// cada cópia: depois de reiniciar, só vale a leitura com marca nova (o shared.json fica de um reinício para o outro).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { chaveAntigaDoEspaco, chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const SAIDA = process.env.AS_B2_SAIDA;
const fixtures = join(import.meta.dirname, "../fixtures/u0");

const preparar = (casa: string) => {
  instalar({ casa });
  const sonda = join(casa, "mods/sonda-u0");
  mkdirSync(sonda);
  writeFileSync(join(sonda, "mod.json"), JSON.stringify({ place: "none", title: "Sonda" }));
  copyFileSync(join(fixtures, "sonda.js"), join(sonda, "main.js"));
  for (const lib of ["publicar.js", "igual.js"]) copyFileSync(join(casa, "mods/jsmd-herdr/lib", lib), join(sonda, lib));
  const layout = join(casa, "layouts/jsmd-herdr-mod.json");
  const arvore = JSON.parse(readFileSync(layout, "utf8"));
  arvore.children.push({ id: "sonda-u0", type: "block", size: { px: 1 }, content: { mod: "sonda-u0" } });
  writeFileSync(layout, JSON.stringify(arvore));
};

const guardado = (j: Janela) => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"));
const falso = (titulo: string) => [
  "sh", "-c", `printf '\\033]2;%s\\007' "$1"; printf '\\033]7501;state=idle:app=claude-code\\007'; exec sleep 600`, "falso", titulo,
];
const TITULOS = ["[B2-1] Um", "[B2-2] Dois", "[B2-3] Tres"];
type Vivo = { terminal: string; espaco: string; agente: string };

/**
 * Os agentes B2 que a sonda vê, lidos só de uma cópia da sonda diferente de `velha` (a de antes do reinício). Espera
 * até os três aparecerem; se não aparecem em `ms`, devolve o que a cópia nova viu (os agentes não voltaram).
 */
async function vivosNovos(j: Janela, velha: string | null, ms = 20_000, titulos = TITULOS): Promise<{ instancia: string | null; agentes: Vivo[] }> {
  const limite = Date.now() + ms;
  let visto: { instancia: string | null; agentes: Vivo[] } = { instancia: null, agentes: [] };
  for (;;) {
    const v = guardado(j)["u0.vivos"];
    if (v && v.instancia !== velha) {
      visto = { instancia: v.instancia, agentes: (v.agentes as Vivo[]).filter((a) => titulos.includes(a.agente)) };
      if (visto.agentes.length === titulos.length) return visto;
    }
    if (Date.now() > limite) return visto;
    await new Promise((ok) => setTimeout(ok, 200));
  }
}
/** Os terminais de cada espaço B2 (pelo nome), na ordem das abas, como a janela os lista. */
const terminais = async (j: Janela) =>
  Object.fromEntries(((await j.ls()).spaces as any[]).filter((s) => s.name.startsWith("B2-"))
    .map((s) => [s.name, (s.tabs ?? []).flatMap((t: any) => (t.terminals ?? []).map((x: any) => x.terminal))]));
const porTitulo = (agentes: Vivo[]) => Object.fromEntries(agentes.map((a) => [a.agente, { terminal: a.terminal, espaco: a.espaco }]));
const espacos = async (j: Janela) =>
  ((await j.ls()).spaces as any[]).map((s) => ({ id: s.id, nome: s.name, pasta: s.folder ?? null, maquina: s.machine ?? null }));

describe.skipIf(!temBancadaDeJanela())("B2: o id do espaço depois do reinício", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const pasta = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-b2-"));
  const registro: Record<string, unknown> = {};

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({ nucleo, preparar });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    // `expect.poll` não vale no beforeAll: espera à mão
    for (const limite = Date.now() + 10_000; (await j.status()).layout !== "jsmd-herdr-mod"; ) {
      if (Date.now() > limite) throw new Error("o layout jsmd-herdr-mod não entrou");
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }, 60_000);

  afterAll(async () => {
    if (SAIDA) writeFileSync(SAIDA, JSON.stringify(registro, null, 2));
    await j?.fechar?.();
    await nucleo?.parar();
    rmSync(pasta, { recursive: true, force: true });
  });

  it("dois espaços na mesma pasta: mesma pasta, ids diferentes", async () => {
    await j.fazer("space.new", { name: "B2-um", folder: pasta, argv: falso(TITULOS[0]) });
    await j.fazer("tab.new", { focus: false, argv: falso(TITULOS[1]) });
    await j.fazer("space.new", { name: "B2-dois", folder: pasta, argv: falso(TITULOS[2]) });
    const antes = (await espacos(j)).filter((s) => s.nome.startsWith("B2-"));
    registro.antes = antes;
    expect(antes).toHaveLength(2);
    expect(antes[0].pasta).toBe(antes[1].pasta);
    expect(antes[0].id).not.toBe(antes[1].id);
    const vivos = await vivosNovos(j, null);
    expect(vivos.agentes).toHaveLength(3);
    registro.instancia = vivos.instancia;
    registro.enderecosAntes = porTitulo(vivos.agentes);
    registro.terminaisAntes = await terminais(j);
  }, 60_000);

  it("reiniciar só o herdr-app", async () => {
    const logAntes = j.log().length;
    await j.reiniciar();
    registro.depoisDoApp = (await espacos(j)).filter((s) => s.nome.startsWith("B2-"));
    const vivos = await vivosNovos(j, registro.instancia as string);
    registro.instancia = vivos.instancia;
    registro.enderecosDepoisDoApp = porTitulo(vivos.agentes);
    registro.terminaisDepoisDoApp = await terminais(j);
    expect(j.log().length).toBeGreaterThan(logAntes); // o app subiu de novo e escreveu no log
    expect(registro.depoisDoApp).toEqual(registro.antes);
  }, 90_000);

  it("reiniciar o herdr-app e o core", async () => {
    // Para o core com a janela aberta, sobe de novo com o mesmo ambiente (mesmo HC_SESSION e pasta de estado) e
    // reinicia a janela na mesma casa: no fim, os dois subiram de novo, como depois de desligar a máquina.
    const pidDe = async () => JSON.parse((await nucleo.hc(["server", "status"])).stdout || "{}").pid;
    const pidAntes = await pidDe();
    await nucleo.hc(["server", "stop"]);
    const subiu = await nucleo.hc(["server", "start"]);
    expect(subiu.code).toBe(0);
    await j.reiniciar();
    registro.depoisDoCore = (await espacos(j)).filter((s) => s.nome.startsWith("B2-"));
    const vivos = await vivosNovos(j, registro.instancia as string);
    registro.instancia = vivos.instancia;
    registro.enderecosDepoisDoCore = porTitulo(vivos.agentes);
    registro.terminaisDepoisDoCore = await terminais(j);
    registro.pidDoCore = { antes: pidAntes, depois: await pidDe() };
    expect(await pidDe()).not.toBe(pidAntes);
    expect(registro.depoisDoCore).toEqual(registro.antes);
  }, 120_000);

  // Medido em 2026-12-15 (ESTADO.md): o endereço de cada terminal (t1, t2, t3) fica o mesmo nos dois reinícios, no
  // mesmo espaço. Depois de reiniciar o core, o terminal volta com um shell novo: o programa que rodava nele (aqui o
  // agente falso) não volta, então `agents()` fica sem eles até alguém abrir um agente de novo ali.
  it("endereços dos terminais depois do reinício", () => {
    const antes = registro.enderecosAntes as Record<string, { terminal: string; espaco: string }>;
    expect(Object.keys(antes).sort()).toEqual([...TITULOS].sort());
    expect(registro.enderecosDepoisDoApp).toEqual(antes);
    expect(registro.terminaisDepoisDoApp).toEqual(registro.terminaisAntes);
    expect(registro.terminaisDepoisDoCore).toEqual(registro.terminaisAntes);
    expect(registro.enderecosDepoisDoCore).toEqual({});
  });
});

// HERDR-77 e HERDR-121 na janela de verdade: o shared gravado pela pasta (como até a v0.2.0) migra para o id de cada
// espaço vivo; daí os dois espaços da mesma pasta dobram e ordenam cada um por si; o espaço novo numa pasta fechada
// adota a chave antiga uma vez (opção A); e pasta, dobra e ordem de cada espaço sobrevivem ao reinício da janela e do
// core. As coordenadas saem das capturas (janela sem gerenciador, em 0,0); AS_B2=<json> as troca sem editar o teste.
describe.skipIf(!temBancadaDeJanela())("B2: a chave do espaço pelo id, com migração", () => {
  const C = { x: 110, dobrarX: 225, umY: 133, doisAbertoY: 243, agenteUmY: [162, 189], agenteDoisY: [272, 299], ...JSON.parse(process.env.AS_B2 ?? "{}") };
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-b2m-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  const [X, Y] = [join(raiz, "x"), join(raiz, "y")];
  const P = "p-aaaaaaaa", Q = "p-bbbbbbbb";
  const sessao = { programa: "claude", id: "sessao-b2", titulo: "[B2] arquivada", pasta: X, quando: 1 };
  const shared = () => guardado(j);
  const idDe = async (nome: string) => chaveDoEspaco(((await j.ls()).spaces as any[]).find((s) => s.name === nome));
  const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const AG = ["[B2-A1] Um", "[B2-A2] Dois", "[B2-B1] Tres", "[B2-B2] Quatro"];
  const enderecos = () => new Map<string, string>((shared()["u0.titulos"] ?? []).map((a: any) => [a.agente, a.terminal]));
  const esperarLayout = async () => {
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j.status()).layout, { timeout: 10_000 }).toBe("jsmd-herdr-mod");
  };

  beforeAll(async () => {
    mkdirSync(X);
    mkdirSync(Y);
    mkdirSync(capturas, { recursive: true });
    nucleo = await nucleoIsolado();
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        preparar(casa);
        const em = join(casa, "shared.json");
        const antes = JSON.parse(readFileSync(em, "utf8"));
        const pasta = (id: string, nome: string) => ({ id, nome, cor: "ansi4", dobrada: false, regras: [] });
        writeFileSync(em, JSON.stringify({
          ...antes,
          "jsmd-herdr.pastas": {
            v: 1, pastas: [pasta(P, "P"), pasta(Q, "Q")], migrados: [],
            atribuicoes: { [chaveAntigaDoEspaco({ folder: X })]: P, [chaveAntigaDoEspaco({ folder: Y })]: Q },
            espacosDobrados: [chaveAntigaDoEspaco({ folder: X })],
          },
          "jsmd-herdr.arquivadas": { v: 1, porEspaco: { [chaveAntigaDoEspaco({ folder: X })]: [sessao] }, abertas: {} },
        }));
      },
    });
  }, 60_000);

  afterAll(async () => {
    await j?.fechar?.();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("dois espaços na pasta gravada pela chave antiga: cada um ganha a sua, e a antiga sai", async () => {
    // os dois já existem quando o mod novo desenha pela primeira vez (como ao atualizar da v0.2.0)
    await j.fazer("space.new", { name: "um", folder: X, argv: falso(AG[0]) });
    await j.fazer("tab.new", { focus: false, argv: falso(AG[1]) });
    await j.fazer("space.new", { name: "dois", folder: X, argv: falso(AG[2]) });
    await j.fazer("tab.new", { focus: false, argv: falso(AG[3]) });
    await esperarLayout();
    const [um, dois] = [await idDe("um"), await idDe("dois")];
    await expect.poll(() => shared()["jsmd-herdr.pastas"]?.atribuicoes, { timeout: 10_000 })
      .toEqual({ [um]: P, [dois]: P, [chaveAntigaDoEspaco({ folder: Y })]: Q });
    expect([...shared()["jsmd-herdr.pastas"].espacosDobrados].sort()).toEqual([um, dois].sort());
    expect(Object.keys(shared()["jsmd-herdr.arquivadas"].porEspaco).sort()).toEqual([um, dois].sort());
    await expect.poll(() => AG.filter((t) => enderecos().has(t)), { timeout: 15_000 }).toEqual(AG);
    await dorme(800);
    await j.captura(join(capturas, "b2-migrado.png"));
    expect((await j.status()).errors).toEqual([]);
  }, 60_000);

  // HERDR-121 e a ordem: depois da migração os dois estão recolhidos (a dobra antiga foi para os dois)
  it("recolher e ordenar um espaço não mexe no outro da mesma pasta", async () => {
    const [um, dois] = [await idDe("um"), await idDe("dois")];
    const e = enderecos();
    const [a1, a2, b1, b2] = AG.map((t) => e.get(t)!);
    await j.clicarEm(C.dobrarX, C.umY); // abre o "um"; o "dois" fica recolhido
    await expect.poll(() => shared()["jsmd-herdr.pastas"].espacosDobrados, { timeout: 5000 }).toEqual([dois]);
    await dorme(600);
    await j.captura(join(capturas, "b2-um-aberto.png"));
    await j.arrastarEm(C.x, C.agenteUmY[0], C.x, C.agenteUmY[1], 300); // A1 sobre A2
    await expect.poll(() => shared()["jsmd-herdr.ordemAgentes"]?.porEspaco, { timeout: 5000 }).toEqual({ [um]: [a2, a1] });
    await j.clicarEm(C.dobrarX, C.doisAbertoY); // abre o "dois"
    await expect.poll(() => shared()["jsmd-herdr.pastas"].espacosDobrados, { timeout: 5000 }).toEqual([]);
    await dorme(600);
    await j.arrastarEm(C.x, C.agenteDoisY[1], C.x, C.agenteDoisY[0], 300); // B2 sobre B1
    await expect.poll(() => shared()["jsmd-herdr.ordemAgentes"]?.porEspaco, { timeout: 5000 }).toEqual({ [um]: [a2, a1], [dois]: [b2, b1] });
    await j.clicarEm(C.dobrarX, C.umY); // recolhe o "um": o "dois" segue aberto
    await expect.poll(() => shared()["jsmd-herdr.pastas"].espacosDobrados, { timeout: 5000 }).toEqual([um]);
    await dorme(800);
    await j.captura(join(capturas, "b2-chave-pelo-id.png"));
    expect((await j.status()).errors).toEqual([]);
  }, 60_000);

  // Cada espaço com a sua pasta, a sua dobra e a sua ordem, lidos do shared.
  const deCada = async () => {
    const [um, dois] = [await idDe("um"), await idDe("dois")];
    const p = shared()["jsmd-herdr.pastas"];
    const o = shared()["jsmd-herdr.ordemAgentes"]?.porEspaco ?? {};
    return Object.fromEntries([["um", um], ["dois", dois]].map(([nome, k]) =>
      [nome, { pasta: p.atribuicoes[k], dobrado: p.espacosDobrados.includes(k), ordem: o[k] ?? null }]));
  };
  let esperado: Record<string, unknown>;
  let instancia: string | null = null;

  it("pasta, dobra e ordem de cada espaço sobrevivem ao reinício da janela e do core", async () => {
    esperado = await deCada();
    const e = enderecos();
    const [a1, a2, b1, b2] = AG.map((t) => e.get(t)!);
    expect(esperado).toEqual({ um: { pasta: P, dobrado: true, ordem: [a2, a1] }, dois: { pasta: P, dobrado: false, ordem: [b2, b1] } });
    instancia = shared()["u0.vivos"]?.instancia ?? null;

    // só a janela: os agentes voltam (cópia nova da sonda), e nada do que era de cada espaço muda
    await j.reiniciar();
    await esperarLayout();
    const vivos = await vivosNovos(j, instancia, 20_000, AG);
    instancia = vivos.instancia;
    expect(vivos.agentes.map((a) => a.agente).sort()).toEqual([...AG].sort());
    await dorme(1500); // alguns desenhos do topo (a migração e a poda rodam a cada desenho)
    expect(await deCada()).toEqual(esperado);
    await j.captura(join(capturas, "b2-depois-da-janela.png"));

    // a janela e o core: os terminais voltam sem o programa (ESTADO.md, medição de 2026-12-15); o gravado fica
    await nucleo.hc(["server", "stop"]);
    expect((await nucleo.hc(["server", "start"])).code).toBe(0);
    await j.reiniciar();
    await esperarLayout();
    const depois = await vivosNovos(j, instancia, 5000, AG);
    expect(depois.instancia).not.toBe(instancia);
    expect(depois.agentes).toEqual([]);
    await dorme(1500);
    expect(await deCada()).toEqual(esperado);
    await j.captura(join(capturas, "b2-depois-do-core.png"));
    expect((await j.status()).errors).toEqual([]);
  }, 120_000);

  it("espaço novo numa pasta fechada adota a chave antiga uma vez (opção A); o próximo na mesma pasta não herda", async () => {
    await j.fazer("space.new", { name: "tres", folder: Y });
    const tres = await idDe("tres");
    await expect.poll(() => shared()["jsmd-herdr.pastas"]?.atribuicoes?.[tres], { timeout: 10_000 }).toBe(Q);
    expect(shared()["jsmd-herdr.pastas"].atribuicoes[chaveAntigaDoEspaco({ folder: Y })]).toBeUndefined();
    await j.fazer("space.new", { name: "quatro", folder: Y });
    await expect.poll(async () => ((await j.ls()).spaces as any[]).some((s) => s.name === "quatro")).toBe(true);
    const quatro = await idDe("quatro");
    await dorme(1500); // alguns desenhos com o espaço novo
    expect(shared()["jsmd-herdr.pastas"].atribuicoes[quatro]).toBeUndefined();
    expect(await deCada()).toEqual(esperado);
    expect((await j.status()).errors).toEqual([]);
  }, 60_000);
});
