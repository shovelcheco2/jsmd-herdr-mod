// Vista `contas` com os calços: cada estado de provedor, quando lê (ao abrir, a cada 15 min à mostra e com a janela
// ativa, nunca escondida), o "atualizar" que força sem repetir, a migração do provedores.json e as dicas.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { esquecerNode } from "../../mod/jsmd-herdr/lib/node-do-mod.js";
import { CHAVES_DAS_CONTAS, leitorDasContas } from "../../mod/jsmd-herdr/lib/contas-do-mod.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { comandar, contagem, definirJanela, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { zerarLimites } from "../../mod/jsmd-herdr/lib/limites-do-mod.js";

const AVISOS_DE_LIMITE = /\/avisos-de-limite\.json$/;

const amostra = (rel: string) => readFileSync(new URL(`../fixtures/contas/${rel}`, import.meta.url), "utf8");
const AGORA = Date.parse("2026-11-12T20:00:00Z");
const MIN = 60_000;
const ORIGEM = "/casa/.config/agentshift/provedores.json";
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
/** O argv que o `sh` limpo vai rodar (depois de -c, script, $0, pasta e segundos). */
const argvDe = (args: string[]) => args.slice(5);
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const execs = () => fx.chamadas.exec.map((c: any) => argvDe(c.args).slice(0, 3).join(" "));

const CODEX = amostra("codex/valida/sessions/2026/11/30/rollout-2026-11-30T09-00-00-amostra-b.jsonl").split("\n")[2];
/** A saída do `sh` do saldo da DeepSeek (as marcas do script, o corpo e o código HTTP). */
const saldoDs = (corpo = amostra("deepseek/saldo.json"), http = 200, modo = "600") => ok(`jsmd-herdr-deepseek modo ${modo}\n${corpo}\njsmd-herdr-http ${http}\n`);
const ARQUIVO_DA_CHAVE = "/casa/.config/herdr-app/data/jsmd-herdr-mod/deepseek.key";
const ehDeepseek = (args: string[]) => argvDe(args)[0] === "sh" && String(argvDe(args)[2]).includes("jsmd-herdr-deepseek");

function responderTudo(fora: Record<string, any> = {}) {
  fx.responder = (comando: string, args: string[]) => {
    if (comando !== "sh") return ok("");
    const [prog, script] = argvDe(args);
    // O leitor do Codex e o do Kiro são o `uso.mjs` do plugin de cada um (`plugins/<id>/uso.mjs`).
    const sub = prog === "node" ? /\/plugins\/([a-z-]+)\/uso\.mjs$/.exec(String(script))?.[1] : undefined;
    const chave = ehDeepseek(args) ? "deepseek" : prog === "node" ? (sub ?? "node") : prog;
    if (chave in fora) return fora[chave];
    if (prog === "claude") return ok(amostra("claude/usage.json"));
    if (prog === "agy") return ok(amostra("agy/usage.json"));
    if (prog === "node" && sub === "codex") return ok(CODEX + "\n");
    if (prog === "node" && sub === "kiro") return ok(JSON.stringify({ result: JSON.parse(amostra("kiro/getUsage.json")) }) + "\n");
    if (chave === "deepseek") return saldoDs();
    if (prog === "sh") return ok(amostra("grok/unified.jsonl"));
    return ok("");
  };
}

const ligar = () => montar(JsmdHerdr, { props: { view: "contas" } });

beforeEach(() => {
  zerar();
  esquecerNode();
  leitorDasContas.zerar();
  zerarLimites();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  fx.arquivos = { "/casa/.claude/orchestration/state/kiro.cooldown": String(Math.round((AGORA + 90 * MIN) / 1000)) };
  responderTudo();
});
afterEach(() => vi.useRealTimers());

describe("contas: o que mostra", () => {
  it("cada provedor na ordem: barras e % do Claude, Codex, agy e Kiro, extras, plano, espera, Grok e os manuais", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const t = texto(m.ultimo());
    for (const s of ["Claude", "14%", "69%", "Codex", "63%", "Antigravity", "6%", "Kiro", "53%", "em espera até", "Grok", "48%", "DeepSeek", "110,00 CNY", "Cursor", "sem fonte automática", "Fireworks", "lido às"]) expect(t).toContain(s);
    expect(t.indexOf("Claude")).toBeLessThan(t.indexOf("Codex"));
    expect(t).not.toMatch(/US\$/); // D63: o automático não mostra US$ (o saldo da conta de teste é em CNY)
    // a ordem de leitura: o Grok (tail) e o Codex primeiro, o Claude, e as CLIs lentas no fim
    const uso = (id: string) => `node /casa/.config/herdr-app/mods/jsmd-herdr/plugins/${id}/uso.mjs`;
    expect(execs().map((e: string) => (e.includes("jsmd-herdr-deepseek") ? "deepseek" : e))).toEqual(["sh -c exec tail -c 1048576 \"${GROK_HOME:-$HOME/.grok}/logs/unified.jsonl\"", `${uso("codex")} 20000`, "deepseek", "claude -p --output-format", `${uso("kiro")} 15000`, "agy --print /usage"]);
    expect(fx.chamadas.exec.every((c: any) => c.comando === "sh" && c.opcoes.timeout > 0)).toBe(true);
    expect(m.cx.erros).toEqual([]);
  });

  it("Node: usa o caminho que o instalador gravou (nvm fora do PATH); sem o arquivo, `node`; faltando, a mensagem manda instalar", async () => {
    fx.arquivos["/casa/.config/herdr-app/data/jsmd-herdr-mod/node"] = "/casa/.nvm/versions/node/v22/bin/node\n";
    const m = ligar();
    m.render();
    await m.assentar();
    const usoNvm = (id: string) => `/casa/.nvm/versions/node/v22/bin/node /casa/.config/herdr-app/mods/jsmd-herdr/plugins/${id}/uso.mjs`;
    expect(execs()).toContain(`${usoNvm("codex")} 20000`);
    expect(execs()).toContain(`${usoNvm("kiro")} 15000`);
    expect(execs().some((e: string) => e.startsWith("node "))).toBe(false);
    expect(contagem("readTextFile") > 0).toBe(true);
    // lido uma vez: o caminho fica guardado no módulo
    const antes = fx.chamadas.readTextFile.filter((c: any) => String(c.caminho).endsWith("jsmd-herdr-mod/node")).length;
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    expect(fx.chamadas.readTextFile.filter((c: any) => String(c.caminho).endsWith("jsmd-herdr-mod/node")).length).toBe(antes);
  });

  it("sem Node: a linha do Codex diz para instalar o Node 18+ ou reinstalar o jsmd-herdr", async () => {
    responderTudo({ codex: { code: 127, stdout: "", stderr: "" }, kiro: { code: 127, stdout: "", stderr: "" } });
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(achar(m.ultimo(), "conta-codex"))).toContain("instale o Node 18+ ou reinstale o jsmd-herdr");
    expect(texto(achar(m.ultimo(), "conta-kiro"))).toContain("instale o Node 18+ ou reinstale o jsmd-herdr");
  });

  it("selos: ficam na linha de baixo, inteiros, com a dica completa; a conta do agy com a semana de Claude/GPT esgotada não diz mais 3rd", async () => {
    responderTudo({ agy: ok(amostra("agy/usage-terceiros-esgotado.json")) });
    const m = ligar();
    m.render();
    await m.assentar();
    const l = achar(m.ultimo(), "conta-agy");
    expect(texto(l)).toContain("Claude/GPT: semana esgotada");
    expect(texto(l)).not.toContain("3rd");
    const selos = achar(l, "pilulas-agy");
    expect(texto(selos)).toContain("Claude/GPT: semana esgotada");
    // o selo é filho da linha de baixo, não da coluna do nome (que tem 96 px)
    expect(texto(achar(l, "pilula-agy-0-cheia"))).toBe("Claude/GPT: semana esgotada");
    const kiro = achar(m.ultimo(), "conta-kiro");
    expect(texto(achar(kiro, "pilulas-kiro"))).toContain("em espera até");
  });

  it("o crachá aberto mostra todas as barras (o teto do Fable esgotado), o detalhe e o alfinete que escolhe a linha", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "conta-claude", m.cx);
    let a = m.render();
    expect(texto(achar(a, "cracha-claude"))).toContain("Fable esgotado");
    expect(texto(achar(a, "cracha-claude"))).toContain("100%");
    clicar(a, "fixar-claude-fable", m.cx);
    expect(fx.compartilhado[CHAVES_DAS_CONTAS.config].linha).toEqual({ claude: ["7d", "fable"] });
    clicar(m.render(), "conta-claude", m.cx); // fecha
    a = m.render();
    expect(() => achar(a, "cracha-claude")).toThrow();
    expect(texto(achar(a, "conta-claude"))).toContain("Fable");
    clicar(m.ultimo(), "conta-kiro", m.cx);
    expect(texto(achar(m.render(), "cracha-kiro"))).toContain("532.9/1000 créd");
  });

  it("esgotada: a pílula diz até quando; o resumo vai ao shared, pequeno", async () => {
    responderTudo({ codex: ok(CODEX.replace('"used_percent":14', '"used_percent":100') + "\n") });
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(achar(m.ultimo(), "conta-codex"))).toMatch(/esgotada até/);
    const r = fx.compartilhado[CHAVES_DAS_CONTAS.resumo];
    expect(r.itens.find((i: any) => i.id === "codex")).toMatchObject({ uso: 100, esgotada: true });
    expect(r.itens.find((i: any) => i.id === "kiro").esperaAte).toBe(Math.round((AGORA + 90 * MIN) / 1000) * 1000);
  });

  it("programa ausente (claude, agy, kiro-cli, node): mensagem na linha, nunca erro", async () => {
    const faltou = { code: 127, stdout: "", stderr: "not found" };
    responderTudo({ claude: faltou, agy: faltou, codex: faltou, kiro: ok('{"ausente":"kiro-cli"}\n'), sh: { code: 1, stdout: "", stderr: "" } });
    const m = ligar();
    m.render();
    await m.assentar();
    const linha = (id: string) => texto(achar(m.ultimo(), `conta-${id}`));
    expect(linha("claude")).toContain("claude não encontrado");
    expect(linha("codex")).toContain("node não encontrado");
    expect(linha("agy")).toContain("agy não encontrado");
    expect(linha("kiro")).toContain("kiro-cli não encontrado");
    expect(linha("grok")).toContain("sem log do Grok");
    expect(m.cx.erros).toEqual([]);
    // o exec que rejeita também não derruba
    fx.responder = () => {
      throw new Error("spawn sh ENOENT");
    };
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    expect(texto(achar(m.ultimo(), "conta-claude"))).toContain("sh não encontrado");
    expect(m.cx.erros).toEqual([]);
  });

  it("nenhum visível: frase e o botão que abre as configurações na seção Contas; a engrenagem também", async () => {
    fx.compartilhado[CHAVES_DAS_CONTAS.config] = {
      migrado: true, itens: Object.fromEntries(["claude", "codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"].map((id) => [id, { visivel: false }])), personalizados: [],
    };
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("Nenhum provedor visível");
    expect(contagem("exec")).toBe(0);
    expect(contagem("readTextFile")).toBe(0); // nada visível passa pelo delegate: nem as esperas
    clicar(m.ultimo(), "contas-vazio-config", m.cx);
    clicar(m.ultimo(), "contas-config", m.cx);
    expect(fx.overlays.map((o: any) => o.props)).toEqual([{ view: "config", secao: "contas" }, { view: "config", secao: "contas" }]);
  });

  it("estado vazio (B6): a explicação e o botão Instalar provedores, com o ícone plugins, que abre o gerenciador", async () => {
    fx.compartilhado[CHAVES_DAS_CONTAS.config] = {
      migrado: true, itens: Object.fromEntries(["claude", "codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"].map((id) => [id, { visivel: false }])), personalizados: [],
    };
    const m = ligar();
    m.render();
    await m.assentar();
    const vazio = achar(m.ultimo(), "contas-vazio");
    expect(texto(vazio)).toContain("Mostre o Claude (ou outro provedor instalado) nas configurações, ou instale plugins de outros provedores.");
    const b = achar(vazio, "contas-vazio-plugins");
    expect(texto(b)).toContain("Instalar provedores");
    expect(estilo(b, "tooltip")).toBe("Abrir o gerenciador de plugins para instalar outros provedores");
    expect(JSON.stringify(b)).toContain("icones/plugins.svg");
    clicar(m.ultimo(), "contas-vazio-plugins", m.cx);
    expect(fx.overlays.at(-1).props).toEqual({ view: "config", secao: "plugins" });
  });

  it("todo clicável tem dica, com o crachá fechado e aberto; o atualizar diz a hora da última leitura", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const semDica = () => todos(m.render()).filter((e: any) => e.tratadores?.on_click && !e.estilos.some(([n]: any) => n === "tooltip")).map((e: any) => e.elId);
    expect(semDica()).toEqual([]);
    for (const id of ["claude", "codex", "kiro", "cursor"]) clicar(m.ultimo(), `conta-${id}`, m.cx), m.render();
    expect(semDica()).toEqual([]);
    const dica = achar(m.render(), "contas-atualizar").estilos.find(([n]: any) => n === "tooltip")[1];
    expect(dica).toMatch(/^Atualizar agora \(última leitura às \d\d:\d\d, agora\)$/);
  });
});

describe("contas: aviso de limite (HERDR-100)", () => {
  const claudeA = (...pcts: number[]) => {
    let n = 0;
    responderTudo();
    const antes = fx.responder;
    fx.responder = (comando: string, args: string[]) =>
      comando === "sh" && argvDe(args)[0] === "claude"
        ? ok(amostra("claude/usage.json").replace("Current session: 14% used", `Current session: ${pcts[Math.min(n++, pcts.length - 1)]}% used`))
        : antes(comando, args);
  };

  it("primeira abertura a 79% não avisa; o atualizar relê a 81% e avisa uma vez", async () => {
    claudeA(79, 81);
    const m = ligar();
    m.render();
    await m.assentar();
    expect(contagem("notify")).toBe(0);
    comandar("contas.atualizar");
    await m.assentar();
    m.render();
    await m.assentar();
    expect(fx.chamadas.exec.filter((c: any) => argvDe(c.args)[0] === "claude")).toHaveLength(2);
    expect(fx.chamadas.notify).toHaveLength(1);
    expect(fx.chamadas.notify[0]).toMatchObject({ level: "warning" });
    expect(fx.chamadas.notify[0].title).toBe("Claude: 5 h em 81%");
  });

  it("primeira abertura já a 81%: só marca, sem aviso", async () => {
    claudeA(81);
    const m = ligar();
    m.render();
    await m.assentar();
    expect(contagem("notify")).toBe(0);
  });
});

describe("contas: quando lê", () => {
  it("ao abrir lê uma vez; à mostra, de novo só depois de 15 min; 10 min escondida = zero exec; ao voltar, lê", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(6);
    await m.avancar(14 * MIN);
    expect(contagem("exec")).toBe(6);
    await m.avancar(MIN);
    expect(contagem("exec")).toBe(12);
    m.esconder();
    await m.avancar(10 * MIN);
    expect(contagem("exec")).toBe(12);
    // as esperas de cada leitura, a migração e o arquivo do Node (uma vez), nada escondida; o do aviso de limite à parte
    expect(fx.chamadas.readTextFile.filter((c: any) => !AVISOS_DE_LIMITE.test(c.caminho))).toHaveLength(2 * 5 + 1 + 1);
    m.mostrar();
    await m.assentar();
    expect(contagem("exec")).toBe(18);
    await m.assentar();
    expect(contagem("exec")).toBe(18);
  });

  it("janela inativa: lê uma vez ao aparecer e depois para, mesmo à mostra por 30 min; ao ativar, volta a repetir", async () => {
    const m = ligar();
    definirJanela({ active: false });
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(6); // aparecer é evento
    await m.avancar(30 * MIN);
    expect(contagem("exec")).toBe(6);
    definirJanela({ active: true });
    await m.avancar(15 * MIN);
    expect(contagem("exec")).toBeGreaterThan(6);
  });

  it("a leitura é do periódico (lib/periodico.js): um timer só, de 15 min, e o lidoEm dele anda a cada leitura", async () => {
    const m = ligar();
    const p = m.vista.vista.p;
    expect(typeof p.invalidar).toBe("function");
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms === 15 * MIN)).toHaveLength(1);
    m.render();
    await m.assentar();
    const primeira = p.lidoEm;
    expect(primeira).toBe(AGORA);
    vi.setSystemTime(AGORA + 15 * MIN);
    await m.avancar(15 * MIN);
    expect(p.lidoEm).toBe(AGORA + 15 * MIN);
    expect(contagem("exec")).toBe(12);
  });

  it("janela inativa: o atualizar é evento e lê; a repetição continua parada", async () => {
    const m = ligar();
    definirJanela({ active: false });
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(6);
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    expect(contagem("exec")).toBe(12);
    await m.avancar(45 * MIN);
    expect(contagem("exec")).toBe(12);
  });

  it("atualizar força a leitura; dois cliques com a leitura em voo não repetem", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(6);
    let soltar!: () => void;
    const segura = new Promise<void>((r) => (soltar = r));
    const base = fx.responder;
    fx.responder = async (...a: any[]) => (await segura, base(...a));
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await new Promise((r) => setImmediate(r));
    expect(texto(achar(m.render(), "contas-quando"))).toBe("lendo…");
    soltar();
    await m.assentar();
    expect(contagem("exec")).toBe(12);
  });

  it("provedor oculto ou com fonte manual não lê", async () => {
    fx.compartilhado[CHAVES_DAS_CONTAS.config] = { migrado: true, itens: { grok: { visivel: false }, agy: { fonte: "manual" } }, personalizados: [] };
    const m = ligar();
    m.render();
    await m.assentar();
    expect(fx.chamadas.exec.map((c: any) => (ehDeepseek(c.args) ? "deepseek" : argvDe(c.args)[0]))).toEqual(["node", "deepseek", "claude", "node"]); // Codex, DeepSeek, Claude e Kiro
  });

  it("leitura presa por mais de 3 min é largada no tique de 15 min; a resposta atrasada é ignorada", async () => {
    let soltar!: (r: any) => void;
    fx.responder = () => new Promise((r) => (soltar = r));
    const m = ligar();
    m.render();
    const fluir = () => new Promise((r) => setImmediate(r));
    await fluir();
    expect(contagem("exec")).toBe(1); // a primeira (o Grok) não volta
    const presa = soltar;
    vi.setSystemTime(AGORA + 16 * MIN);
    responderTudo();
    m.cx.avancar(15 * MIN, () => {}); // o tique de 15 min: larga a presa e pede desenho
    m.render();
    presa(ok('{"ts":"2026-11-26T12:00:00Z","msg":"billing: fetched credits config","ctx":{"config":{"creditUsagePercent":99}}}'));
    await m.assentar();
    expect(contagem("exec")).toBe(7);
    expect(texto(achar(m.render(), "conta-grok"))).toContain("48%"); // a nova, não a atrasada (99%)
    expect(m.cx.erros).toEqual([]);
  });
});

describe("contas: saldo da DeepSeek", () => {
  const linha = (m: any) => achar(m.ultimo(), "conta-deepseek");

  it("a linha tem o ícone da DeepSeek (o arquivo do plugin, LobeHub, MIT), não a inicial; quem não tem ícone segue com a inicial", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const imagens = (id: string) => todos(achar(m.ultimo(), id)).filter((e: any) => e.tipo === "image").map((e: any) => e.arg);
    expect(imagens("conta-deepseek")).toEqual(["mods/jsmd-herdr/plugins/deepseek/deepseek.svg"]);
    expect(todos(achar(m.ultimo(), "conta-deepseek")).some((e: any) => e.filhos?.length === 1 && e.filhos[0] === "D")).toBe(false); // o monograma
    expect(imagens("conta-codex")).toEqual(["icons/codex.svg"]);
  });

  it("ícone escuro (Grok, Fireworks): no tema escuro ganha um fundo claro; no claro, não; o Fireworks tem o ícone dele, não a inicial", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const imagem = (id: string) => todos(achar(m.ultimo(), id)).find((e: any) => e.tipo === "image");
    const ladrilho = (id: string) => todos(achar(m.ultimo(), id)).find((e: any) => e.filhos?.includes(imagem(id)));
    expect(imagem("conta-fireworks")?.arg).toBe("mods/jsmd-herdr/plugins/fireworks/fireworks.svg");
    for (const id of ["conta-grok", "conta-fireworks"]) expect(estilo(ladrilho(id), "bg")).toBe(fx.tema.foreground);
    expect(estilo(ladrilho("conta-codex"), "bg")).toBeUndefined(); // ícone colorido segue sem fundo
    fx.tema = { ...fx.tema, background: "#fafafa", foreground: "#111111" };
    m.render();
    expect(estilo(ladrilho("conta-grok"), "bg")).toBeUndefined();
  });

  it("sem chave: o bloco diz onde gravar a chave, com chmod 600, e o botão abre as configurações das contas", async () => {
    responderTudo({ deepseek: ok("jsmd-herdr-deepseek sem-arquivo\n") });
    const m = ligar();
    m.render();
    await m.assentar();
    const t = texto(linha(m));
    expect(t).toContain("Sem chave");
    expect(t.split(ARQUIVO_DA_CHAVE).length - 1).toBe(1); // o caminho aparece uma vez só
    expect(t).toContain("chmod 600");
    expect(t).not.toMatch(/%/); // nada de medidor
    clicar(m.ultimo(), "deepseek-configurar", m.cx);
    expect(fx.overlays.at(-1).props).toEqual({ view: "config", secao: "contas" });
    // o `sh` recebeu o caminho do arquivo; nenhuma chave passou pelo JS nem pelo shared
    const chamada = fx.chamadas.exec.find((c: any) => ehDeepseek(c.args));
    expect(argvDe(chamada.args).slice(3)).toEqual(["sh", ARQUIVO_DA_CHAVE, "15"]);
    expect(m.cx.erros).toEqual([]);
  });

  it("saldo: dinheiro na moeda da API, sem barra; o crachá aberto mostra o concedido e o recarregado", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const t = texto(linha(m));
    expect(t).toContain("Saldo");
    expect(t).toContain("110,00 CNY");
    expect(t).not.toMatch(/%|US\$/);
    clicar(m.ultimo(), "conta-deepseek", m.cx);
    const c = texto(achar(m.render(), "cracha-deepseek"));
    expect(c).toContain("110,00 CNY (concedido 10,00 · recarregado 100,00)");
    expect(c).toContain("É saldo, não limite");
    expect(JSON.stringify(fx.compartilhado)).not.toMatch(/110|CNY/); // o resumo do shared não leva dinheiro
  });

  it("erro: a recusa aparece no bloco, em alerta; permissão aberta e sem saldo viram pílulas", async () => {
    responderTudo({ deepseek: saldoDs(amostra("deepseek/recusada.json"), 401, "644") });
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(linha(m))).toContain("a DeepSeek recusou a chave (401)");
    expect(texto(linha(m))).toContain("chave com permissão 644: use chmod 600");
    expect(texto(linha(m))).not.toMatch(/fals|api key/i);
    responderTudo({ deepseek: saldoDs(amostra("deepseek/saldo-duas-moedas-sem-saldo.json")) });
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    expect(texto(linha(m))).toContain("0,00 USD");
    expect(texto(linha(m))).toContain("0,37 CNY");
    expect(texto(linha(m))).toContain("saldo insuficiente para a API");
    // pílulas da DeepSeek são alerta, como as de esgotada
    expect(estilo(achar(linha(m), "pilula-deepseek-0-sem-saldo"), "text_color")).toBe(fx.tema.blocked);
  });

  it("erro depois de um saldo bom: o saldo antigo fica, com a hora, e o erro aparece na linha em alerta", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    responderTudo({ deepseek: saldoDs(amostra("deepseek/recusada.json"), 401, "644") });
    vi.setSystemTime(AGORA + 20 * MIN);
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    const t = texto(linha(m));
    expect(t).toContain("110,00 CNY");
    expect(t).toMatch(/saldo lido às \d\d:\d\d/);
    expect(t).toContain("a DeepSeek recusou a chave (401)");
    expect(estilo(achar(linha(m), "aviso-deepseek"), "text_color")).toBe(fx.tema.blocked);
    expect(estilo(achar(linha(m), "pilula-deepseek-0-permissao"), "text_color")).toBe(fx.tema.blocked);
    clicar(m.ultimo(), "conta-deepseek", m.cx); // o crachá aberto também diz o erro
    expect(texto(achar(m.render(), "cracha-deepseek"))).toContain("a DeepSeek recusou a chave (401)");
  });

  it("sem curl, sh que rejeita ou saída torta: mensagem no bloco, nunca erro", async () => {
    responderTudo({ deepseek: ok("jsmd-herdr-deepseek sem-curl 600\n") });
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(linha(m))).toContain("curl não encontrado: instale o curl");
    responderTudo({ deepseek: ok("lixo") });
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    expect(texto(linha(m))).toContain("o script do saldo não respondeu");
    expect(m.cx.erros).toEqual([]);
  });

  it("o caminho configurado (com ~/) vai ao sh; o comando contas.atualizar relê", async () => {
    fx.compartilhado[CHAVES_DAS_CONTAS.config] = { migrado: true, itens: { deepseek: { arquivo: "~/chaves/ds.key" } }, personalizados: [] };
    responderTudo({ deepseek: ok("jsmd-herdr-deepseek sem-arquivo\n") });
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(linha(m))).toContain("/casa/chaves/ds.key");
    const antes = contagem("exec");
    comandar("contas.atualizar");
    await m.assentar();
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(antes * 2);
    expect(argvDe(fx.chamadas.exec.filter((c: any) => ehDeepseek(c.args)).at(-1).args)[4]).toBe("/casa/chaves/ds.key");
  });

  it("contas.atualizar no meio de uma leitura: a em voo termina e outra sai, já com o arquivo novo", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(6);
    let soltar!: () => void;
    const segura = new Promise<void>((r) => (soltar = r));
    const base = fx.responder;
    fx.responder = async (...a: any[]) => (await segura, base(...a));
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await new Promise((r) => setImmediate(r));
    expect(contagem("exec")).toBe(7); // a primeira da leitura nova, segurada
    fx.compartilhado[CHAVES_DAS_CONTAS.config] = { ...fx.compartilhado[CHAVES_DAS_CONTAS.config], itens: { deepseek: { arquivo: "/novo/ds.key" } } };
    comandar("contas.atualizar"); // como as configurações fazem ao salvar o caminho
    await new Promise((r) => setImmediate(r));
    soltar();
    await m.assentar();
    m.render();
    await m.assentar();
    expect(contagem("exec")).toBe(18);
    expect(argvDe(fx.chamadas.exec.filter((c: any) => ehDeepseek(c.args)).at(-1).args)[4]).toBe("/novo/ds.key");
  });

  it("o arquivo some depois de um saldo bom: o saldo antigo sai e fica só o bloco Sem chave", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(linha(m))).toContain("110,00 CNY");
    responderTudo({ deepseek: ok("jsmd-herdr-deepseek sem-arquivo\n") });
    clicar(m.ultimo(), "contas-atualizar", m.cx);
    await m.assentar();
    const t = texto(linha(m));
    expect(t).toContain("Sem chave");
    expect(t).not.toContain("110,00");
    expect(t).not.toContain("saldo lido às");
  });

  it("dicas em todo clicável do bloco (sem chave e com saldo)", async () => {
    responderTudo({ deepseek: ok("jsmd-herdr-deepseek sem-arquivo\n") });
    const m = ligar();
    m.render();
    await m.assentar();
    const semDica = () => todos(m.render()).filter((e: any) => e.tratadores?.on_click && !e.estilos.some(([n]: any) => n === "tooltip")).map((e: any) => e.elId);
    expect(semDica()).toEqual([]);
    clicar(m.ultimo(), "conta-deepseek", m.cx);
    expect(semDica()).toEqual([]);
  });
});

describe("contas: migração do provedores.json", () => {
  it("na primeira abertura aplica ordem, visibilidade e quotas; de novo, não relê nem regrava; a origem não é tocada", async () => {
    fx.arquivos[ORIGEM] = amostra("provedores.json");
    const m = ligar();
    m.render();
    await m.assentar();
    const cfg = fx.compartilhado[CHAVES_DAS_CONTAS.config];
    expect(cfg).toMatchObject({ migrado: true, ordem: ["claude", "codex", "deepseek", "openrouter", "agy"] });
    const t = texto(m.render());
    expect(t).toContain("OpenRouter");
    expect(t).not.toContain("Grok"); // oculto no antigo
    expect(texto(achar(m.ultimo(), "conta-codex"))).toContain("Tokens 12%"); // a quota manual do Codex (fonte manual) na linha
    const lidas = fx.chamadas.readTextFile.filter((c: any) => c.caminho === ORIGEM).length;
    expect(lidas).toBe(1);
    const gravacoes = contagem("setShared");
    const n = ligar(); // outra abertura (ou o mod recarregado)
    n.render();
    await n.assentar();
    expect(fx.chamadas.readTextFile.filter((c: any) => c.caminho === ORIGEM).length).toBe(1);
    expect(fx.chamadas.setShared.slice(gravacoes).filter((c: any) => c.chave === CHAVES_DAS_CONTAS.config)).toEqual([]);
    expect(fx.chamadas.writeTextFile.filter((c: any) => !AVISOS_DE_LIMITE.test(c.caminho))).toHaveLength(0);
    expect(fx.arquivos[ORIGEM]).toBe(amostra("provedores.json"));
  });

  it("origem inválida avisa na vista e marca como migrada; sem origem, só marca", async () => {
    fx.arquivos[ORIGEM] = "{lixo";
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("não é JSON válido");
    expect(fx.compartilhado[CHAVES_DAS_CONTAS.config].migrado).toBe(true);
    zerar();
    leitorDasContas.zerar();
    const n = ligar();
    n.render();
    await n.assentar();
    expect(fx.compartilhado[CHAVES_DAS_CONTAS.config]).toEqual({ itens: {}, personalizados: [], migrado: true });
  });
});

describe("contas: agente próprio (HERDR-124)", () => {
  it("o claude da empresa tem crachá próprio, com o selo, lido pelo /usage com o CLAUDE_CONFIG_DIR da regra", async () => {
    fx.compartilhado["jsmd-herdr.agentesProprios"] = { itens: [{ id: "empresa", nome: "Claude da Empresa", base: "claude",
      variavel: "CLAUDE_CONFIG_DIR", valor: "~/.claude-empresa", selo: "data/jsmd-herdr-mod/selos/empresa-1.png" }] };
    const base = fx.responder;
    fx.responder = (comando: string, args: string[]) => {
      const argv = argvDe(args);
      // o da empresa vem pelo `env VAR=valor claude …`: responde a amostra com outro uso para distinguir
      if (comando === "sh" && argv[0] === "env") return ok(amostra("claude/usage.json").replace(/(\d+)% used/, "88% used"));
      return base(comando, args);
    };
    const m = ligar();
    m.render();
    await m.assentar();
    const doEnv = fx.chamadas.exec.map((c: any) => argvDe(c.args)).filter((a: string[]) => a[0] === "env");
    expect(doEnv).toHaveLength(1);
    expect(doEnv[0].slice(0, 3)).toEqual(["env", "CLAUDE_CONFIG_DIR=/casa/.claude-empresa", "claude"]);
    const a = m.render();
    const linha = achar(a, "conta-proprio-empresa");
    expect(texto(linha)).toContain("Claude da Empresa");
    expect(ids(linha)).toContain("selo-proprio-empresa");
    expect(texto(linha)).toContain("88");
    expect(texto(achar(a, "conta-claude"))).not.toContain("88");
  });
});
