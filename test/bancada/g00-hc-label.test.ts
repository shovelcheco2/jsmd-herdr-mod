// G00 do plano de execução (gestor por tópico, decisões 5 e 6; serve também ao ticket 01 dos pets): o `hc label` troca
// os rótulos de um terminal vivo, e o `terminals()` da janela os vê na hora? Mede com uma sonda sem timer (só desenha
// quando a janela acorda o mod, e só publica quando os rótulos mudam): (1) o `hc label` muda o que o `hc get` mostra; (2) a sonda vê o rótulo novo sem outro
// evento; (3) se não viu, vê depois de um evento qualquer (uma aba nova); (4) `chave=` tira o rótulo. AS_G00_SAIDA
// grava o registro para a pesquisa.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const fixtures = join(import.meta.dirname, "../fixtures/g00");
const SAIDA = process.env.AS_G00_SAIDA;
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const preparar = (casa: string) => {
  instalar({ casa });
  const sonda = join(casa, "mods/sonda-g00");
  mkdirSync(sonda);
  writeFileSync(join(sonda, "mod.json"), JSON.stringify({ place: "none", title: "Sonda" }));
  copyFileSync(join(fixtures, "sonda.js"), join(sonda, "main.js"));
  for (const lib of ["publicar.js", "igual.js"]) copyFileSync(join(casa, "mods/jsmd-herdr/lib", lib), join(sonda, lib));
  const layout = join(casa, "layouts/jsmd-herdr-mod.json");
  const arvore = JSON.parse(readFileSync(layout, "utf8"));
  arvore.children.push({ id: "sonda-g00", type: "block", size: { px: 1 }, content: { mod: "sonda-g00" } });
  writeFileSync(layout, JSON.stringify(arvore));
};

describe.skipIf(!temBancadaDeJanela())("G00: hc label num terminal vivo", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  let terminal = "";
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-g00-"));
  const registro: Record<string, unknown> = {};
  const sonda = () => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["g00.rotulos"] ?? { rotulos: [], desenhos: 0 };
  const rotulosNaSonda = () => sonda().rotulos.find((r: any) => r.terminal === terminal)?.labels ?? null;
  const rotulosNoGet = async () => JSON.parse((await nucleo.hc(["get", terminal, "--json"])).stdout || "{}").labels ?? null;

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({ nucleo, preparar });
  }, 60_000);

  afterAll(async () => {
    if (SAIDA) writeFileSync(SAIDA, JSON.stringify(registro, null, 2));
    await j?.fechar?.();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("o terminal nasce com um rótulo, e a sonda o vê", async () => {
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j.status()).layout).toBe("jsmd-herdr-mod");
    const r = await nucleo.hc(["run", "--bg", "--name", "g00", "--cwd", raiz, "--label", "g00.antes=1", "--", "sh", "-c", "exec sleep 600"]);
    expect(r.code).toBe(0);
    terminal = JSON.parse((await nucleo.hc(["get", "g00", "--json"])).stdout).address ?? JSON.parse((await nucleo.hc(["get", "g00", "--json"])).stdout).id;
    registro.terminal = terminal;
    await expect.poll(rotulosNaSonda, { timeout: 10_000 }).toEqual({ "g00.antes": "1" });
  }, 60_000);

  it("hc label troca os rótulos: o hc get mostra, e a sonda vê sem outro evento?", async () => {
    await dorme(1500); // nada mais acontece na janela
    const desenhosAntes = sonda().desenhos;
    const t0 = Date.now();
    const r = await nucleo.hc(["label", terminal, "jsmd-herdr.epico=e-1", "jsmd-herdr.papel=entregue", "--json"]);
    registro.label = { code: r.code, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
    expect(r.code).toBe(0);
    registro.get = await rotulosNoGet();
    expect(registro.get).toEqual({ "g00.antes": "1", "jsmd-herdr.epico": "e-1", "jsmd-herdr.papel": "entregue" });
    let viuEm: number | null = null;
    for (let i = 0; i < 40 && viuEm === null; i++) {
      if (rotulosNaSonda()?.["jsmd-herdr.epico"] === "e-1") viuEm = Date.now() - t0;
      else await dorme(100);
    }
    registro.semOutroEvento = { viuEmMs: viuEm, desenhosAntes, desenhosDepois: sonda().desenhos };
    if (viuEm === null) {
      // não acordou o mod: um evento qualquer (aba nova) faz desenhar; o terminals() já traz o rótulo?
      await j.fazer("tab.new", { focus: false });
      await expect.poll(rotulosNaSonda, { timeout: 5000 }).toMatchObject({ "jsmd-herdr.epico": "e-1" });
      registro.depoisDeOutroEvento = rotulosNaSonda();
    }
    expect(viuEm, JSON.stringify(registro)).not.toBeNull();
  }, 60_000);

  it("chave= tira o rótulo, e a sonda vê", async () => {
    expect((await nucleo.hc(["label", terminal, "g00.antes="])).code).toBe(0);
    expect(await rotulosNoGet()).toEqual({ "jsmd-herdr.epico": "e-1", "jsmd-herdr.papel": "entregue" });
    await expect.poll(rotulosNaSonda, { timeout: 4000 }).toEqual({ "jsmd-herdr.epico": "e-1", "jsmd-herdr.papel": "entregue" });
    registro.remover = rotulosNaSonda();
  }, 30_000);
});
