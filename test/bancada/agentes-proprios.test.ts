// Agentes próprios na janela isolada (HERDR-124): dois "claude" falsos (o OSC 7501 com app=claude-code faz deles o
// programa claude do herdr), um com CLAUDE_CONFIG_DIR de outra conta no ambiente. Confere que o mod leu o
// /proc/<pid>/environ do processo em primeiro plano (o visto no shared.json), que só um casou, e guarda as capturas da
// barra com o selo e da seção "Agentes próprios". AS_CAPTURAS guarda as capturas.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { CHAVE, CHAVE_DOS_VISTOS } from "../../mod/jsmd-herdr/lib/agentes-proprios.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const SELO = "data/jsmd-herdr-mod/selos/teste-1.svg";
const preparar = (casa: string) => {
  instalar({ casa });
  mkdirSync(join(casa, "data/jsmd-herdr-mod/selos"), { recursive: true });
  copyFileSync(join(import.meta.dirname, "../fixtures/selos/selo-teste.svg"), join(casa, SELO));
  writeFileSync(join(casa, "shared.json"), JSON.stringify({
    [CHAVE]: { itens: [{ id: "teste", nome: "Claude da Empresa", base: "claude", variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa", selo: SELO }] },
  }));
};
const falso = (titulo: string, ambiente = "") => [
  // a variável antes do OSC: o pid segue o mesmo no `exec`, e o mod lê o ambiente quando o agente aparece (o claude de
  // verdade já nasce com ele)
  "sh", "-c", `${ambiente}printf '\\033]2;%s\\007' "$1"; printf '\\033]7501;state=idle:app=claude-code\\007'; exec sleep 600`, "falso", titulo,
];
const guardado = (j: Janela) => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"));
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

it.skipIf(!temBancadaDeJanela())("o claude com a variável da regra ganha o selo; o outro fica como está", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-ap-"));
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
    // `~` na regra é o HOME do processo: o da janela da bancada (a casa de teste)
    await j.fazer("space.new", { name: "loja", folder: pasta, argv: falso("Empresa", 'export CLAUDE_CONFIG_DIR="$HOME/.claude-empresa"; ') });
    await j.fazer("tab.new", { focus: false, argv: falso("Pessoal") });
    await expect.poll(() => Object.keys(guardado(j!)[CHAVE_DOS_VISTOS] ?? {}).length, { timeout: 15_000 }).toBe(2);
    const vistos = Object.values(guardado(j)[CHAVE_DOS_VISTOS]) as any[];
    expect(vistos.filter((v) => v.vars.CLAUDE_CONFIG_DIR?.endsWith("/.claude-empresa"))).toHaveLength(1);
    expect(vistos.filter((v) => v.vars.CLAUDE_CONFIG_DIR === null)).toHaveLength(1);
    expect(vistos.every((v) => Object.keys(v.vars).sort().join() === "CLAUDE_CONFIG_DIR,HOME")).toBe(true); // só o que as regras pedem
    await dorme(800);
    await j.captura(join(capturas, "selo-barra.png"));
    await j.fazer("jsmd-herdr.topo.config:proprios").catch(() => j!.teclar("ctrl-comma"));
    await expect.poll(async () => (await j!.status()).overlays.length, { timeout: 5000 }).toBeGreaterThan(0);
    await dorme(800);
    await j.captura(join(capturas, "selo-config.png"));
    expect((await j.status()).errors).toEqual([]);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_CAPTURAS) rmSync(raiz, { recursive: true, force: true });
  }
}, 90_000);
