import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chaveDaPasta } from "../../mod/jsmd-herdr/lib/pastas.js";
import { definirLimites, equipeDaPasta, lerEquipe, liberarProvedor, acrescentarMembro, bloquearProvedor } from "../../mod/jsmd-herdr/plugins/fluxo/equipe.js";
import {
  argsDoInicio, caminhosDoGestor, chaveDosRotulos, comandoDeUso, comRotulosDoEpico, cwdDoGestor, motivoParaNaoIniciar, nomeDoPlanejador, ondeNasceOGestor, epicosPorPasta, estadoDoGestor, gestorDoEpico,
  movimentosDe, nomeDoGestor, orientacoesEfetivas, planoDeParada, porEstado, primeiraMensagem, quemNoTicket, terminaisDoEpico,
  terminaisParaReconciliar, comPendente, decidirPendentes, entregaNoCore, PRAZO_DO_ENVIO_MS, epicosParaReconciliar, lerPendentes, semPendente,
} from "../../mod/jsmd-herdr/plugins/fluxo/gestor.js";

const term = (address: string, labels: Record<string, string> = {}, extra: Record<string, unknown> = {}) => ({ address, name: address, state: "live", status: "idle", labels, ...extra });
const G = (epico: string, extra = {}) => term(`g-${epico}`, { "jsmd-herdr.epico": epico, "jsmd-herdr.papel": "gestor" }, extra);
const W = (address: string, epico: string, ticket: string, execucao: string, extra = {}) =>
  term(address, { "jsmd-herdr.epico": epico, "jsmd-herdr.ticket": ticket, "jsmd-herdr.execucao": execucao }, extra);
const padrao = () => equipeDaPasta(lerEquipe(null), "p-loja");
const caminhos = caminhosDoGestor("/casa/app", "p-loja", { node: "/opt/node/bin/node" });

describe("nomeDoGestor", () => {
  it("gestor-<épico> quando o id já serve ao hc (1 a 32 de a-z 0-9 - _)", () => {
    expect(nomeDoGestor("login")).toBe("gestor-login");
    expect(nomeDoGestor("login-novo_2")).toBe("gestor-login-novo_2");
  });
  it("maiúscula, ponto e id longo viram nome válido, estável e distinto", () => {
    for (const id of ["Login", "v1.2", "a".repeat(64), "épico"]) {
      const n = nomeDoGestor(id);
      expect(n, id).toMatch(/^[a-z0-9_-]{1,32}$/);
      expect(nomeDoGestor(id)).toBe(n);
    }
    expect(nomeDoGestor("Login")).not.toBe(nomeDoGestor("login"));
    expect(nomeDoGestor("a".repeat(40) + "x")).not.toBe(nomeDoGestor("a".repeat(40) + "y"));
  });
});

describe("terminais do épico", () => {
  const lista = [
    G("login"), W("t2", "login", "t1", "x1", { status: "working" }), W("t3", "login", "t1", "x0"),
    W("t4", "login", "t2", "x9", { state: "finished", exit_code: 0 }), G("outro"), term("t9"),
  ];
  it("um gestor por épico, pelo rótulo; morto não conta", () => {
    expect(gestorDoEpico(lista, "login")?.address).toBe("g-login");
    expect(gestorDoEpico(lista, "nada")).toBeNull();
    expect(gestorDoEpico([G("login", { state: "finished" })], "login")).toBeNull();
    expect(terminaisDoEpico(lista, "login").map((t) => t.address)).toEqual(["g-login", "t2", "t3"]);
  });
  it("estado do gestor: parado, vivo, esperando você", () => {
    expect(estadoDoGestor(null)).toEqual({ estado: "parado", status: null });
    expect(estadoDoGestor(G("x", { status: "working" }))).toEqual({ estado: "vivo", status: "working" });
    expect(estadoDoGestor(G("x", { status: "blocked" })).estado).toBe("esperando");
    expect(estadoDoGestor(G("x", { status: { state: "blocked" } })).estado).toBe("esperando");
  });
  it("quem está no ticket: a execução corrente primeiro, a velha viva depois; morto não", () => {
    expect(quemNoTicket(lista, "login", { id: "t1", execucao: "x1" }).map((t) => t.address)).toEqual(["t2", "t3"]);
    expect(quemNoTicket(lista, "login", { id: "t1", execucao: "x0" }).map((t) => t.address)).toEqual(["t3", "t2"]);
    expect(quemNoTicket(lista, "login", { id: "t2", execucao: "x9" })).toEqual([]);
  });
  it("parar a árvore: o gestor primeiro, depois todo o resto com o rótulo (o --outlive-parent incluso)", () => {
    expect(planoDeParada(lista, "login")).toEqual({ gestor: "g-login", outros: ["t2", "t3"] });
    expect(planoDeParada([W("t5", "login", "t1", "x1")], "login")).toEqual({ gestor: null, outros: ["t5"] });
  });
  it("a lista do reconciliar marca como terminados os que acabamos de matar e leva os rótulos", () => {
    const r = terminaisParaReconciliar(lista, new Set(["g-login", "t2"]));
    expect(r.find((t) => t.address === "t2")).toEqual({ address: "t2", name: "t2", state: "finished", labels: lista[1].labels });
    expect(r.find((t) => t.address === "t3")?.state).toBe("live");
    expect(r.find((t) => t.address === "t4")).toMatchObject({ state: "finished", exit_code: 0 });
  });
  it("a chave dos rótulos muda quando alguém entra ou sai de um ticket, e não com o estado", () => {
    const a = chaveDosRotulos(lista);
    expect(chaveDosRotulos([...lista].reverse())).toBe(a);
    expect(chaveDosRotulos([...lista, term("t10")])).toBe(a);
    expect(chaveDosRotulos([...lista, W("t11", "login", "t2", "x2")])).not.toBe(a);
    expect(chaveDosRotulos(lista.map((t) => (t.address === "t3" ? { ...t, status: "working" } : t)))).toBe(a);
    expect(chaveDosRotulos(lista.filter((t) => t.address !== "t3"))).not.toBe(a);
  });
});

describe("iniciar o gestor", () => {
  it("hc run --bg com nome, rótulos do épico e do papel, cwd e o argv da equipe; sem tarefa no argv", () => {
    expect(argsDoInicio({ idDoEpico: "login", cwd: "/w/loja", equipe: padrao() })).toEqual([
      "run", "--bg", "--json", "--name", "gestor-login", "--label", "jsmd-herdr.epico=login", "--label", "jsmd-herdr.papel=gestor",
      "--cwd", "/w/loja", "--", "claude", "--model", "sonnet", "--effort", "medium",
    ]);
    // com a pasta, o rótulo dela: o gestor em segundo plano (sem espaço) parado no diálogo cai no escopo dela na fila
    expect(argsDoInicio({ idDoEpico: "login", idDaPasta: "p-loja", cwd: "/w/loja", equipe: padrao() })).toEqual([
      "run", "--bg", "--json", "--name", "gestor-login", "--label", "jsmd-herdr.epico=login", "--label", "jsmd-herdr.papel=gestor",
      "--label", "jsmd-herdr.pasta=p-loja", "--cwd", "/w/loja", "--", "claude", "--model", "sonnet", "--effort", "medium",
    ]);
    expect(argsDoInicio({ idDoEpico: "login", cwd: "", equipe: padrao() })).toBeNull();
  });
  it("o gestor da equipe manda no argv (codex liberado e escolhido)", () => {
    let s = liberarProvedor(lerEquipe(null), "p", "codex");
    s = { v: 1, pastas: { p: { ...equipeDaPasta(s, "p"), gestor: { programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" } } } };
    expect(argsDoInicio({ idDoEpico: "e", cwd: "/x", equipe: equipeDaPasta(lerEquipe(s), "p") })).toContain("--no-daemon");
  });
  it("a primeira mensagem só tem o caminho das orientações e o id do épico (D74)", () => {
    const m = primeiraMensagem({ idDoEpico: "login", caminhoDoGestor: caminhos.gestor });
    expect(m).toContain("login");
    expect(m).toContain("/casa/app/data/jsmd-herdr-mod/orientacoes/p-loja/gestor.md");
    expect(m).not.toMatch(/\n/);
    expect(m.length).toBeLessThan(260);
  });
});

describe("orientações efetivas", () => {
  it("caminhos reais, o Node do instalador e o comando de uso no lugar do marcador", () => {
    const o = orientacoesEfetivas({ equipe: padrao(), idDaPasta: "p-loja", caminhos });
    for (const t of [o.gestor, o.trabalhador]) {
      expect(t).not.toContain("{{COMANDO_USO}}");
      expect(t).toContain("/opt/node/bin/node /casa/app/mods/jsmd-herdr/plugins/fluxo/tickets.mjs");
      expect(t).toContain("--casa /casa/app ");
      expect(t).toContain("/casa/app/data/jsmd-herdr-mod/relatos/<id-do-epico>/<id-do-ticket>-<execucao>.md");
    }
    expect(o.gestor).toContain(comandoDeUso(caminhos));
    expect(comandoDeUso(caminhos)).toBe("/opt/node/bin/node /casa/app/mods/jsmd-herdr/scripts/uso.mjs claude 60000 /casa/app/data/jsmd-herdr-mod/uso/claude");
    expect(o.gestor).toContain("Leia /casa/app/data/jsmd-herdr-mod/orientacoes/p-loja/trabalhador.md");
    expect(o.gestor).toContain('--terminais "$(hc ls --json)"');
    expect(o.gestor).toContain("80%");
  });
  it("pasta com equipe restrita não cita os outros provedores; liberar muda o texto do próximo gestor", () => {
    const so = orientacoesEfetivas({ equipe: padrao(), idDaPasta: "p-loja", caminhos }).gestor;
    expect(so).not.toMatch(/codex|\bagy\b|kiro|cursor-agent|composer/);
    let s = liberarProvedor(lerEquipe(null), "p-loja", "codex");
    s = acrescentarMembro(s, "p-loja", { programa: "codex" });
    s = definirLimites(s, "p-loja", { simultaneos: 3, paraGestor: "Só português." });
    const com = orientacoesEfetivas({ equipe: equipeDaPasta(s, "p-loja"), idDaPasta: "p-loja", caminhos }).gestor;
    expect(com).toContain("codex --no-daemon");
    expect(com).toMatch(/no máximo 3 /i);
    expect(com).toContain("Só português.");
    expect(orientacoesEfetivas({ equipe: equipeDaPasta(bloquearProvedor(s, "p-loja", "codex"), "p-loja"), idDaPasta: "p-loja", caminhos }).gestor).not.toMatch(/codex/);
  });
});

describe("cwdDoGestor", () => {
  const pasta = { id: "p-loja", nome: "Loja", regras: [] as any[] };
  const repos = { v: 1, repos: { "r-1": { nome: "loja", comum: "/w/loja/.git", maquina: null, raiz: "" } }, pastas: {}, sugestoes: {} };
  it("a raiz do checkout principal do repositório de um espaço da pasta (o ativo primeiro), mesmo de uma worktree", () => {
    const espacos = [{ id: "s1" }, { id: "s2", active: true }];
    const info = new Map<string, any>([
      ["s1", { pasta: "p-loja", caminho: "/tmp/x", repo: null }],
      ["s2", { pasta: "p-loja", caminho: "/w/loja-wt", repo: { id: "r-1", topo: "/w/loja-wt" } }],
    ]);
    expect(cwdDoGestor({ pasta, espacos, info, repos })).toBe("/w/loja");
  });
  it("sem repositório: a pasta de um espaço; sem espaço: a regra de repo, depois a de caminho; nada: null", () => {
    const info = new Map<string, any>([["s1", { pasta: "p-loja", caminho: "/w/solto/", repo: null }]]);
    expect(cwdDoGestor({ pasta, espacos: [{ id: "s1" }], info, repos })).toBe("/w/solto");
    expect(cwdDoGestor({ pasta: { ...pasta, regras: [{ tipo: "repo", repo: "r-1" }] }, espacos: [], info, repos })).toBe("/w/loja");
    expect(cwdDoGestor({ pasta: { ...pasta, regras: [{ tipo: "caminho", caminho: "/w/proj/", maquina: null }] }, espacos: [], repos })).toBe("/w/proj");
    expect(cwdDoGestor({ pasta: { ...pasta, regras: [{ tipo: "caminho", caminho: "/w/*", maquina: null }] }, espacos: [], repos })).toBeNull();
    expect(cwdDoGestor({ pasta: null })).toBeNull();
  });
  it("espaço de outra máquina não serve", () => {
    const info = new Map<string, any>([["s1", { pasta: "p-loja", caminho: "/w/remoto", repo: null }]]);
    expect(cwdDoGestor({ pasta, espacos: [{ id: "s1", machine: "vps" }], info, repos })).toBeNull();
  });
});

describe("ondeNasceOGestor e motivoParaNaoIniciar", () => {
  const pasta = { id: "p-loja", nome: "Loja", regras: [] as any[] };
  const repos = { v: 1, repos: { "r-1": { nome: "loja", comum: "/w/loja/.git", maquina: null, raiz: "" } }, pastas: {}, sugestoes: {} };
  it("diz se o lugar é a raiz de um repositório (do espaço ou da regra), se não é (o cache leu) ou se não se sabe", () => {
    const comRepo = new Map<string, any>([["s1", { pasta: "p-loja", caminho: "/w/loja-wt", repo: { id: "r-1", topo: "/w/loja-wt" } }]]);
    expect(ondeNasceOGestor({ pasta, espacos: [{ id: "s1" }], info: comRepo, repos })).toEqual({ cwd: "/w/loja", repo: true });
    expect(ondeNasceOGestor({ pasta: { ...pasta, regras: [{ tipo: "repo", repo: "r-1" }] }, espacos: [], repos })).toEqual({ cwd: "/w/loja", repo: true });
    const semRepo = new Map<string, any>([["s1", { pasta: "p-loja", caminho: "/home/u", repo: null }]]);
    const lidas = { ...repos, pastas: { [chaveDaPasta(null, "/home/u")]: { nao: true }, [chaveDaPasta(null, "/w/proj")]: { nao: true } } };
    expect(ondeNasceOGestor({ pasta, espacos: [{ id: "s1" }], info: semRepo, repos: lidas })).toEqual({ cwd: "/home/u", repo: false });
    expect(ondeNasceOGestor({ pasta, espacos: [{ id: "s1" }], info: semRepo, repos })).toEqual({ cwd: "/home/u", repo: null });
    const regraDeCaminho = (caminho: string) => ({ ...pasta, regras: [{ tipo: "caminho", caminho, maquina: null }] });
    expect(ondeNasceOGestor({ pasta: regraDeCaminho("/w/proj"), espacos: [], repos: lidas })).toEqual({ cwd: "/w/proj", repo: false });
    expect(ondeNasceOGestor({ pasta: regraDeCaminho("/w/proj"), espacos: [], repos })).toEqual({ cwd: "/w/proj", repo: null });
    expect(ondeNasceOGestor({ pasta: null })).toEqual({ cwd: null, repo: false });
  });
  it("regra de caminho para um repositório que o cache já leu, sem espaço aberto: nasce na raiz dele (achado 2 da revisão)", () => {
    const lidas = { ...repos, pastas: { [chaveDaPasta(null, "/w/loja-wt")]: { comum: "/w/loja/.git", topo: "/w/loja-wt" } } };
    const pastaPorCaminho = { ...pasta, regras: [{ tipo: "caminho", caminho: "/w/loja-wt/", maquina: null }] };
    expect(ondeNasceOGestor({ pasta: pastaPorCaminho, espacos: [], repos: lidas })).toEqual({ cwd: "/w/loja", repo: true });
  });
  it("com worktree nova (o padrão), recusa fora de repositório e diz o que fazer; com a mesma pasta, aceita", () => {
    expect(motivoParaNaoIniciar({ cwd: "/w/loja", repo: true }, padrao())).toBeNull();
    const m = motivoParaNaoIniciar({ cwd: "/home/u", repo: false }, padrao());
    expect(m).toContain("/home/u não é um repositório git");
    expect(m).toMatch(/regra de repositório/);
    expect(m).toMatch(/Mesma pasta/);
    const mesma = equipeDaPasta(definirLimites(lerEquipe(null), "p-loja", { worktree: "mesma" }), "p-loja");
    expect(motivoParaNaoIniciar({ cwd: "/home/u", repo: false }, mesma)).toBeNull();
    expect(motivoParaNaoIniciar({ cwd: null, repo: false }, mesma)).toMatch(/Sem onde iniciar/);
    // não se sabe (o cache não leu a pasta): também recusa, sem afirmar que não é repositório
    const naoSei = motivoParaNaoIniciar({ cwd: "/w/proj", repo: null }, padrao());
    expect(naoSei).toContain("Ainda não sei se /w/proj é um repositório git");
    expect(naoSei).not.toContain("não é um repositório");
    expect(motivoParaNaoIniciar({ cwd: "/w/proj", repo: null }, mesma)).toBeNull();
  });
});

describe("comRotulosDoEpico", () => {
  it("põe o rótulo do épico em quem veio sem rótulo (hc ls --json --label), o papel do gestor e do planejador pelo nome", () => {
    const lista = comRotulosDoEpico([
      { address: "t5", name: nomeDoGestor("Login.v2"), state: "live" },
      { address: "t6", name: nomeDoPlanejador("Login.v2"), state: "live" },
      { address: "t9", name: "w1", state: "live" },
      null,
    ], "Login.v2");
    expect(lista.map((t: any) => t.labels)).toEqual([
      { "jsmd-herdr.epico": "Login.v2", "jsmd-herdr.papel": "gestor" },
      { "jsmd-herdr.epico": "Login.v2", "jsmd-herdr.papel": "planejador" },
      { "jsmd-herdr.epico": "Login.v2" },
    ]);
    // quem já tem rótulo (o `terminals()` da janela) fica como está
    const w = W("t9", "login", "t1", "x1");
    expect(comRotulosDoEpico([w], "login")[0]).toBe(w);
  });
});

describe("janela: grupos e movimentos", () => {
  it("tickets por estado, na ordem; estado desconhecido cai em a fazer", () => {
    const g = porEstado([{ id: "a", estado: "pronto" }, { id: "b", estado: "andando" }, { id: "c", estado: "??" }]);
    expect(g.map((x) => x.estado)).toEqual(["a-fazer", "andando", "revisao", "pronto", "bloqueado"]);
    expect(g.map((x) => x.tickets.map((t: any) => t.id))).toEqual([["c"], ["b"], [], ["a"], []]);
  });
  it("mover: nunca para andando; revisão e pronto só com relato", () => {
    expect(movimentosDe({ estado: "a-fazer" })).toEqual(["bloqueado"]);
    expect(movimentosDe({ estado: "andando", relato: "" })).toEqual(["a-fazer", "bloqueado"]);
    expect(movimentosDe({ estado: "andando", relato: "relatos/e/t1-x1.md" })).toEqual(["a-fazer", "revisao", "pronto", "bloqueado"]);
    expect(movimentosDe({ estado: "revisao", relato: "r" })).toEqual(["a-fazer", "pronto", "bloqueado"]);
    expect(movimentosDe({ estado: "pronto" })).toEqual(["a-fazer"]);
    expect(movimentosDe(null)).toEqual([]);
  });
  it("épicos agrupados por pasta na ordem das pastas", () => {
    const g = epicosPorPasta([{ id: "a", pasta: "p-b" }, { id: "b", pasta: "p-a" }, { id: "c", pasta: "p-sumiu" }, { id: "d", pasta: "p-b" }], [{ id: "p-a" }, { id: "p-b" }]);
    expect(g.map((x) => [x.pasta, x.epicos.map((e: any) => e.id)])).toEqual([["p-a", ["b"]], ["p-b", ["a", "d"]], ["p-sumiu", ["c"]]]);
  });
});

it("nada do mod usa structuredClone: o QuickJS do herdr não o tem (a edição da equipe quebrava no clique)", () => {
  const raiz = new URL("../../mod/jsmd-herdr/", import.meta.url);
  const achados: string[] = [];
  for (const dir of ["lib", "vistas", "plugins"]) {
    for (const f of readdirSync(new URL(`${dir}/`, raiz), { recursive: true }) as string[]) {
      if (!f.endsWith(".js")) continue;
      if (/\bstructuredClone\s*\(/.test(readFileSync(new URL(`${dir}/${f}`, raiz), "utf8"))) achados.push(`${dir}/${f}`);
    }
  }
  expect(achados).toEqual([]);
});

describe("primeira mensagem pendente (confiança da pasta)", () => {
  const AGORA = 1_000_000;
  const P = comPendente(null, "login", { terminal: "g-login", pasta: "p-loja", desde: AGORA });
  it("marca, normaliza e tira por épico; lixo é ignorado", () => {
    expect(P).toEqual({ v: 1, epicos: { login: { terminal: "g-login", pasta: "p-loja", desde: AGORA } } });
    expect(lerPendentes({ v: 1, epicos: { "a b": { terminal: "x", pasta: "p" }, ok: { terminal: "", pasta: "p" }, x: 3 } })).toEqual({ v: 1, epicos: {} });
    expect(lerPendentes("lixo")).toEqual({ v: 1, epicos: {} });
    expect(semPendente(P, "login")).toEqual({ v: 1, epicos: {} });
    expect(semPendente(P, "outro")).toEqual(P);
  });
  it("blocked → nada; sem estado → nada; idle sem turno → mandar", () => {
    expect(decidirPendentes(P, [G("login", { status: "blocked", turn: 0 })])).toEqual([]);
    expect(decidirPendentes(P, [G("login", { status: null, turn: 0 })])).toEqual([]);
    expect(decidirPendentes(P, [G("login", { status: "working", turn: 0 })])).toEqual([]);
    expect(decidirPendentes(P, [G("login", { status: "idle", turn: 0 })])).toEqual([{ epico: "login", acao: "mandar", terminal: "g-login", pasta: "p-loja", folga: 0, reenvio: false }]);
    expect(decidirPendentes(P, [G("login", { status: "idle" })])[0].acao).toBe("mandar"); // sem `turn`: vale 0
  });
  it("gestor que saiu, sumiu há tempo, já andou um turno ou não é o gestor do épico: esquecer", () => {
    expect(decidirPendentes(P, [], AGORA + 5_000)).toEqual([]); // logo depois do hc run a lista pode não o trazer
    expect(decidirPendentes(P, [], AGORA + 61_000)[0].acao).toBe("esquecer");
    expect(decidirPendentes(P, [G("login", { state: "finished", exit_code: 1 })])[0].acao).toBe("esquecer");
    expect(decidirPendentes(P, [G("login", { status: "idle", turn: 1 })])[0].acao).toBe("esquecer");
    expect(decidirPendentes(P, [term("g-login", { "jsmd-herdr.epico": "outro", "jsmd-herdr.papel": "gestor" })])[0].acao).toBe("esquecer");
  });
  it("codex: a folga de um turno (ele anda um sozinho ao sair do diálogo, pesquisa 6.12) ainda manda; o segundo, esquece", () => {
    const C = comPendente(null, "login", { terminal: "g-login", pasta: "p-loja", desde: AGORA, folga: 1 });
    expect(C.epicos.login.folga).toBe(1);
    expect(decidirPendentes(C, [G("login", { status: null, turn: 0 })])).toEqual([]); // ainda no diálogo
    expect(decidirPendentes(C, [G("login", { status: "working", turn: 0 })])).toEqual([]);
    expect(decidirPendentes(C, [G("login", { status: "idle", turn: 1 })])[0].acao).toBe("mandar");
    expect(decidirPendentes(C, [G("login", { status: "idle", turn: 2 })])[0].acao).toBe("esquecer");
    // folga fora do intervalo é ignorada
    expect(lerPendentes({ v: 1, epicos: { login: { terminal: "g", pasta: "p", folga: 9 } } }).epicos.login).toEqual({ terminal: "g", pasta: "p", desde: 0 });
  });
  it("a entrega pelo core: reenvia só com o gestor idle sem turno além da folga; andou ou trabalha, entregue; o resto espera", () => {
    const t = (status: any, turn: number) => G("login", { status, turn });
    expect(entregaNoCore(t("idle", 0), 0)).toBe("reenviar");
    expect(entregaNoCore(t("idle", 1), 1)).toBe("reenviar");
    expect(entregaNoCore(t("idle", 1), 0)).toBe("entregue");
    expect(entregaNoCore(t("working", 0), 0)).toBe("entregue");
    expect(entregaNoCore(t({ state: "working" }, 0), 0)).toBe("entregue");
    for (const st of ["blocked", null, "done", { state: "blocked", kind: "permission" }]) expect(entregaNoCore(t(st, 0), 0), JSON.stringify(st)).toBe("esperar");
    // contador de falhas da conferência guardado na pendência
    expect(lerPendentes({ v: 1, epicos: { login: { terminal: "g", pasta: "p", falhas: 2 } } }).epicos.login.falhas).toBe(2);
    expect(lerPendentes({ v: 1, epicos: { login: { terminal: "g", pasta: "p", falhas: "x" } } }).epicos.login.falhas).toBeUndefined();
  });
  it("envio em curso (o `hc send` saiu e não voltou): nada até o prazo; depois, o turno decide entre esquecer e reenviar", () => {
    const E = comPendente(null, "login", { terminal: "g-login", pasta: "p-loja", desde: AGORA, folga: 1, enviadoEm: AGORA + 1_000 });
    expect(E.epicos.login.enviadoEm).toBe(AGORA + 1_000);
    const idle = (turn: number) => [G("login", { status: "idle", turn })];
    expect(decidirPendentes(E, idle(1), AGORA + 1_000 + PRAZO_DO_ENVIO_MS - 1)).toEqual([]);
    // passou do prazo e o gestor segue parado sem turno além da folga: a mensagem não chegou, manda de novo (com conferência)
    expect(decidirPendentes(E, idle(1), AGORA + 1_000 + PRAZO_DO_ENVIO_MS + 1)).toEqual([
      { epico: "login", acao: "mandar", terminal: "g-login", pasta: "p-loja", folga: 1, reenvio: true },
    ]);
    // andou um turno além da folga: chegou; esquece
    expect(decidirPendentes(E, idle(2), AGORA + 1_000 + PRAZO_DO_ENVIO_MS + 1)[0].acao).toBe("esquecer");
    // o primeiro envio não é reenvio
    expect(decidirPendentes(comPendente(null, "login", { terminal: "g-login", pasta: "p-loja", desde: AGORA }), idle(0), AGORA)[0].reenvio).toBe(false);
    expect(lerPendentes({ v: 1, epicos: { login: { terminal: "g", pasta: "p", enviadoEm: "x" } } }).epicos.login).toEqual({ terminal: "g", pasta: "p", desde: 0 });
  });
});

describe("epicosParaReconciliar", () => {
  const ep = (id: string, estados: string[]) => ({ id, pasta: "p", tickets: estados.map((estado, i) => ({ id: `t${i}`, estado })) });
  it("só o épico com ticket andando e nenhum terminal vivo com o rótulo dele", () => {
    const epicos = [ep("a", ["andando"]), ep("b", ["andando"]), ep("c", ["a-fazer", "pronto"]), ep("d", ["andando"])];
    const terms = [G("b"), W("w1", "d", "t0", "x1"), G("a", { state: "finished", exit_code: 0 })];
    expect(epicosParaReconciliar(epicos, terms)).toEqual([{ id: "a", pasta: "p" }]);
    expect(epicosParaReconciliar(null, terms)).toEqual([]);
  });
});
