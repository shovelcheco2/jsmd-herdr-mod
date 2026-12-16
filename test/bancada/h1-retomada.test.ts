// H1, só com REAL=1 (gasta um turno do programa de verdade, com o modelo mais barato e esforço baixo): o programa
// informa ao core como se retoma (OSC 7577, herdr-core 0.1.23)? E um terminal mantido (`hc run --keep`) volta com o
// programa depois de o core parar e subir de novo? Sem janela: só o core isolado. O resultado vai na pesquisa (6.20);
// o teste imprime o que mediu (RETOMADA …) e só falha se a medida não chegar ao fim.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { argvDe } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const REAL = process.env.REAL === "1";
// `hc get` devolve o estado num objeto (`status.state`) e, em outras versões, como texto
const estado = (g: any) => g?.status?.state ?? g?.status;
const servidor = (n: NucleoIsolado, acao: string) =>
  new Promise<string>((ok) => execFile(n.bin, ["server", acao], { env: n.env }, (_e, out, err) => ok(`${out}${err}`.trim())));

it.skipIf(!REAL).each([["claude", "haiku"], ["codex", "gpt-5.6-luna"]])(
  "%s: o comando de retomada chega ao core e o terminal mantido volta depois de o core parar",
  async (programa, modelo) => {
    const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-h1-"));
    let nucleo: NucleoIsolado | undefined;
    try {
      const pasta = join(raiz, "projeto");
      mkdirSync(pasta);
      const codex = join(raiz, "codex");
      mkdirSync(codex);
      symlinkSync(join(homedir(), ".codex/auth.json"), join(codex, "auth.json"));
      writeFileSync(join(codex, "config.toml"), `[projects.${JSON.stringify(pasta)}]\ntrust_level = "trusted"\n`);
      nucleo = await nucleoIsolado({ extra: { CODEX_HOME: codex } });
      const hc = async (...args: string[]) => {
        const r = await nucleo!.hc(args);
        expect(r.code, r.stderr).toBe(0);
        return JSON.parse(r.stdout);
      };
      const argv = argvDe({ programa, modelo, esforco: "low" })!;
      const { address: terminal } = await hc("run", "--bg", "--json", "--keep", "--name", "h1", "--cwd", pasta, "--", ...argv);
      let confiouEm = 0; // o diálogo de confiança pode engolir as teclas se chegarem cedo: repete a cada 4 s
      let ultimo: any = null;
      await expect.poll(async () => {
        const g = await hc("get", "--json", terminal);
        ultimo = g;
        if (programa === "claude" && estado(g) === "blocked" && /trust/i.test(JSON.stringify(g.status)) && Date.now() - confiouEm > 4000) {
          const tela = (await nucleo!.hc(["read", terminal])).stdout;
          await hc("keys", "--json", terminal, ...(/❯ No, exit/.test(tela) ? ["down", "enter"] : ["enter"]));
          confiouEm = Date.now();
        }
        return ["idle", "done"].includes(estado(g));
      }, { timeout: 45_000 }).toBe(true).catch(async (e) => {
        const tela = (await nucleo!.hc(["read", terminal])).stdout.slice(-1500);
        throw new Error(`${e}\nestado: ${JSON.stringify({ status: ultimo?.status, report: ultimo?.report, state: ultimo?.state })}\ntela:\n${tela}`);
      });
      const enviado = await hc("send", "--json", terminal, "Responda só com a palavra ok.");
      await expect.poll(async () => {
        const g = await hc("get", "--json", terminal);
        return g.turn > enviado.turn && ["done", "idle"].includes(estado(g));
      }, { timeout: 100_000 }).toBe(true);
      const antes = await hc("get", "--json", terminal);
      const limpar = (s: unknown) => String(JSON.stringify(s) ?? "(nada)").replaceAll(pasta, "<pasta>").replaceAll(homedir(), "~");
      console.log("RETOMADA", programa, "records", limpar(antes.records), "keep", antes.keep, "argv", limpar(antes.argv),
        "campos", Object.keys(antes).join(","));
      // o core para e sobe de novo, com a mesma sessão
      console.log("RETOMADA", programa, "stop", await servidor(nucleo, "stop"));
      console.log("RETOMADA", programa, "start", await servidor(nucleo, "start"));
      await expect.poll(async () => (await nucleo!.hc(["ls", "--json"])).code, { timeout: 15_000 }).toBe(0);
      await new Promise((ok) => setTimeout(ok, 6000));
      const ls = await hc("ls", "--json");
      // o `ls` resume; o `get` traz o argv e o programa em primeiro plano (o endereço pode mudar: acha pelo nome)
      const vivo = (ls.terminals ?? []).find((t: any) => t.name === "h1");
      await new Promise((ok) => setTimeout(ok, 4000));
      const depois = vivo ? await hc("get", "--json", vivo.address) : null;
      if (depois) console.log("RETOMADA", programa, "tela", (await nucleo.hc(["read", vivo.address])).stdout.trim().split("\n").slice(-6).join(" | ").slice(0, 400));
      console.log("RETOMADA", programa, "depois", depois ? limpar({ state: depois.state, status: estado(depois), argv: depois.argv, foreground: depois.foreground?.argv, records: depois.records }) : "(o terminal não voltou)");
    } finally {
      await nucleo?.parar();
      rmSync(raiz, { recursive: true, force: true });
    }
  }, 240_000,
);
