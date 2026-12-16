// Arrasta de verdade na janela isolada (XTEST): uma aba do topo, um agente da barra e uma aba do painel. Mede o que o calço não mede: o
// `tab.move` com a posição da fila, a ordem dos agentes gravada no `shared`, e que mexer menos que o limiar continua
// sendo clique. AS_CAPTURAS guarda as capturas com o arrasto no meio (a marca de onde cai). As coordenadas saem da
// captura `u2-antes.png` (janela sem gerenciador, em 0,0); AS_U2=<json> troca sem editar o teste.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const fixtures = join(import.meta.dirname, "../fixtures/u0");
// painelX: Arquivos, Git (a mostrada, mais larga) e Worktrees na faixa do painel, na ordem padrão (sem o plugin Portas)
const P = { abaX: [420, 580, 735], abaY: 21, agenteX: 110, agenteY: [162, 189, 216], painelX: [912, 958, 996], painelY: 71, ...JSON.parse(process.env.AS_U2 ?? "{}") };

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
  "sh", "-c", `printf '\\033]2;%s\\007' "$1"; printf '\\033]7501;state=working:app=claude-code\\007'; exec sleep 600`, "falso", titulo,
];
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

it.skipIf(!temBancadaDeJanela())("arrastar uma aba, um agente e uma aba do painel reordena; mexer menos que o limiar é clique", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-u2-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const pasta = join(raiz, "loja");
    mkdirSync(pasta);
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout, { timeout: 10_000 }).toBe("jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: pasta, argv: falso("[U2-A] Um") });
    await j.fazer("tab.new", { focus: false, argv: falso("[U2-B] Dois") });
    await j.fazer("tab.new", { focus: false, argv: falso("[U2-C] Tres") });
    const abas = async () => ((await j!.ls()).spaces ?? []).find((s: any) => s.name === "loja")?.tabs ?? [];
    const titulos = () => new Map<string, string>((guardado(j!)["u0.titulos"] ?? []).map((a: any) => [a.terminal, a.agente]));
    // os três agentes chegaram ao mod, com o título que os distingue
    await expect.poll(() => [...titulos().values()].filter((x) => x?.startsWith("[U2-")).sort(), { timeout: 15_000 })
      .toEqual(["[U2-A] Um", "[U2-B] Dois", "[U2-C] Tres"]);
    const ids = (await abas()).map((a: any) => a.id);
    expect(ids).toHaveLength(3);
    await dorme(800);
    await j.captura(join(capturas, "u2-antes.png"));

    // 1. menos que o limiar (2 px) sobre a segunda aba: é clique, a aba vem para a frente e a ordem não muda
    await j.arrastarEm(P.abaX[1], P.abaY, P.abaX[1] + 2, P.abaY);
    await expect.poll(async () => (await abas()).find((a: any) => a.active)?.id, { timeout: 5000 }).toBe(ids[1]);
    expect((await abas()).map((a: any) => a.id)).toEqual(ids);

    // 2. a primeira aba sobre a terceira: cai depois dela
    const indo = j.arrastarEm(P.abaX[0], P.abaY, P.abaX[2], P.abaY, 900);
    await dorme(700);
    await j.captura(join(capturas, "u2-arrasto-aba.png"));
    await indo;
    await expect.poll(async () => (await abas()).map((a: any) => a.id), { timeout: 5000 }).toEqual([ids[1], ids[2], ids[0]]);
    // 2b. de volta para o meio (a terceira sobre a segunda cai antes dela): o índice do `tab.move` conta a partir de 1
    await j.arrastarEm(P.abaX[2], P.abaY, P.abaX[1], P.abaY, 200);
    await expect.poll(async () => (await abas()).map((a: any) => a.id), { timeout: 5000 }).toEqual([ids[1], ids[0], ids[2]]);

    // 3. o primeiro agente da barra sobre o terceiro: a ordem nova fica gravada por espaço. Sem ordem gravada, a barra
    // segue a das abas (o `agents()` do herdr vem na ordem delas): depois do passo 2b ela mostra B, A, C.
    const chave = chaveDoEspaco(((await j.ls()).spaces ?? []).find((s: any) => s.name === "loja"));
    const porTitulo = (t: string) => [...titulos()].find(([, titulo]) => titulo === t)![0];
    const [a, b, c] = ["[U2-A] Um", "[U2-B] Dois", "[U2-C] Tres"].map(porTitulo);
    const indo2 = j.arrastarEm(P.agenteX, P.agenteY[0], P.agenteX, P.agenteY[2], 900);
    await dorme(700);
    await j.captura(join(capturas, "u2-arrasto-agente.png"));
    await indo2;
    await expect.poll(() => guardado(j!)["jsmd-herdr.ordemAgentes"]?.porEspaco?.[chave], { timeout: 5000 }).toEqual([a, c, b]);

    // 4. a aba Arquivos do painel sobre a Worktrees (2026-12-06): a ordem da faixa fica gravada e a janela mostrada não muda
    const indo3 = j.arrastarEm(P.painelX[0], P.painelY, P.painelX[2], P.painelY, 900);
    await dorme(700);
    await j.captura(join(capturas, "u2-arrasto-painel.png"));
    await indo3;
    await expect.poll(() => guardado(j!)["jsmd-herdr.ordemJanelas"], { timeout: 5000 })
      .toEqual({ v: 1, ordem: ["git", "worktrees", "arquivos", "branches", "entrada", "contas"] });
    await dorme(600);
    await j.captura(join(capturas, "u2-depois.png"));
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 90_000);
