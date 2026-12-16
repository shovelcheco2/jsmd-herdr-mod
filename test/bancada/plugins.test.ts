// Plugins embutidos na janela isolada (D81, pesquisa 6.13): o mod instalado sem plugin nenhum passa no `herdr-app
// check` e a vista Contas só tem o Claude; instalar dois plugins com a janela aberta recarrega o mod sem
// erro e eles aparecem; remover volta ao Claude sozinho. AS_CAPTURAS=<pasta> guarda as capturas lá.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins, removerPlugins } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean>, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};

// O instalador confere o plugin novo no herdr-app de verdade aqui (o test/setup.ts aponta um falso para os outros testes).
const herdrApp = () => execFileSync("sh", ["-c", "command -v herdr-app"], { encoding: "utf8" }).trim();

describe.skipIf(!temBancadaDeJanela())("plugins embutidos na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-plug-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  // O resumo das contas que a vista publica no `shared` (persistido no shared.json da casa): quem ela mostra.
  const resumo = () => {
    try {
      return JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["jsmd-herdr.contas"]?.itens?.map((i: any) => i.id) ?? null;
    } catch {
      return null;
    }
  };
  const semErro = async () => expect((await j.status()).errors).toEqual([]);
  const contas = async () => {
    await j.fazer("layout.select", { stack: "janelas", child: "git" });
    await dorme(300);
    await j.fazer("layout.select", { stack: "janelas", child: "contas" });
  };
  const configDaEquipe = async (nome: string) => {
    await j.fazer("jsmd-herdr.topo.config:gestor");
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "as configurações");
    await dorme(600);
    await capturar(nome);
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "as configurações fecharem");
  };

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        instalarPlugins({ casa, nomes: ["fluxo"] }); // a seção Gestor e equipe é do fluxo; os provedores testados entram depois
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: raiz, maquina: null }] }] };
        sh["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: raiz });
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  // A equipe só se confere aqui pela captura (a bancada não lê o texto da janela); a prova dela, sem plugin, é o
  // `test/sem-plugins.test.ts` ("a vista Contas mostra só o Claude, e a configuração das contas e a equipe só o oferecem").
  it("sem plugin: passa no herdr-app check; a vista Contas só com o Claude (pelo resumo que ela publica)", async () => {
    const r = await j.conferirMod(join(j.casa, "mods", "jsmd-herdr"));
    expect(r.stdout + r.stderr).toContain("check passed");
    await contas();
    await ate(async () => JSON.stringify(resumo()) === JSON.stringify(["claude"]), 10_000, "o resumo só com o Claude");
    await dorme(400);
    await capturar("mp-contas-sem-plugin");
    await configDaEquipe("mp-equipe-sem-plugin");
    await semErro();
  });

  it("dois plugins instalados com a janela aberta: o mod recarrega limpo, passa no check e eles aparecem na vista Contas", async () => {
    instalarPlugins({ casa: j.casa, nomes: ["codex", "deepseek"], herdrApp: herdrApp() });
    await dorme(1500); // a recarga (90 a 100 ms, pesquisa 6.13) e a leitura das contas ao aparecer
    await semErro();
    const r = await j.conferirMod(join(j.casa, "mods", "jsmd-herdr"));
    expect(r.stdout + r.stderr).toContain("check passed");
    await contas();
    await ate(async () => JSON.stringify(resumo()) === JSON.stringify(["claude", "codex", "deepseek"]), 15_000, "o resumo com os dois");
    await dorme(400);
    await capturar("mp-contas-dois-plugins");
    await configDaEquipe("mp-equipe-dois-plugins");
    await semErro();
    expect(j.log()).not.toMatch(/cannot resolve module/);
  });

  it("remover os dois volta ao Claude sozinho, sem erro", async () => {
    removerPlugins({ casa: j.casa, nomes: ["codex", "deepseek"] });
    await dorme(1500);
    await semErro();
    await contas();
    await ate(async () => JSON.stringify(resumo()) === JSON.stringify(["claude"]), 15_000, "o resumo só com o Claude de novo");
    expect(j.log()).not.toMatch(/cannot resolve module/);
  });
});
