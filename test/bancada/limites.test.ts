// O aviso de limite (HERDR-100) na janela de verdade: a vista Agentes lê o /usage de um claude falso a 79% e depois a
// 85%; a segunda leitura cruza os 80% e o aviso chega ao `notify-send` (no Xvfb a janela nunca está ativa, então o
// toast manda ao sistema: test/bancada/app.ts). O caminho com a janela minimizada se apoia na sonda
// (test/bancada/limites-sonda.test.ts e ESTADO.md), não neste teste. Guarda também a captura da seção Agentes das
// configurações com os três limiares (AS_CAPTURAS=<pasta>).
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { caminhosDe } from "../../mod/jsmd-herdr/lib/caminhos.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const USAGE = readFileSync(new URL("../fixtures/contas/claude/usage.json", import.meta.url), "utf8");
const sessao = (pct: number) => USAGE.replace("Current session: 14% used", `Current session: ${pct}% used`);
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

it.skipIf(!temBancadaDeJanela())("a leitura que cruza 80% avisa pelo notify-send uma vez, com Claude e 5 h, e grava o já avisado", async () => {
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: (casa) => {
      instalar({ casa });
      // O claude falso: a primeira chamada responde o envelope JSON do `claude -p` com a sessão a 79%; as outras, 85%.
      writeFileSync(join(casa, "usage-79.json"), sessao(79));
      writeFileSync(join(casa, "usage-85.json"), sessao(85));
      const claude = join(casa, "bin-falso/claude");
      writeFileSync(claude, `#!/bin/sh
n=$(cat "${casa}/claude-chamadas" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "${casa}/claude-chamadas"
if [ "$n" -eq 1 ]; then cat "${casa}/usage-79.json"; else cat "${casa}/usage-85.json"; fi
`);
      chmodSync(claude, 0o755);
      // Só o Claude à mostra na vista Agentes: os outros leitores não entram na conta.
      const guardado = join(casa, "shared.json");
      const antes = JSON.parse(readFileSync(guardado, "utf8"));
      const ocultos = ["codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"].map((id) => [id, { visivel: false }]);
      writeFileSync(guardado, JSON.stringify({ ...antes, "jsmd-herdr.contas.config": { itens: Object.fromEntries(ocultos) } }));
    } });
    const casa = j.casa;
    const chamadas = () => Number(existsSync(join(casa, "claude-chamadas")) ? readFileSync(join(casa, "claude-chamadas"), "utf8").trim() : 0);
    const doClaude = () => j!.avisosDoSistema().filter((a) => a.join(" ").includes("Claude"));
    const arquivo = caminhosDe(casa).avisosDeLimite;

    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("jsmd-herdr-mod");
    await j.fazer("jsmd-herdr.topo.janela:contas");
    await expect.poll(chamadas, { timeout: 20_000 }).toBe(1);
    await expect.poll(() => existsSync(arquivo), { timeout: 10_000 }).toBe(true);
    expect(doClaude()).toEqual([]);

    await j.fazer("jsmd-herdr.contas.atualizar");
    await expect.poll(chamadas, { timeout: 20_000 }).toBe(2);
    await expect.poll(() => doClaude().length, { timeout: 15_000 }).toBe(1);
    const aviso = doClaude()[0];
    expect(aviso).toContain("--app-name=jsmd-herdr");
    expect(aviso).toContain("--urgency=normal");
    expect(aviso.find((a) => a.startsWith("Claude"))).toMatch(/^Claude: 5 h em 85%$/);
    await expect.poll(() => JSON.parse(readFileSync(arquivo, "utf8")).itens["claude/5h"]?.limiar, { timeout: 10_000 }).toBe(80);
    await dorme(2000);
    expect(doClaude()).toHaveLength(1);

    // A seção Agentes das configurações com os três limiares.
    const capturas = process.env.AS_CAPTURAS || casa;
    mkdirSync(capturas, { recursive: true });
    await j.fazer("jsmd-herdr.topo.config:contas");
    await expect.poll(async () => (await j!.status()).overlays.length, { timeout: 5000 }).toBeGreaterThan(0);
    await dorme(800);
    await j.captura(join(capturas, "limites-config.png"));
    expect((await j.status()).errors).toEqual([]);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
  }
}, 120_000);
