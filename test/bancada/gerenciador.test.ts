// MP-b na janela isolada: sem o plugin Portas não há aba, tecla nem bloco; o gerenciador (seção Plugins) lista pelo
// instalador da cópia local e instala Portas pelo clique, com o plano antes; o resultado sobrevive à recarga; a aba
// aparece e some sem erro; o check de verdade recusa um plugin quebrado. AS_CAPTURAS=<pasta> guarda as capturas lá.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FONTE, instalar, instalarPlugins, removerPlugins } from "../../instalar.ts";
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
const herdrApp = () => execFileSync("sh", ["-c", "command -v herdr-app"], { encoding: "utf8" }).trim();

describe.skipIf(!temBancadaDeJanela())("gerenciador de plugins na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-ger-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  const semErro = async () => expect((await j.status()).errors).toEqual([]);
  const layoutDaCasa = () => JSON.parse(readFileSync(join(j.casa, "layouts/jsmd-herdr-mod.json"), "utf8"));
  const janelasDoLayout = () => layoutDaCasa().children.find((c: any) => c.id === "work").children.find((c: any) => c.id === "work-body").children
    .find((c: any) => c.id === "painel").children.find((c: any) => c.id === "janelas").children.map((c: any) => c.id);
  const registroP = () => JSON.parse(readFileSync(join(j.casa, "data/jsmd-herdr-mod/plugins.json"), "utf8"));
  const temOverlay = async () => (await j.status()).overlays.length > 0;

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        writeFileSync(join(casa, "keys.json"), JSON.stringify({ "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 2) + "\n");
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: raiz, maquina: null }] }] };
        sh["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: raiz });
    await dorme(800);
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("sem Portas: nem aba, nem bloco, nem tecla; o painel sem rastro e sem erro; a dica das Contas leva ao gerenciador", async () => {
    expect(janelasDoLayout()).not.toContain("portas");
    expect(JSON.parse(readFileSync(join(j.casa, "keys.json"), "utf8"))["layout:jsmd-herdr-mod"]["ctrl-alt-6"]).toBeUndefined();
    await expect(j.fazer("layout.select", { stack: "janelas", child: "portas" })).rejects.toThrow();
    await j.fazer("layout.select", { stack: "janelas", child: "contas" });
    await dorme(1200);
    await capturar("mpb-painel-sem-portas-contas-dica");
    await semErro();
    // e a da equipe: só o Claude instalado, a linha que leva à seção Plugins. A seção é do plugin fluxo (G01b): entra só
    // aqui e sai em seguida, para a lista de instalados (os cliques por posição abaixo) seguir a de antes
    instalarPlugins({ casa: j.casa, nomes: ["fluxo"], herdrApp: herdrApp() });
    await dorme(1500);
    await semErro();
    await j.fazer("jsmd-herdr.topo.config:gestor");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(800);
    await capturar("mpb-equipe-dica");
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    removerPlugins({ casa: j.casa, nomes: ["fluxo"] });
    await dorme(1500);
    await semErro();
    expect(janelasDoLayout()).not.toContain("epicos");
  });

  it("o gerenciador lista pelo instalador da cópia local (a seção Plugins aberta pelo topo)", async () => {
    await j.fazer("jsmd-herdr.topo.config:plugins");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(2500); // a listagem roda o instalador em Node
    await capturar("mpb-gerenciador-lista");
    await semErro();
  });

  it("Instalar… em Portas mostra o plano (arquivos, layout, tecla, origem) antes de gravar; nada muda na casa", async () => {
    await j.clicarEm(529, 306); // o campo de busca
    for (const letra of "portas") await j.teclar(letra);
    await dorme(500);
    await capturar("mpb-gerenciador-busca");
    await j.clicarEm(1012, 403); // Instalar… no cartão de Portas, o primeiro da lista filtrada
    await dorme(2500);
    await capturar("mpb-gerenciador-plano");
    expect(registroP().plugins.portas).toBeUndefined();
    expect(janelasDoLayout()).not.toContain("portas");
  });

  it("Confirmar instala: o check de verdade passa, o mod recarrega, a faixa diz 'instalado' (lida do shared) e a aba aparece", async () => {
    await j.clicarEm(992, 641); // Confirmar e instalar
    await ate(async () => Boolean(registroP().plugins.portas) && janelasDoLayout().includes("portas"), 30_000, "Portas instalado");
    await dorme(2500); // a recarga e a releitura da lista pela cópia nova
    await semErro();
    expect(JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["jsmd-herdr.plugins.ultimo"]).toMatchObject({ acao: "instalar", ids: ["portas"], estado: "aplicando" });
    expect(JSON.parse(readFileSync(join(j.casa, "keys.json"), "utf8"))["layout:jsmd-herdr-mod"]["ctrl-alt-6"]).toBe("jsmd-herdr.topo.janela:portas");
    expect(readFileSync(join(j.casa, "mods/jsmd-herdr/plugins/indice.js"), "utf8")).toContain("./portas/plugin.js");
    expect(j.log()).not.toMatch(/cannot resolve module/);
    await capturar("mpb-gerenciador-resultado");
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    await j.fazer("layout.select", { stack: "janelas", child: "portas" });
    await dorme(1500);
    await capturar("mpb-painel-com-portas");
    await semErro();
  });

  it("Remover… pelo gerenciador: o plano dos apagados, e a aba, a tecla e o bloco somem sem erro", async () => {
    await j.fazer("jsmd-herdr.topo.config:plugins");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(2500);
    await j.clicarEm(1007, 452); // Remover… no cartão de Portas (Instalados)
    await dorme(2500);
    await capturar("mpb-gerenciador-plano-remover");
    await j.clicarEm(992, 641); // Confirmar remoção
    await ate(async () => !registroP().plugins.portas && !janelasDoLayout().includes("portas"), 30_000, "Portas removido");
    await dorme(2500);
    await semErro();
    expect(existsSync(join(j.casa, "mods/jsmd-herdr/plugins/portas"))).toBe(false);
    expect(JSON.parse(readFileSync(join(j.casa, "keys.json"), "utf8"))["layout:jsmd-herdr-mod"]["ctrl-alt-6"]).toBeUndefined();
    await capturar("mpb-gerenciador-removido");
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    await dorme(800);
    await capturar("mpb-painel-sem-portas-de-novo");
    await semErro();
  });

  it("o check de verdade recusa um plugin embutido quebrado: nada é gravado e o mod segue sem erro", async () => {
    const fonte = join(raiz, "fonte");
    for (const d of ["mod", "layouts"]) cpSync(join(FONTE, d), join(fonte, d), { recursive: true });
    mkdirSync(join(fonte, "mod/jsmd-herdr/plugins/quebrado"), { recursive: true });
    writeFileSync(join(fonte, "mod/jsmd-herdr/plugins/quebrado/plugin.json"), JSON.stringify({ id: "quebrado", nome: "Quebrado", forma: "embutido" }));
    writeFileSync(join(fonte, "mod/jsmd-herdr/plugins/quebrado/plugin.js"), 'import { x } from "./nao-existe.js";\nexport default { id: "quebrado", x };\n');
    const indice = readFileSync(join(j.casa, "mods/jsmd-herdr/plugins/indice.js"), "utf8");
    expect(() => instalarPlugins({ casa: j.casa, fonte, nomes: ["quebrado"], herdrApp: herdrApp() })).toThrow(/herdr-app check/);
    expect(existsSync(join(j.casa, "mods/jsmd-herdr/plugins/quebrado"))).toBe(false);
    expect(readFileSync(join(j.casa, "mods/jsmd-herdr/plugins/indice.js"), "utf8")).toBe(indice);
    await semErro();
  });

  it("o editor como plugin: instalar põe o link_handlers e o MODS do índice; remover tira os dois, sem erro", async () => {
    instalarPlugins({ casa: j.casa, nomes: ["editor"], herdrApp: herdrApp() });
    await dorme(1500);
    await semErro();
    expect(layoutDaCasa().link_handlers).toEqual(["jsmd-herdr-editor"]);
    expect(readFileSync(join(j.casa, "mods/jsmd-herdr/plugins/indice.js"), "utf8")).toContain('export const MODS = ["jsmd-herdr-editor"];');
    removerPlugins({ casa: j.casa, nomes: ["editor"] });
    await dorme(1500);
    await semErro();
    expect(layoutDaCasa().link_handlers).toBeUndefined();
    expect(existsSync(join(j.casa, "mods/jsmd-herdr-editor"))).toBe(false);
  });
});
