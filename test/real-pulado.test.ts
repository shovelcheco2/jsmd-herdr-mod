// Os testes marcados (`REAL=1`) têm de ser pulados limpos numa máquina sem os programas de verdade: nada no corpo do
// `describe.skipIf` pode rodar o `claude`, o `codex` ou procurar por eles (revisão da fatia P: o `command -v claude` no
// corpo do describe reprovava o arquivo sem o claude no PATH, mesmo pulado).
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const MARCADOS = ["test/bancada/claude-confianca-real.test.ts", "test/bancada/claude-rodape-real.test.ts", "test/bancada/codex-confianca-real.test.ts", "test/bancada/gestor-real.test.ts", "test/bancada/planejador-real.test.ts", "test/lib/contas/real.test.ts"];

it("sem REAL e sem os programas no PATH, os arquivos marcados passam (pulados)", () => {
  const env: Record<string, string> = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: process.env.HOME ?? "/tmp" };
  if (process.env.XDG_RUNTIME_DIR) env.XDG_RUNTIME_DIR = process.env.XDG_RUNTIME_DIR;
  const r = spawnSync(process.execPath, [join(raiz, "node_modules/vitest/vitest.mjs"), "run", ...MARCADOS], { cwd: raiz, env, encoding: "utf8", timeout: 60_000 });
  expect(r.status, r.stdout + r.stderr).toBe(0);
}, 70_000);
