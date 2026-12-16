// M7 (D85) na janela isolada (display virtual, core isolado), com agentes FALSOS (`test/fixtures/m3/claude-falso.mjs`
// no PATH do core como `claude`): "Planejar" num épico com instruções abre o planejador falso numa aba; ele segue as
// orientações que o mod gravou e faz as propostas pelo programa de tickets, que aparecem na janela Épicos. Um segundo
// "Planejar" vai ao vivo. Aprovar (pelo clique, depois de ver o texto) vira ticket com as dependências; descartar some.
// O gestor falso não lança ticket cuja dependência não está pronta. Parar a árvore alcança o planejador. NADA de agente
// de verdade. AS_CAPTURAS=<pasta> guarda as capturas.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { mesclarTeclas, TECLAS } from "../../mod/jsmd-herdr/lib/teclas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const FALSO = join(import.meta.dirname, "../fixtures/m3/claude-falso.mjs");
const TICKETS = join(import.meta.dirname, "../../mod/jsmd-herdr/plugins/fluxo/tickets.mjs");
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms = 30_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(200);
  }
};

describe.skipIf(!temBancadaDeJanela())("M7: o planejador falso na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-m7-"));
  const bin = join(raiz, "bin");
  const LOG = join(raiz, "falso.log");
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  const loja = join(raiz, "livros");
  mkdirSync(loja, { recursive: true });
  mkdirSync(join(raiz, "outra"), { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main", loja]);
  writeFileSync(join(loja, "LEIAME.md"), "# livros\n");
  execFileSync("git", ["-C", loja, "add", "."]);
  execFileSync("git", ["-C", loja, "-c", "user.email=t@x", "-c", "user.name=t", "commit", "-qm", "início"]);

  const tk = (args: string[]) => JSON.parse(execFileSync("node", [TICKETS, ...args, "--casa", j.casa], { encoding: "utf8" }).trim());
  const eventos = () => (existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const doEpico = async (epico: string) => JSON.parse((await nucleo.hc(["ls", "--json", "--label", `jsmd-herdr.epico=${epico}`])).stdout).terminals as any[];
  const propostas = (epico: string) => (tk(["propostas", "--epico", epico]).epicos[0]?.propostas ?? []) as any[];

  beforeAll(async () => {
    mkdirSync(bin, { recursive: true });
    mkdirSync(capturas, { recursive: true });
    writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec node ${FALSO} "$@"\n`);
    chmodSync(join(bin, "claude"), 0o755);
    nucleo = await nucleoIsolado({ antesNoPath: [bin], extra: { FALSO_LOG: LOG, FALSO_DIR: raiz, FALSO_PROPOSTAS: "3" } });
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        instalarPlugins({ casa, nomes: ["fluxo"] }); // Épicos e o planejador são do plugin fluxo (G01b)
        writeFileSync(join(casa, "keys.json"), mesclarTeclas(null, TECLAS).texto);
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["jsmd-herdr.pastas"] = {
          v: 1, atribuicoes: {},
          pastas: [
            { id: "p-loja", nome: "Livraria", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: loja, maquina: null }] },
            // outro contexto, para o foco num espaço que não é o do épico (HERDR-115)
            { id: "p-outra", nome: "Outra", cor: "ansi4", dobrada: false, regras: [{ tipo: "caminho", caminho: join(raiz, "outra"), maquina: null }] },
          ],
        };
        sh["jsmd-herdr.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    await j.fazer("space.new", { name: "livros", folder: loja });
    await j.fazer("layout.select", { stack: "janelas", child: "epicos" });
    await dorme(800);
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
  });

  const ticketsDe = (epico: string) => tk(["listar", "--epico", epico]).epicos[0].tickets as any[];
  const tkDe = (epico: string, id: string) => ticketsDe(epico).find((t) => t.id === id);
  const planejadorVivo = async () => (await doEpico("livros")).filter((t) => t.name === "plan-livros");
  // A linha da primeira proposta na janela Épicos e os botões do diálogo (560x480 no meio da janela de 1280x820).
  const PRIMEIRA_PROPOSTA = [1060, 310] as const; // cartão do épico de 2026-12-05 (uma linha por agente)
  const APROVAR = [868, 622] as const;
  const DESCARTAR = [786, 622] as const;
  const abrirPrimeira = async () => {
    await j.fazer("jsmd-herdr.epicos.atualizar"); // o aviso de sucesso sai e a lista volta ao lugar
    await dorme(600);
    await j.clicarEm(...PRIMEIRA_PROPOSTA);
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o diálogo da proposta");
    await dorme(700);
  };
  const fecharDialogo = () => ate(async () => (await j.status()).overlays.length === 0, 5000, "o diálogo fechar");

  it("Planejar abre o planejador numa aba; as três propostas dele aparecem na janela; um segundo Planejar vai ao vivo", async () => {
    const arq = join(raiz, "i.md");
    writeFileSync(arq, "Uma livraria pequena, em etapas.\n- Modelo de dados dos livros\n- Rota GET /livros\n- Tela da lista de livros");
    tk(["epico-novo", "--pasta", "p-loja", "--id", "livros", "--titulo", "Livraria", "--instrucoes", arq]);
    await dorme(1200);
    await j.captura(join(capturas, "m7-planejar.png")); // o épico com instruções: "Planejar" ativo
    // HERDR-115: o foco num espaço de outra pasta (outro contexto) não puxa o planejador para lá
    const outraPasta = join(raiz, "outra");
    await j.fazer("space.new", { name: "outra", folder: outraPasta });
    await ate(async () => (await j.ls()).spaces.find((s: any) => s.name === "outra")?.id === (await j.status()).space, 10_000, "o foco no espaço outra");
    await j.fazer("jsmd-herdr.epicos.planejar:p-loja|livros");
    await ate(() => propostas("livros").length === 3, 30_000, "as três propostas");
    // o planejador seguiu as orientações gravadas pelo mod: leu as instruções, as proibições, e propôs com dependências
    const leu = eventos().find((e) => e.tipo === "planejador-leu");
    expect(leu.caminho).toBe(join(j.casa, "data/jsmd-herdr-mod/orientacoes/p-loja/planejador.md"));
    expect(leu.instrucoes).toContain("Uma livraria pequena");
    expect(leu.regras).toEqual({ semHc: true, semArquivo: true, semFilho: true });
    expect(leu.rascunhos).toBe(join(j.casa, "data/jsmd-herdr-mod/tmp/planejador/livros"));
    expect(propostas("livros").map((p) => [p.id, p.titulo, p.depende])).toEqual([
      ["p1", "Modelo de dados dos livros", []], ["p2", "Rota GET /livros", ["p1"]], ["p3", "Tela da lista de livros", ["p1", "p2"]],
    ]);
    // a primeira mensagem levou só o caminho das orientações e o id (nada das instruções)
    const msg = eventos().find((e) => e.tipo === "planejador-msg").msg;
    expect(msg).toContain(leu.caminho);
    for (const x of ["livraria pequena", "Modelo de dados", "Rota GET"]) expect(msg).not.toContain(x);
    // nasceu com os rótulos, na pasta do repositório, e ganhou uma aba com o foco (o chat fica aberto)
    const [pl] = await planejadorVivo();
    const g = JSON.parse((await nucleo.hc(["get", pl.address, "--json"])).stdout);
    expect(g.labels).toMatchObject({ "jsmd-herdr.epico": "livros", "jsmd-herdr.papel": "planejador", "jsmd-herdr.pasta": "p-loja" });
    expect(g.cwd ?? loja).toBe(loja);
    // a aba vem do `terminal.keep`, pedido quando o planejador aparece nos `terminals()` da janela (pesquisa 6.28)
    const abaDoPlanejador = async () => (await j.ls()).spaces.find((s: any) => s.name === "livros").tabs.find((t: any) => t.terminals.some((x: any) => x.terminal === pl.address));
    const naOutra = async () => (await j.ls()).spaces.find((s: any) => s.name === "outra").tabs.some((t: any) => t.terminals.some((x: any) => x.terminal === pl.address));
    await ate(async () => Boolean(await abaDoPlanejador()), 15_000, "a aba do planejador");
    const abaDele = await abaDoPlanejador();
    expect(abaDele.name).toBe("plan-livros");
    expect(await naOutra()).toBe(false);
    // o espaço "outra" sai: os casos abaixo clicam por coordenada na janela de um espaço só
    await j.fazer("space.close", { id: (await j.ls()).spaces.find((s: any) => s.name === "outra").id, confirmed: true });
    await ate(async () => !(await j.ls()).spaces.some((s: any) => s.name === "outra"), 10_000, "o espaço outra fechar");
    await ate(async () => (await j.status()).tab === abaDele.id, 15_000, "o foco na aba do planejador");
    // a janela Épicos mostra as propostas (a vigia de epicos/<pasta> relê sozinha)
    await j.fazer("jsmd-herdr.epicos.atualizar");
    await dorme(1200);
    await j.captura(join(capturas, "m7-propostas.png"));
    expect((await j.status()).errors).toEqual([]);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    expect(j.log()).not.toMatch(/no running terminal/); // a aba não foi pedida antes de a janela conhecer o terminal

    // o foco vai para outra aba; um segundo "Planejar" não abre outro: vai ao vivo
    const outra = (await j.ls()).spaces[0].tabs.find((t: any) => t.id !== abaDele.id);
    const painelDele = abaDele.terminals.find((x: any) => x.terminal === pl.address).pane;
    await j.fazer("tab.select", { id: outra.id });
    await ate(async () => (await j.status()).tab === outra.id, 5000, "o foco ir para a outra aba");
    expect((await j.status()).focused_pane).not.toBe(painelDele);
    await j.fazer("jsmd-herdr.epicos.planejar:p-loja|livros");
    await ate(async () => (await j.status()).tab === abaDele.id, 10_000, "o segundo Planejar focar o planejador");
    expect((await j.status()).focused_pane).toBe(painelDele);
    await dorme(1500);
    expect(await planejadorVivo()).toHaveLength(1);
    expect(eventos().filter((e) => e.tipo === "planejador-leu")).toHaveLength(1);
  });

  it("abrir uma proposta mostra o texto e as dependências; Aprovar a torna ticket (a pendente liga depois); Descartar some", async () => {
    // p2 primeiro (ela depende de p1, que ainda é proposta)
    await j.fazer("jsmd-herdr.epicos.atualizar");
    await dorme(600);
    await j.clicarEm(PRIMEIRA_PROPOSTA[0], PRIMEIRA_PROPOSTA[1] + 27);
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o diálogo da p2");
    await dorme(700);
    await j.captura(join(capturas, "m7-proposta.png"));
    expect(j.log()).not.toMatch(/error in (click|render)/i);
    await j.clicarEm(...APROVAR);
    await fecharDialogo();
    await ate(() => Boolean(tkDe("livros", "t1")), 5000, "o ticket da p2");
    expect(tkDe("livros", "t1")).toMatchObject({ titulo: "Rota GET /livros", estado: "a-fazer", origem: "planejador", proposta: "p2", depende: [], dependePendente: ["p1"] });
    expect(propostas("livros").map((p) => p.id)).toEqual(["p1", "p3"]);

    // p1: vira t2, e o t1 passa a depender dele
    await abrirPrimeira();
    await j.clicarEm(...APROVAR);
    await fecharDialogo();
    await ate(() => Boolean(tkDe("livros", "t2")), 5000, "o ticket da p1");
    expect(tkDe("livros", "t2")).toMatchObject({ titulo: "Modelo de dados dos livros", origem: "planejador", depende: [] });
    expect(tkDe("livros", "t1")).toMatchObject({ depende: ["t2"], dependePendente: [] });
    expect(propostas("livros")).toEqual([expect.objectContaining({ id: "p3", depende: ["t2", "t1"] })]);

    // p3: descartada, some
    await abrirPrimeira();
    await j.clicarEm(...DESCARTAR);
    await fecharDialogo();
    await ate(() => propostas("livros").length === 0, 5000, "a p3 sumir");
    expect(ticketsDe("livros").map((t) => t.id)).toEqual(["t1", "t2"]);
    await j.fazer("jsmd-herdr.epicos.atualizar");
    await dorme(1200);
    await j.captura(join(capturas, "m7-aprovadas.png"));
    expect((await j.status()).errors).toEqual([]);
  });

  it("o gestor falso não lança o ticket cuja dependência não está pronta; parar a árvore alcança o planejador", async () => {
    writeFileSync(join(raiz, "travar-t2"), "");
    await j.fazer("jsmd-herdr.epicos.iniciar:p-loja|livros");
    await ate(() => tkDe("livros", "t2").estado === "andando", 30_000, "o t2 andar");
    await ate(() => eventos().some((e) => e.tipo === "espera-dependencia" && e.ticket === "t1"), 10_000, "o gestor ver a dependência do t1");
    await dorme(2500);
    expect(tkDe("livros", "t1").estado).toBe("a-fazer"); // t2 ainda andando: o t1 não foi lançado
    expect(eventos().some((e) => e.tipo === "lancou" && e.ticket === "t1")).toBe(false);
    await j.fazer("jsmd-herdr.epicos.atualizar");
    await dorme(1000);
    await j.captura(join(capturas, "m7-dependencia.png"));
    rmSync(join(raiz, "travar-t2"));
    await ate(() => ticketsDe("livros").every((t) => t.estado === "pronto"), 60_000, "os dois tickets em pronto");
    const quando = (id: string, para: string) => tkDe("livros", id).historico.find((h: any) => h.para === para)?.quando;
    expect(quando("t1", "andando") > quando("t2", "pronto")).toBe(true);

    // parar a árvore: o gestor e o planejador (os dois com o rótulo do épico) param
    expect((await planejadorVivo()).length).toBe(1);
    await j.fazer("jsmd-herdr.epicos.parar-ja:p-loja|livros");
    await ate(async () => (await doEpico("livros")).length === 0, 15_000, "a árvore parar (o planejador incluído)");
    expect((await j.status()).errors).toEqual([]);
  });
});
