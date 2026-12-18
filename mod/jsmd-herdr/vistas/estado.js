// A cola da M1 entre os módulos puros e o herdr: monta a "cena" (pastas, escopo, repositórios, fila, espaços em ordem
// desenhada) a partir do `shared` e do que o herdr mantém vivo, e concentra as ações que gravam. As vistas só leem
// `cena()` e chamam as ações; nenhuma conta de regra mora numa vista.
import { agents, checking, focused, hc, home, notify, openOverlay, panes, run, shared, spaces, terminals } from "herdr";
import { argsDoRotulo, espacoDaPasta, idDeAba, ordemDosEspacos, pedidosProntos } from "../lib/espaco-do-chat.js";
import {
  desmarcarPainelNosso, espacoDoPai, filhosQueEsperam, lerFilhos, limparFilhos, marcarPainelNosso, promoverFilho, temPainel, terminalVivo, voltarAFilho,
} from "../lib/filhos.js";
import { publicar } from "../lib/publicar.js";
import { precisaConfirmar, textoDaConfirmacao } from "../lib/fechar.js";
import {
  alternarSecao, arquivar as gravarArquivada, argvDeEntrada, esquecer as esquecerArquivada, lerArquivadas,
} from "../lib/arquivadas.js";
import { reconciliarGuardados, removerGuardado, snapshotDoEspaco } from "../lib/guardados.js";
import { atribuir, caminhoDoEspaco, chaveDoEspaco, lerPastas, migrarEscopo, migrarPerfis, pastaDoEspaco, pastaInicial } from "../lib/pastas.js";
import { migrarChaves, transferirChave } from "../lib/chaves-espaco.js";
import { lerUi } from "../lib/interface.js";
import { esquecerPasta, faltaLer, lerRepos, repoDaPasta } from "../lib/repos.js";
import { leitorDeRepos } from "../lib/repos-do-mod.js";
import { aoFechar, escopoSeguindo, espacosDoEscopo, grupos, trocarEscopo } from "../lib/escopo.js";
import { lerOrdem } from "../lib/ordem.js";
import { espacoDoTerminal, reconciliar } from "../lib/fila.js";
import { lerConfiancaDoMod } from "../lib/confianca-do-mod.js";
import { candidato } from "../lib/confianca.js";
import { comRemotos } from "../lib/remoto.js";
import { registro } from "../lib/registro.js";
import { abrirExterno } from "./abrir-com.js";

export const CHAVES = {
  pastas: "jsmd-herdr.pastas", escopo: "jsmd-herdr.escopo", repos: "jsmd-herdr.repos", fila: "jsmd-herdr.fila", ui: "jsmd-herdr.ui",
  ordem: "jsmd-herdr.ordemAgentes", filhos: "jsmd-herdr.filhos", arquivadas: "jsmd-herdr.arquivadas",
};

// As chaves dos espaços que a pessoa fechou pelo mod ("Fechar o espaço"): esses não viram guardados. Estado do módulo,
// o mesmo em todas as cópias do mod (pesquisa 6.4.5); some na recarga, e aí o espaço fechado vira guardado (dá para tirar).
const fechadosExplicitos = new Set();
const PERFIS_H2F = "as-perfis";

export function lerEscopo(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const ultimo = {};
  if (r.ultimo && typeof r.ultimo === "object") for (const [k, v] of Object.entries(r.ultimo)) if (typeof v === "string") ultimo[k] = v;
  return { v: 1, escopo: typeof r.escopo === "string" ? r.escopo : null, ultimo };
}

export function lerFila(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const itens = (Array.isArray(r.itens) ? r.itens : []).filter((i) => i && typeof i.terminal === "string" && typeof i.desde === "number"
    && ["bloqueio", "erro", "pronto", "confianca"].includes(i.tipo));
  const vistos = (Array.isArray(r.vistos) ? r.vistos : []).filter((t) => typeof t === "string");
  return { v: 1, itens, vistos };
}

/**
 * Tudo o que as vistas da M1 desenham, calculado de uma vez. `info.get(idDoEspaco)` = { pasta, por, caminho, chave, repo }.
 * `lista`: os espaços do escopo na ordem desenhada (a ordem das teclas). Escopo apontando para pasta que não existe
 * mais vale "Todas".
 */
export function cena() {
  const espacos = spaces() ?? [];
  const estado = lerPastas(shared(CHAVES.pastas));
  const esc = lerEscopo(shared(CHAVES.escopo));
  const repos = lerRepos(shared(CHAVES.repos));
  const fila = lerFila(shared(CHAVES.fila));
  const ui = lerUi(shared(CHAVES.ui));
  const ordem = lerOrdem(shared(CHAVES.ordem));
  const filhos = lerFilhos(shared(CHAVES.filhos));
  const arquivadas = lerArquivadas(shared(CHAVES.arquivadas));
  const paineis = panes() ?? [];
  const casa = home();
  const info = new Map();
  for (const s of espacos) {
    // A casa só vale para esta máquina; espaço remoto sem pasta nem terminal não casa com regra de caminho.
    const caminho = caminhoDoEspaco(s, paineis, s.machine ? null : casa);
    const repo = caminho ? repoDaPasta(repos, s.machine ?? null, caminho) : null;
    info.set(s.id, { ...pastaDoEspaco(estado, s, { caminho, repo }), caminho, chave: chaveDoEspaco(s), repo });
  }
  const pastaDe = (s) => info.get(s?.id)?.pasta ?? null;
  const gs = grupos(estado, espacos, pastaDe);
  const escopo = esc.escopo && estado.pastas.some((p) => p.id === esc.escopo) ? esc.escopo : null;
  const lista = espacosDoEscopo(gs, escopo);
  const ativo = espacos.find((s) => s.active) ?? null;
  return { estado, esc: { ...esc, escopo }, repos, fila, ui, ordem, filhos, arquivadas, espacos, info, pastaDe, grupos: gs, escopo, lista, ativo };
}

/** Grava `jsmd-herdr.arquivadas` (só por aqui). */
export function mudarArquivadas(f) {
  publicar(CHAVES.arquivadas, f(lerArquivadas(shared(CHAVES.arquivadas))));
}

/** Marca que a pessoa fechou este espaço pelo mod: some de vez, sem virar guardado. */
export function marcarFechamentoEspaco(chave) {
  if (chave) fechadosExplicitos.add(chave);
}

/**
 * Compara o desenho anterior desta cópia com os espaços de agora e publica `guardados` se mudou.
 * Devolve os snapshots do desenho atual para a próxima rodada.
 */
export function sincronizarGuardados(c, anterior) {
  const chavesVivas = new Set();
  for (const s of c.espacos) {
    const ch = c.info.get(s.id)?.chave;
    if (ch) chavesVivas.add(ch);
  }
  const antes = c.estado.guardados ?? [];
  const depois = reconciliarGuardados(antes, anterior, chavesVivas, fechadosExplicitos);
  if (depois !== antes) mudarPastas((e) => ({ ...e, guardados: depois }));
  for (const ch of [...fechadosExplicitos]) {
    if (!anterior.some((a) => a?.chave === ch) && !antes.some((g) => g.chave === ch)) fechadosExplicitos.delete(ch);
  }
  return c.espacos.map((s) => snapshotDoEspaco(s, c.info.get(s.id))).filter(Boolean);
}

// Guardados reabertos pelo mod, à espera do espaço novo (que nasce com outro id): quando ele aparece, `manterChaves`
// passa para a chave dele o que estava na do guardado. Fica no módulo (um só para todas as cópias); vale 10 s.
let reaberturas = [];
const semBarraFinal = (c) => (typeof c === "string" ? c.replace(/\/+$/, "") || "/" : null);

/** Reabre um espaço guardado com o nome, a pasta e a máquina de antes; a linha de guardado sai. */
export function reabrirEspacoGuardado(g, agora = Date.now()) {
  // O nome também casa (o `space.new` leva `name: g.nome`): um `+` aberto na mesma pasta nesses 10 s não leva os dados.
  // Guardado sem nome casa só por pasta e máquina.
  const nome = typeof g.nome === "string" && g.nome !== "" ? g.nome : null;
  reaberturas.push({ de: g.chave, ids: new Set((spaces() ?? []).map((s) => s.id)), pasta: semBarraFinal(g.pasta), maquina: g.maquina ?? null, nome, ate: agora + 10_000 });
  run("space.new", { name: g.nome, folder: g.pasta ?? undefined, machine: g.maquina ?? undefined });
  mudarPastas((e) => removerGuardado(e, g.chave));
}

/**
 * Chamado pelo `topo` a cada desenho: a chave do espaço é o id (B2 da issue #1). Converte o que foi gravado pela
 * pasta, poda ids mortos e passa ao espaço reaberto o que era do guardado (`lib/chaves-espaco.js`). Só publica o que
 * mudou.
 */
export function manterChaves(c, agora = Date.now()) {
  if (checking()) return;
  reaberturas = reaberturas.filter((r) => agora <= r.ate);
  const antes = {
    pastas: lerPastas(shared(CHAVES.pastas)),
    ordem: lerOrdem(shared(CHAVES.ordem)),
    escopo: lerEscopo(shared(CHAVES.escopo)),
    arquivadas: lerArquivadas(shared(CHAVES.arquivadas)),
  };
  let e = antes;
  for (const r of [...reaberturas]) {
    const novo = c.espacos.find((s) => !r.ids.has(s.id) && semBarraFinal(s.folder) === r.pasta && (s.machine ?? null) === r.maquina
      && (r.nome === null || s.name === r.nome));
    if (!novo) continue;
    e = transferirChave(e, r.de, chaveDoEspaco(novo));
    reaberturas = reaberturas.filter((x) => x !== r);
  }
  const ags = agents() ?? [];
  e = migrarChaves(e, c.espacos, { agentes: ags.length ? ags : null, protegidas: new Set(reaberturas.map((r) => r.de)) });
  if (e.pastas !== antes.pastas) publicar(CHAVES.pastas, e.pastas);
  if (e.ordem !== antes.ordem) publicar(CHAVES.ordem, e.ordem);
  if (e.escopo !== antes.escopo) publicar(CHAVES.escopo, e.escopo);
  if (e.arquivadas !== antes.arquivadas) publicar(CHAVES.arquivadas, e.arquivadas);
}

/** Retoma uma sessão arquivada numa aba nova do espaço (ou num espaço novo) e a tira das arquivadas. */
export function retomarArquivada(entrada, { espacoId, chaveEspaco, guardado }) {
  const argv = argvDeEntrada(entrada);
  if (!argv) return;
  mudarArquivadas((e) => esquecerArquivada(e, chaveEspaco, entrada.id));
  // Sem a pasta guardada, a do espaço: o `tab.new` sem `folder` usaria a do terminal em foco, que pode ser de outro
  // contexto (HERDR-120).
  if (espacoId) run("tab.new", { space: espacoId, folder: entrada.pasta ?? cena().info.get(espacoId)?.caminho ?? undefined, argv });
  else if (guardado) run("space.new", { name: guardado.nome, folder: guardado.pasta ?? undefined, machine: guardado.maquina ?? undefined, argv });
  else run("space.new", { folder: entrada.pasta ?? undefined, argv });
}

/** Põe a sessão em Arquivadas do espaço (antes de encerrar o terminal). */
export function gravarSessaoArquivada(chaveEspaco, dados, agora = Date.now()) {
  mudarArquivadas((e) => gravarArquivada(e, chaveEspaco, dados, agora));
}

/** Uma aba guardada volta às listas e à frente. */
export function restaurarAbaGuardada(tabId) {
  run("tab.unsettle", { id: tabId });
  run("tab.select", { id: tabId });
}

/** Recolhe ou expande "Arquivadas" ou "Guardadas" de um espaço. */
export function alternarSubsecaoEspaco(chave, qual) {
  mudarArquivadas((e) => alternarSecao(e, chave, qual));
}


/**
 * Fecha o alvo (`{ terminal }`, `{ tab }`, `{ space }`) com `acao`; com agente trabalhando ou esperando, pergunta antes
 * (a vista `confirmar`), como o × da aba e do agente.
 */
export function fecharComPergunta(alvo, acao, args, nome) {
  const ags = agents() ?? [];
  if (!precisaConfirmar(ags, alvo)) return run(acao, args);
  openOverlay({
    mod: "jsmd-herdr", kind: "dialog", width: 380, height: 160,
    props: { view: "confirmar", acao, args: alvo.terminal ? args : { ...args, confirmed: true }, texto: textoDaConfirmacao(ags, alvo, nome) },
  });
}

/** Grava `jsmd-herdr.ui` (só por aqui). */
export function mudarUi(f) {
  publicar(CHAVES.ui, f(lerUi(shared(CHAVES.ui))));
}

/** Grava `jsmd-herdr.ordemAgentes` (só por aqui). */
export function mudarOrdem(f) {
  publicar(CHAVES.ordem, f(lerOrdem(shared(CHAVES.ordem))));
}

/** Grava `jsmd-herdr.filhos` (só por aqui); endereços mortos saem na gravação. */
export function mudarFilhos(f) {
  const vivos = new Set((terminals() ?? []).filter(terminalVivo).map((t) => t.address));
  publicar(CHAVES.filhos, f(limparFilhos(lerFilhos(shared(CHAVES.filhos)), vivos)));
}

/** Vai a um chat filho: o que tem painel ganha o foco; o que roda em segundo plano é espiado. */
export function focarFilho(terminal) {
  if (temPainel(terminal, panes() ?? [])) focarTerminal(terminal);
  else run("terminal.peek", { terminal });
}

/**
 * Promove um filho a chat principal. Quem roda sem painel ganha uma aba NO ESPAÇO DO PAI (`espacoDoPai`; antes era o
 * `terminal.keep`, que a punha no espaço à frente: HERDR-115), e fica anotado que o painel é nosso: é o que o "Voltar a
 * chat filho" devolve ao segundo plano. Sem espaço do pai, ou se a aba não vier, o filho segue sob o pai, marcado como
 * promovido, e dá para desfazer dali. `cx`: o do clique, quando há (a mudança espera o `hc`); sem ele (o menu, que
 * fecha antes), a promessa corre solta e o pedido de nome já ficou registrado.
 */
export function promoverChatFilho(terminal, cx = null) {
  const terms = terminals() ?? [];
  const semPainel = !temPainel(terminal, panes() ?? []);
  const espaco = semPainel ? espacoDoPai(terms, agents() ?? [], lerFilhos(shared(CHAVES.filhos)), terminal) : null;
  mudarFilhos((e) => (semPainel ? marcarPainelNosso(promoverFilho(e, terminal), terminal) : promoverFilho(e, terminal)));
  if (!espaco) return;
  const t = terms.find((x) => x?.address === terminal);
  const mover = async () => {
    const r = await moverParaEspaco(terminal, espaco, { nome: t?.name || null });
    if (!r.ok) notify({ title: "Promover a chat principal", body: r.erro, level: "error" });
  };
  if (cx) cx.spawn(mover);
  else mover();
}

/** Desfaz a promoção. O painel que nós pedimos volta ao segundo plano (`terminal.park`); o que já existia fica. */
export function voltarChatFilho(terminal) {
  const nosso = lerFilhos(shared(CHAVES.filhos)).comPainelNosso.includes(terminal);
  mudarFilhos((e) => desmarcarPainelNosso(voltarAFilho(e, terminal), terminal));
  if (nosso && temPainel(terminal, panes() ?? [])) run("terminal.park", { terminal });
}

/**
 * Onde as janelas do painel direito (Arquivos, Git, Branches, Worktrees) olham: o `cwd` do terminal em foco, se ele é
 * do espaço à frente; senão o `cwd` do primeiro painel com terminal da aba ativa; senão a pasta do espaço
 * (`info.caminho`). `{ cwd, maquina, espaco }`; sem espaço à frente, `cwd` null.
 */
export function lugarDoPainel(c = cena()) {
  const s = c.ativo;
  if (!s) return { cwd: null, maquina: null, espaco: null };
  const f = focused();
  let cwd = f && f.space === s.id && typeof f.cwd === "string" && f.cwd !== "" ? f.cwd : null;
  if (!cwd) {
    const aba = (s.tabs ?? []).find((t) => t?.active)?.id;
    const p = aba ? (panes() ?? []).find((x) => x && x.tab === aba && x.terminal && typeof x.cwd === "string" && x.cwd !== "") : null;
    cwd = p ? p.cwd : null;
  }
  return { cwd: cwd ?? c.info.get(s.id)?.caminho ?? null, maquina: s.machine ?? null, espaco: s.id };
}

/** Lê o repositório do lugar do painel (o cache `jsmd-herdr.repos` é por pasta e o terminal pode estar fora da pasta do espaço). */
export function pedirRepoDoLugar(c, lugar) {
  if (checking() || !lugar.cwd || !faltaLer(c.repos, lugar.maquina, lugar.cwd)) return;
  leitorDeRepos.pedir(lugar.maquina, lugar.cwd);
}

/** O nome do escopo para pessoa: "Todas" ou o nome da pasta. */
export const nomeDoEscopo = (c) => (c.escopo ? c.estado.pastas.find((p) => p.id === c.escopo)?.nome ?? "Todas" : "Todas");

/**
 * Pede ao leitor único o repositório das pastas de espaço ainda não lidas, haja regra por repositório ou não (a barra
 * agrupa worktrees sob o repositório, que precisa ser conhecido). Lê uma vez por pasta nova, com o cache de sempre:
 * parada, nenhum `git`. Chamado no `render` (o evento é o espaço novo ou a pasta do terminal mudar).
 */
export function pedirRepos(c) {
  if (checking()) return;
  for (const s of c.espacos) {
    const caminho = c.info.get(s.id)?.caminho;
    if (caminho && faltaLer(c.repos, s.machine ?? null, caminho)) leitorDeRepos.pedir(s.machine ?? null, caminho);
  }
}

/** "Reler repositório" (o clique no menu do espaço): esquece a leitura da pasta do espaço no cache e pede outra. */
export function relerRepoDoEspaco(idDoEspaco) {
  const c = cena();
  const s = c.espacos.find((x) => x.id === idDoEspaco);
  const caminho = c.info.get(idDoEspaco)?.caminho;
  if (checking() || !s || !caminho) return;
  mudarRepos((r) => esquecerPasta(r, s.machine ?? null, caminho));
  pedirRepoDoEspaco(cena(), idDoEspaco);
}

/** Lê o repositório de um espaço só, ao criar uma regra por repositório a partir dele (o evento é o clique). */
export function pedirRepoDoEspaco(c, idDoEspaco) {
  const s = c.espacos.find((x) => x.id === idDoEspaco);
  const caminho = c.info.get(idDoEspaco)?.caminho;
  if (checking() || !s || !caminho || !faltaLer(c.repos, s.machine ?? null, caminho)) return;
  leitorDeRepos.pedir(s.machine ?? null, caminho);
}

/**
 * A fila "Precisa de você" com o que o herdr diz agora e os codex achados no diálogo de confiança (D77). Publica só se
 * mudou.
 */
export function reconciliarFila(agora = Date.now()) {
  const antes = lerFila(shared(CHAVES.fila));
  const paineis = panes() ?? [];
  const espacos = spaces() ?? [];
  const terms = terminals() ?? [];
  // Só quem AINDA é um codex na subida: o `shared` pode trazer um item velho (a cópia `aviso`, com a janela minimizada,
  // reconcilia sem o `topo`, que é quem limpa e publica). Filtra aqui, sem publicar.
  const naSubida = new Set(terms.filter((t) => candidato(t)).map((t) => t.address));
  const confianca = Object.entries(lerConfiancaDoMod().terminais)
    .filter(([terminal]) => naSubida.has(terminal))
    .map(([terminal, e]) => ({
      terminal, espaco: espacoDoTerminal(terminal, paineis, espacos), desde: e.desde,
      pasta: terms.find((t) => t.address === terminal)?.labels?.["jsmd-herdr.pasta"] ?? null,
    }));
  // O filho em segundo plano que espera a pessoa não vem em `agents()`: entra aqui, no espaço do pai.
  const ags = agents() ?? [];
  const agentes = ags.concat(filhosQueEsperam(terms, ags, lerFilhos(shared(CHAVES.filhos))));
  const depois = reconciliar(antes, { agentes, terminais: terms, focado: focused(), agora, confianca });
  if (depois !== antes) publicar(CHAVES.fila, depois);
  return depois;
}

/**
 * Os agentes e, a mais, quem está num painel parado no diálogo de confiança e o herdr ainda não vê como agente (o
 * codex, D77): a fonte é o item da fila (a mesma da "Precisa de você"), então a pílula da aba e a linha da barra marcam
 * como a fila marca. A entrada a mais traz `confianca: true` e o que o painel e o terminal dizem (programa, nome).
 * Junta também o Remote Control (`claude rc`), que nunca informa estado: entrada com `remoto: true` (lib/remoto.js).
 */
export function agentesComConfianca(agentes, itens, paineis, terms) {
  const ja = new Set((agentes ?? []).map((a) => a.address));
  const extras = [];
  for (const i of itens ?? []) {
    if (i?.tipo !== "confianca" || !i.espaco || ja.has(i.terminal)) continue;
    const p = (paineis ?? []).find((x) => x?.terminal === i.terminal);
    if (!p) continue;
    const t = (terms ?? []).find((x) => x?.address === i.terminal);
    extras.push({ address: i.terminal, space: i.espaco, tab: p.tab, program: t?.program ?? p.program ?? null, name: t?.name ?? null, title: p.title ?? null, status: null, confianca: true });
  }
  const comConfianca = extras.length ? [...(agentes ?? []), ...extras] : agentes ?? [];
  // O Remote Control (claude rc) também não é agente para o herdr, mas tem linha na barra (lib/remoto.js).
  return comRemotos(comConfianca, terms, paineis, spaces() ?? []);
}

/** Foca um terminal onde ele estiver: agente por `agent.focus`, os outros por `pane.focus`. */
export function focarTerminal(terminal) {
  const agente = (agents() ?? []).some((a) => a.address === terminal);
  run(agente ? "agent.focus" : "pane.focus", { terminal });
}

/** O espaço desta máquina da pasta `pasta` (id), o ativo primeiro, ou null (`lib/espaco-do-chat.js`). */
export function espacoDaPastaNaCena(pasta, c = cena()) {
  return espacoDaPasta({ pasta, espacos: c.espacos, info: c.info });
}

// As abas que `moverParaEspaco` pediu e ainda não apareceram: aba → { terminal, nome, focar, desde }. É do módulo
// (comum às cópias): a cópia que desenha quando o painel aparece cumpre o pedido (`cumprirPedidosDeAba`).
const pedidosDeAba = new Map();
const PRAZO_DO_PEDIDO_MS = 60_000;

/**
 * Põe o terminal numa aba nova do espaço `espaco` pelos rótulos `herdr.space`/`herdr.tab` (pesquisa 6.29): com painel,
 * `terminal.park` antes (só o rótulo não move). O foco fica onde está; com `focar`, vai ao terminal quando a aba
 * aparecer, e `nome` vira o nome da aba (ela nasce com o número). Chame dentro de uma tarefa (`cx.spawn`).
 * Devolve `{ ok: true, aba }` ou `{ ok: false, erro }`.
 * @param {string} terminal @param {string | null | undefined} espaco
 * @param {{ nome?: string | null, focar?: boolean }} [opcoes]
 * @returns {Promise<{ ok: true, aba: string } | { ok: false, erro: string }>}
 */
export async function moverParaEspaco(terminal, espaco, { nome = null, focar = false } = {}) {
  if (!terminal || !espaco) return { ok: false, erro: "Sem terminal ou sem espaço para onde mover" };
  const aba = idDeAba(Date.now(), Math.random().toString(36).slice(2, 6));
  if (temPainel(terminal, panes() ?? [])) run("terminal.park", { terminal });
  // O pedido vai antes do `hc`: se a cópia que chamou some no meio (o menu que fecha, a recarga que larga a tarefa), o
  // rótulo já saiu e a barra ainda dá o nome e o foco quando a aba aparecer.
  pedidosDeAba.set(aba, { terminal, nome, focar, desde: Date.now() });
  const r = await hc(argsDoRotulo(terminal, espaco, aba)).catch((e) => ({ code: 127, stdout: "", stderr: String(e?.message ?? e) }));
  if (r.code === 0) return { ok: true, aba };
  pedidosDeAba.delete(aba);
  return { ok: false, erro: `Não deu para mover ${nome ?? terminal}: ${(r.stderr || r.stdout || `hc label saiu com ${r.code}`).trim()}` };
}

/** Dá o nome (e o foco, se pedido) às abas pedidas por `moverParaEspaco` que já apareceram. Chame no `render`. */
export function cumprirPedidosDeAba(agora = Date.now()) {
  if (!pedidosDeAba.size) return;
  const { prontos, vencidos } = pedidosProntos(pedidosDeAba, panes() ?? [], agora, PRAZO_DO_PEDIDO_MS);
  for (const p of prontos) {
    pedidosDeAba.delete(p.aba);
    if (p.nome) run("tab.rename", { id: p.aba, name: p.nome });
    if (p.focar) focarTerminal(p.terminal);
  }
  for (const aba of vencidos) pedidosDeAba.delete(aba);
}

/** Aplica uma edição de `lib/pastas.js` ao estado atual e publica. Devolve a mensagem de erro, ou null. */
export function mudarPastas(f) {
  try {
    publicar(CHAVES.pastas, f(lerPastas(shared(CHAVES.pastas))));
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function mudarRepos(f) {
  publicar(CHAVES.repos, f(lerRepos(shared(CHAVES.repos))));
}

/** Foca outro escopo (null: "Todas") e mostra o espaço certo dele: o último ativo nele, senão o primeiro. */
export function irParaEscopo(novo) {
  const c = cena();
  const alvo = novo && c.estado.pastas.some((p) => p.id === novo) ? novo : null;
  const { estado, selecionar } = trocarEscopo(c.esc, alvo, espacosDoEscopo(c.grupos, alvo), c.ativo, chaveDoEspaco);
  publicar(CHAVES.escopo, estado);
  if (selecionar) run("space.select", { id: selecionar });
}

/** Migração dos perfis da H2f, uma vez: só quando há `as-perfis` e a marca ainda não está. Não altera a origem. */
export function migrarSePreciso() {
  if (checking()) return;
  const perfis = shared(PERFIS_H2F);
  if (!perfis) return;
  const estado = lerPastas(shared(CHAVES.pastas));
  const novo = migrarPerfis(estado, perfis);
  if (novo === estado) return;
  if (shared(CHAVES.escopo) === undefined) publicar(CHAVES.escopo, migrarEscopo(perfis));
  publicar(CHAVES.pastas, novo);
}

/**
 * O que o `topo` faz a cada desenho para o escopo continuar coerente: fechar o espaço da frente leva ao de cima
 * (na ordem desenhada de antes) e, se você foi por fora a um espaço de outro escopo, o escopo o segue. `memoria` é
 * da cópia: `{ lista, ativo }` do desenho anterior.
 */
export function manterEscopo(c, memoria) {
  const ids = c.espacos.map((s) => s.id);
  const primeiro = !memoria.lista;
  const ativoAntes = memoria.ativo;
  const fechou = primeiro ? null : aoFechar(memoria.lista, ids, memoria.ativo);
  memoria.lista = c.lista;
  memoria.ativo = c.ativo?.id ?? null;
  if (fechou) {
    run("space.select", { id: fechou });
    memoria.ativo = fechou;
    return;
  }
  // O escopo só segue um espaço ativo que MUDOU: comparar a cada desenho desfaria o foco numa pasta vazia e a troca
  // de escopo que publicou antes de o `space.select` chegar.
  if (!c.ativo || primeiro || ativoAntes === c.ativo.id) return;
  const seguido = escopoSeguindo(c.esc, c.ativo, c.pastaDe(c.ativo));
  if (seguido !== c.esc) publicar(CHAVES.escopo, seguido);
}

// --- espaço novo (o `+` da pasta, o `+` do topo e o ctrl-shift-n do layout) ---

// O pedido em curso: o espaço novo aparece num desenho seguinte, e é aí que ele vai para a pasta e para baixo do atual.
// Fica no módulo (um só para todas as cópias); vale 10 s.
let pedidoDeEspaco = null;

/**
 * Abre um espaço novo sem perguntar nada. `idPasta`: a pasta onde ele nasce (undefined = a do escopo, senão a do
 * espaço à frente; null = fora de pasta). A pasta (folder) vem de `pastaInicial`.
 * @param {string | null} [idPasta]
 * @param {number} [agora]
 */
export function novoEspaco(idPasta = undefined, agora = Date.now()) {
  const c = cena();
  const alvo = idPasta !== undefined ? idPasta : c.escopo ?? (c.ativo ? c.pastaDe(c.ativo) : null);
  const pasta = alvo ? c.estado.pastas.find((p) => p.id === alvo) ?? null : null;
  const f = focused();
  const espacoFocado = c.espacos.find((s) => s.id === f?.space) ?? c.ativo;
  const lembrado = c.esc.ultimo[alvo ?? "*"];
  const daPasta = c.espacos.filter((s) => c.pastaDe(s) === (alvo ?? null));
  const doLembrado = daPasta.find((s) => c.info.get(s.id)?.chave === lembrado) ?? daPasta[0];
  const folder = pastaInicial({
    pasta,
    cwdFocado: f?.cwd ?? null,
    focadoNaPasta: Boolean(espacoFocado) && c.pastaDe(espacoFocado) === (alvo ?? null),
    caminhoLembrado: doLembrado ? c.info.get(doLembrado.id)?.caminho ?? null : null,
    casa: home(),
  });
  pedirEspaco(c, alvo ?? null, folder, agora);
}

/**
 * Abre um espaço novo em `folder` dentro da pasta `idPasta`.
 * @param {string} idPasta
 * @param {string} folder
 * @param {number} [agora]
 */
export function novoEspacoEm(idPasta, folder, agora = Date.now()) {
  pedirEspaco(cena(), idPasta, folder, agora);
}

function pedirEspaco(c, pasta, folder, agora) {
  pedidoDeEspaco = { ids: new Set(c.espacos.map((s) => s.id)), pasta, depoisDe: c.ativo?.id ?? null, ate: agora + 10_000 };
  run("space.new", { folder });
}

/** Chamado pelo `topo` a cada desenho: o espaço pedido apareceu? Põe na pasta pedida e logo abaixo do que estava à frente. */
export function assentarEspacoNovo(c, agora = Date.now()) {
  const p = pedidoDeEspaco;
  if (!p) return;
  if (agora > p.ate) return void (pedidoDeEspaco = null);
  const novo = c.espacos.find((s) => !p.ids.has(s.id));
  if (!novo) return;
  pedidoDeEspaco = null;
  const chave = c.info.get(novo.id)?.chave;
  if (p.pasta && chave && c.pastaDe(novo) !== p.pasta) mudarPastas((e) => atribuir(e, chave, p.pasta));
  const ref = c.espacos.find((s) => s.id === p.depoisDe);
  if (ref && (ref.machine ?? null) === (novo.machine ?? null) && novo.index !== ref.index + 1) {
    run("space.move", { id: novo.id, index: ref.index + 1 });
  }
}

// --- janelas do mod (overlays) ---

/** A área de configurações (diálogo), aberta numa seção. */
export const abrirConfiguracoes = (secao = null) =>
  openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 880, height: 600, props: { view: "config", ...(secao ? { secao } : {}) } });
/** Criar (id null) ou editar uma pasta. */
export const abrirDialogoDaPasta = (id = null) =>
  openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 420, height: 480, props: { view: "pasta", pasta: id } });
/** O menu do `+` ao lado do escopo na barra: Nova pasta ou Novo espaço (ajustes de 2026-12-05). */
export const abrirMenuCriar = () =>
  openOverlay({ mod: "jsmd-herdr", kind: "popup", width: 220, height: 88, props: { view: "pasta", modo: "criar" } });
/** O menu do botão direito de uma linha de agente: ir, copiar o ID e arquivar a sessão, guardar a aba, fechar. */
export const abrirMenuDoAgente = ({ address, nome, tab, espaco, folder, machine, programa, estado, remoto = false }) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 240, height: remoto ? 200 : 260,
    props: { view: "pasta", modo: "agente", agente: { address, nome, tab, espaco, folder, machine, programa, estado, ...(remoto ? { remoto: true } : {}) } },
  });

/** O menu do botão direito de uma aba do topo. */
export const abrirMenuDaAba = ({ id, nome, espaco, folder, machine, settled }) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 240, height: 230,
    props: { view: "pasta", modo: "aba", aba: { id, nome, espaco, folder, machine, settled: Boolean(settled) } },
  });

/** O menu do botão direito de uma sessão arquivada: retomar ou esquecer. */
export const abrirMenuArquivada = ({ entrada, chaveEspaco, espacoId, nomeEspaco }) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 240, height: 88,
    props: { view: "pasta", modo: "arquivada", arquivada: { entrada, chaveEspaco, espacoId, nomeEspaco } },
  });

/** O menu de um espaço (botão direito), junto do ponteiro. */
export const abrirMenuDoEspaco = (s, { dobrado = false, podeDobrar = false } = {}) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 260, height: 420,
    props: { view: "pasta", modo: "espaco", espaco: { id: s.id, name: s.name, folder: s.folder, machine: s.machine ?? null }, dobrado, podeDobrar },
  });

/** O menu de um chat filho (botão direito na linha dele, sob o pai ou já promovido). */
export const abrirMenuDoFilho = ({ address, nome, nomePai, promovido }) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 280, height: 124,
    props: { view: "pasta", modo: "filho", filho: { address, nome }, nomePai, promovido: Boolean(promovido) },
  });

/**
 * O menu "Mover para o espaço…" de um chat (a linha do gestor e do planejador em Épicos, HERDR-115, decisão 12: a
 * plataforma não arrasta entre vistas). `pasta`: o id da pasta do épico (os espaços dela vêm primeiro).
 */
export function abrirMenuMoverChat({ terminal, nome, pasta = null }) {
  const atual = (agents() ?? []).find((a) => a.address === terminal)?.space ?? null;
  const n = ordemDosEspacos({ pasta, espacos: spaces() ?? [], info: cena().info, atual }).length;
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 280, height: Math.min(360, 56 + Math.max(1, n) * 30),
    props: { view: "pasta", modo: "mover-chat", chat: { terminal, nome: nome ?? null, pasta, atual } },
  });
}

/**
 * Muda o chat de espaço sem `cx` (o menu fecha antes de agir): a promessa corre solta, o pedido de nome já ficou
 * registrado em `moverParaEspaco` e a falha vira aviso.
 */
export function moverChatSemEsperar(terminal, espaco, nome) {
  moverParaEspaco(terminal, espaco, { nome }).then((r) => {
    if (!r.ok) notify({ title: "Mover para o espaço", body: r.erro, level: "error" });
  });
}

/** Menu do pai com filhos: recolher ou expandir. */
export const abrirMenuFilhosDoPai = ({ address, n, dobrado, nome, tab = null }) =>
  openOverlay({
    mod: "jsmd-herdr", kind: "popup", width: 280, height: tab ? 120 : 56,
    props: { view: "pasta", modo: "filhos-pai", pai: { address, nome, n, tab }, dobrado: Boolean(dobrado) },
  });

/** O diálogo do mod para o nome do painel de um agente que divide a aba (o herdr só pergunta o nome da aba). */
export const abrirDialogoNomeDoPainel = ({ pane, nome }) =>
  openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 380, height: 150, props: { view: "pasta", modo: "nome-painel", painel: { pane, nome } } });

// --- editor (o mod `jsmd-herdr-editor`, contrato em mod/jsmd-herdr-editor/README.md) ---

/** O editor é um plugin de pasta própria que o gerenciador instala (MP-b): o índice dos plugins diz se ele está na casa. */
export const editorInstalado = () => registro().mods.includes("jsmd-herdr-editor");
/** Sem o editor, um arquivo de outra máquina não tem onde abrir. */
export const SEM_EDITOR_REMOTO = "Arquivo de outra máquina: sem o editor (plugin, em Configurações › Plugins), não dá para abrir daqui.";

/**
 * Abre um arquivo no editor: sem o editor instalado, no editor externo padrão (Q5); com ele, no editor que já está
 * aberto no espaço à frente (pelo pedido em `shared`, que ele atende
 * no próximo desenho, e a seleção da aba dele), ou numa aba nova do editor nesse espaço.
 * @param {{ caminho: string, linha?: number | null, maquina?: string | null }} alvo
 * @param {number} [agora]
 * @returns {{ erro: string } | null}
 */
export function abrirNoEditor({ caminho, linha = null, maquina = null }, agora = Date.now()) {
  if (!editorInstalado()) {
    // O editor externo é desta máquina: um arquivo de outra não abre (o motivo volta para a vista mostrar).
    if (maquina) return { erro: SEM_EDITOR_REMOTO };
    abrirExterno({ caminho, linha }, "padrao").then((r) => r.erro && notify({ title: "Abrir no editor externo", body: r.erro, level: "error" }));
    return null;
  }
  const espaco = (spaces() ?? []).find((s) => s.active) ?? null;
  const abas = new Set((espaco?.tabs ?? []).map((t) => t.id));
  const editor = (panes() ?? []).find((p) => p.mod === "jsmd-herdr-editor" && abas.has(p.tab));
  if (editor) {
    publicar("jsmd-herdr-editor.pedido", { tab: editor.tab, caminho, linha, coluna: null, maquina, em: agora });
    run("tab.select", { id: editor.tab });
    return null;
  }
  const id = `ed-${agora.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  run("tab.new", { mod: "jsmd-herdr-editor", name: caminho.split("/").filter(Boolean).pop() || caminho, ...(espaco ? { space: espaco.id } : {}), props: { id, caminho, ...(linha ? { linha } : {}), maquina } });
  return null;
}

/**
 * A fila "Precisa de você" do escopo (D73): com uma pasta em foco, só os itens dos espaços dela; em "Todas", tudo. O que
 * espera nas outras pastas aparece no contador do topo.
 */
export function filaDoEscopo(c) {
  if (!c.escopo) return c.fila.itens;
  return c.fila.itens.filter((i) => pastaDoItem(c, i) === c.escopo);
}

/**
 * A pasta de um item da fila: a do espaço dele; sem espaço (um trabalhador do gestor em segundo plano), a do épico que
 * o item leva (o rótulo `jsmd-herdr.pasta` do terminal, `reconciliarFila`). Fora de pasta: null.
 */
export function pastaDoItem(c, item) {
  if (item?.espaco) return c.info.get(item.espaco)?.pasta ?? null;
  return typeof item?.pasta === "string" ? item.pasta : null;
}

/** A captura rápida da Entrada (D75): um diálogo pequeno, para a pasta em foco. */
export const abrirCaptura = () =>
  openOverlay({ mod: "jsmd-herdr", kind: "dialog", width: 480, height: 220, props: { view: "capturar" } });
