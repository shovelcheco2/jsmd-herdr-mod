// U4 na janela isolada: aba guardada (`tab.settle`) sai do topo e vai para "Guardadas (n)" sob o espaço, e o clique a
// traz de volta; o espaço cuja última aba fecha fica na barra como guardado ("vazio") e o clique o reabre; "Arquivar
// sessão" pelo botão direito grava em "Arquivadas (n)" e encerra o terminal (o id vem do argv, `--resume <id>`).
// Retomar não roda aqui: abriria o programa de verdade (o teste da vista confere o `tab.new`). AS_CAPTURAS guarda as
// capturas; as coordenadas saem delas (janela sem gerenciador) e AS_U4=<json> as troca sem editar o teste.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const fixtures = join(import.meta.dirname, "../fixtures/u0");
const P = {
  guardadasY: 188, guardadaY: 212, apiY: 218, arquivarAgenteY: 162, arquivarX: 183, arquivarY: 308,
  ...JSON.parse(process.env.AS_U4 ?? "{}"),
};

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
// `extra` vai no argv depois do título: o "Arquivar sessão" acha ali o `--resume <id>` (lib/arquivar.js `idDoArgv`)
const falso = (titulo: string, ...extra: string[]) => [
  "sh", "-c", `printf '\\033]2;%s\\007' "$1"; printf '\\033]7501;state=idle:app=claude-code\\007'; exec sleep 600`, "falso", titulo, ...extra,
];
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

it.skipIf(!temBancadaDeJanela())("guardar aba, espaço guardado ao fechar a última aba e arquivar sessão", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-u4-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const loja = join(raiz, "loja");
    const api = join(raiz, "api");
    mkdirSync(loja);
    mkdirSync(api);
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout, { timeout: 10_000 }).toBe("jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: loja, argv: falso("[U4-A] Um", "--resume", "sessao-u4-a") });
    await j.fazer("tab.new", { focus: false, argv: falso("[U4-B] Dois") });
    await j.fazer("space.new", { name: "api", folder: api, focus: false, argv: falso("[U4-C] Tres") });
    const espacos = async () => (await j!.ls()).spaces ?? [];
    const espaco = async (nome: string) => (await espacos()).find((s: any) => s.name === nome);
    await expect.poll(async () => (await espaco("api"))?.tabs?.length, { timeout: 10_000 }).toBe(1);
    await dorme(800);
    await j.captura(join(capturas, "u4-antes.png"));

    // 1. guardar a segunda aba da loja: some do topo, aparece em "Guardadas (1)"; o clique a traz de volta
    const segunda = (await espaco("loja")).tabs[1].id;
    await j.fazer("tab.settle", { id: segunda });
    await dorme(800);
    await j.captura(join(capturas, "u4-guardada.png"));
    await j.clicarEm(110, P.guardadasY);
    await dorme(600);
    await j.captura(join(capturas, "u4-guardadas-abertas.png"));
    await j.clicarEm(110, P.guardadaY);
    await expect.poll(async () => (await espaco("loja")).tabs.find((t: any) => t.id === segunda)?.settled ?? null, { timeout: 5000 }).toBe(false);
    expect((await j.status()).errors).toEqual([]);

    // 2. a última aba da api fecha: o herdr fecha o espaço e o mod o guarda; o clique o reabre
    const chaveApi = chaveDoEspaco(await espaco("api"));
    await j.fazer("tab.close", { id: (await espaco("api")).tabs[0].id, confirmed: true });
    await expect.poll(async () => Boolean(await espaco("api")), { timeout: 5000 }).toBe(false);
    await expect.poll(() => (guardado(j!)["jsmd-herdr.pastas"]?.guardados ?? []).map((g: any) => g.chave), { timeout: 5000 }).toEqual([chaveApi]);
    await dorme(600);
    await j.captura(join(capturas, "u4-espaco-guardado.png"));
    if (P.apiY) {
      await j.clicarEm(110, P.apiY);
      await expect.poll(async () => Boolean(await espaco("api")), { timeout: 5000 }).toBe(true);
      await expect.poll(() => guardado(j!)["jsmd-herdr.pastas"]?.guardados ?? [], { timeout: 5000 }).toEqual([]);
    }

    // 3. arquivar a sessão do primeiro agente da loja pelo botão direito
    if (P.arquivarY) {
      await j.clicarEm(110, P.arquivarAgenteY, 3);
      await dorme(800);
      await j.captura(join(capturas, "u4-menu-agente.png"));
      await j.clicarEm(P.arquivarX, P.arquivarY);
      const chaveLoja = chaveDoEspaco(await espaco("loja"));
      await expect.poll(() => guardado(j!)["jsmd-herdr.arquivadas"]?.porEspaco?.[chaveLoja], { timeout: 5000 })
        .toMatchObject([{ programa: "claude", id: "sessao-u4-a", titulo: "[U4-A] Um" }]);
      await expect.poll(async () => (await espaco("loja")).tabs.length, { timeout: 5000 }).toBe(1);
      await dorme(800);
      await j.captura(join(capturas, "u4-arquivada.png"));
    }
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 120_000);
