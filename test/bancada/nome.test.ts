// AS_CAPTURAS guarda a captura das quatro abas. REAL=1 mede um turno por CLI e grava os títulos brutos
// em test/fixtures/u0. Só a sonda da casa descartável observa agents()/panes(); o mod instalado segue o da fatia.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { argvDe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const REAL = process.env.REAL === "1";
const fixtures = join(import.meta.dirname, "../fixtures/u0");
type Amostra = { terminal: string; estado: string; agente: string; painel: string | null };

function preparar(casa: string) {
  instalar({ casa });
  const sonda = join(casa, "mods/sonda-u0");
  mkdirSync(sonda);
  writeFileSync(join(sonda, "mod.json"), JSON.stringify({ place: "none", title: "Sonda da U0" }));
  copyFileSync(join(fixtures, "sonda.js"), join(sonda, "main.js"));
  for (const lib of ["publicar.js", "igual.js"]) copyFileSync(join(casa, "mods/jsmd-herdr/lib", lib), join(sonda, lib));
  const layout = join(casa, "layouts/jsmd-herdr-mod.json");
  const arvore = JSON.parse(readFileSync(layout, "utf8"));
  arvore.children.push({ id: "sonda-u0", type: "block", size: { px: 1 }, content: { mod: "sonda-u0" } });
  writeFileSync(layout, JSON.stringify(arvore));
}

function amostras(j: Janela): Amostra[] {
  return JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["u0.titulos"] ?? [];
}

async function medir(real: boolean, teste: (j: Janela, nucleo: NucleoIsolado, pasta: string) => Promise<void>) {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-u0-"));
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const pasta = join(raiz, "projeto");
    mkdirSync(pasta);
    const extra: Record<string, string> = {};
    if (real) {
      const codex = join(raiz, "codex");
      mkdirSync(codex);
      symlinkSync(join(homedir(), ".codex/auth.json"), join(codex, "auth.json"));
      writeFileSync(join(codex, "config.toml"), `[projects.${JSON.stringify(pasta)}]\ntrust_level = "trusted"\n`);
      extra.CODEX_HOME = codex;
    }
    nucleo = await nucleoIsolado({ extra });
    j = await abrirJanela({ nucleo, preparar });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("jsmd-herdr-mod");
    await teste(j, nucleo, pasta);
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}

it.skipIf(!temBancadaDeJanela())("quatro abas: o título OSC do agente falso chega a agents() e panes()", async () => {
  await medir(false, async (j, _nucleo, pasta) => {
    const casos = [
      ["idle", "[U0-1] Documentação"], ["blocked", "[ ! ] [U0-2] Revisão"],
      ["working", "✦ [U0-3] API"], ["idle", "[U0-4] Testes"],
    ];
    for (const [i, [estado, titulo]] of casos.entries()) {
      const sinal = estado === "blocked" ? "blocked:kind=permission" : estado;
      const argv = ["sh", "-c", "printf '\\033]2;%s\\007\\033]7501;state=%s:app=claude-code\\007' \"$1\" \"$2\"; exec sleep 600", "falso", titulo, sinal];
      if (i === 0) await j.fazer("space.new", { name: "U0", folder: pasta, argv });
      else await j.fazer("tab.new", { focus: false, argv });
    }
    for (const [estado, titulo] of casos) {
      await expect.poll(() => amostras(j), { timeout: 10_000 }).toContainEqual(
        expect.objectContaining({ estado, agente: titulo, painel: titulo }),
      );
    }
    const dir = process.env.AS_CAPTURAS || j.casa;
    mkdirSync(dir, { recursive: true });
    expect(await j.captura(join(dir, "u0-quatro-abas.png"))).toBe(join(dir, "u0-quatro-abas.png"));
  });
}, 90_000);

it.skipIf(!REAL).each([["claude", "haiku"], ["codex", "gpt-5.6-luna"]])(
  "mede os títulos de %s com esforço baixo e grava a amostra",
  async (programa, modelo) => {
    await medir(true, async (j, nucleo, pasta) => {
      const argv = argvDe({ programa, modelo, esforco: "low" })!;
      const hc = async (comando: string, ...args: string[]) => {
        const r = await nucleo.hc([comando, "--json", ...args]);
        expect(r.code, r.stderr).toBe(0);
        return JSON.parse(r.stdout);
      };
      // O PATH e o HOME da janela têm os CLIs falsos da bancada. O core tem o login e o CODEX_HOME do teste.
      await j.fazer("space.new", { name: "U0", folder: pasta });
      const { address: terminal } = await hc("run", "--bg", "--cwd", pasta, "--", ...argv);
      // A janela aprende o terminal do core um instante depois do `hc run`: até lá o `terminal.keep` não o acha.
      let recusa = "";
      await expect.poll(async () => {
        try { await j.fazer("terminal.keep", { terminal, place: "tab" }); return ""; }
        catch (e) { recusa = `${e}\n${JSON.stringify(await hc("get", terminal))}`; return recusa; }
      }, { timeout: 15_000, interval: 500 }).toBe("");
      let confiou = false;
      await expect.poll(async () => {
        const g = await hc("get", terminal);
        const estado = g.status?.state ?? g.status;
        if (!confiou && programa === "claude" && estado === "blocked" && /trust/i.test(JSON.stringify(g.status))) {
          await hc("keys", terminal, "down", "enter");
          confiou = true;
        }
        return estado === "idle" || estado === "done";
      }, { timeout: 45_000 }).toBe(true);
      const doTerminal = () => amostras(j).filter((a) => a.terminal === terminal);
      await expect.poll(() => doTerminal().length).toBeGreaterThan(0);
      const inicio = doTerminal().length;
      const enviado = await hc("send", terminal, "[U0-42] Responda só com a palavra ok.");
      await expect.poll(async () => {
        const g = await hc("get", terminal);
        return g.turn > enviado.turn && ["done", "idle"].includes(g.status?.state ?? g.status);
      }, { timeout: 100_000 }).toBe(true);
      await expect.poll(() => {
        const estados = doTerminal().slice(inicio).map((a) => a.estado);
        return estados.includes("working") && ["idle", "done"].includes(estados.at(-1) ?? "");
      }).toBe(true);
      const limpar = (s: string | null) => s?.replaceAll(pasta, "<pasta>").replaceAll(homedir(), "~") ?? null;
      const titulos = doTerminal().map((a) => ({ estado: a.estado, agente: limpar(a.agente), painel: limpar(a.painel) }));
      writeFileSync(join(fixtures, `${programa}.json`), JSON.stringify({ programa, modelo, titulos }, null, 2) + "\n");
    });
  }, 210_000,
);
