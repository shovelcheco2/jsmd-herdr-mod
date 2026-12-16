// AS_CAPTURAS guarda a captura da barra com a área Notificações (um que espera e um que terminou) e um espaço
// recolhido com agente dentro. Mede também que as peças novas da U1 desenham na janela de verdade, sem erro do mod.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { chaveAntigaDoEspaco, chaveDoEspaco } from "../../mod/jsmd-herdr/lib/pastas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const fixtures = join(import.meta.dirname, "../fixtures/u0");

const preparar = (dobrados: string[]) => (casa: string) => {
  instalar({ casa });
  // o estado guardado já traz um espaço recolhido: a janela abre com ele dobrado
  const guardadoEm = join(casa, "shared.json");
  const antes = JSON.parse(readFileSync(guardadoEm, "utf8"));
  writeFileSync(guardadoEm, JSON.stringify({ ...antes, "jsmd-herdr.pastas": { v: 1, pastas: [], atribuicoes: {}, migrados: [], espacosDobrados: dobrados } }));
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
const falso = (titulo: string, ...estados: string[]) => [
  "sh", "-c",
  `printf '\\033]2;%s\\007' "$1"; shift; for e in "$@"; do printf '\\033]7501;state=%s:app=claude-code\\007' "$e"; sleep 2; done; exec sleep 600`,
  "falso", titulo, ...estados,
];

it.skipIf(!temBancadaDeJanela())("Notificações com espera e finalizado, e um espaço recolhido com agente que espera, desenham sem erro", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-u1-"));
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const [a, b] = [join(raiz, "loja"), join(raiz, "api")];
    mkdirSync(a);
    mkdirSync(b);
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: preparar([chaveAntigaDoEspaco({ folder: b, machine: null })]) });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: a, argv: falso("[U1-1] Carrinho", "blocked:kind=permission") });
    await j.fazer("tab.new", { focus: false, argv: falso("[U1-2] Frete", "working", "done") });
    await j.fazer("space.new", { name: "api", folder: b, focus: false, argv: falso("[U1-3] Login", "blocked:kind=permission") });
    const amostras = () => (guardado(j!)["u0.titulos"] ?? []) as { estado: string; agente: string }[];
    await expect.poll(amostras, { timeout: 15_000 }).toContainEqual(expect.objectContaining({ estado: "blocked", agente: "[U1-1] Carrinho" }));
    await expect.poll(amostras, { timeout: 15_000 }).toContainEqual(expect.objectContaining({ estado: "done", agente: "[U1-2] Frete" }));
    await expect.poll(() => (guardado(j!)["jsmd-herdr.fila"]?.itens ?? []).map((i: { tipo: string }) => i.tipo).sort(), { timeout: 10_000 })
      .toEqual(["bloqueio", "bloqueio", "pronto"]);
    const dir = process.env.AS_CAPTURAS || j.casa;
    mkdirSync(dir, { recursive: true });
    expect(await j.captura(join(dir, "u1-notificacoes.png"))).toBe(join(dir, "u1-notificacoes.png"));
    expect((await j.status()).errors).toEqual([]);
    // o espaço recolhido continua recolhido depois de a barra desenhar com agente dentro dele; a dobra, gravada pela
    // pasta (como até a v0.2.0), passou para a chave do id (B2 da issue #1)
    const api = ((await j.ls()).spaces as any[]).find((s) => s.name === "api");
    expect(guardado(j)["jsmd-herdr.pastas"].espacosDobrados).toEqual([chaveDoEspaco(api)]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 90_000);
