// Cópia de mod/jsmd-herdr/lib/arvore.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// A árvore da barra lateral: o nome e o estado NOSSO de cada aba e agente, o estado mais urgente de uma pasta e os
// worktrees sob o espaço principal do repositório. Puro: as vistas passam o que leram do herdr e da cena. O nome e o
// estado de uma aba são os mesmos na barra, no topo e na visão geral: todas usam `nomeDaAba` e `estadoDaAba`.

import { tituloUtil } from "./nome.js";

const OCUPADO = new Set(["working", "blocked"]);

/** A pasta do painel de um agente (o `cwd` vem em `panes()`, não em `agents()`). */
const pastaDoAgente = (agente, paineis = []) =>
  (paineis ?? []).find((p) => p && (p.terminal === agente?.address || (agente?.pane && p.pane === agente.pane)))?.cwd ?? null;

/** O agente que fala pela aba: o que trabalha ou espera, senão o primeiro. */
export const agenteDaAba = (aba, agentes = []) => {
  const dela = (agentes ?? []).filter((a) => a?.tab === aba?.id);
  return dela.find((a) => OCUPADO.has(a.status)) ?? dela[0] ?? null;
};

/** O painel de terminal que fala pela aba: o focado, senão o primeiro. */
export const painelDaAba = (aba, paineis = []) => {
  const dela = (paineis ?? []).filter((p) => p?.tab === aba?.id && p.terminal);
  return dela.find((p) => p.focused) ?? dela[0] ?? null;
};

/**
 * O nome de uma aba para pessoa, nunca só o número: o nome dado a ela; senão o do painel do agente (`pane_name`);
 * depois o título da sessão do agente ou do painel focado, o nome do programa, o título do mod ou "Terminal".
 * `agentes` e `paineis` vêm de `agents()` e `panes()` (podem vir só os da aba).
 */
export function nomeDaAba(aba, paineis = [], agentes = []) {
  if (aba?.named && aba.name) return aba.name;
  const agente = agenteDaAba(aba, agentes);
  if (agente?.pane_name) return agente.pane_name;
  if (agente?.remoto) return "Remote Control"; // o título do terminal é o do bash: o claude rc não põe título
  const painel = painelDaAba(aba, paineis);
  const titulo = tituloUtil(agente?.title, agente?.program, pastaDoAgente(agente, paineis))
    ?? tituloUtil(painel?.title, painel?.program, painel?.cwd);
  if (titulo) return titulo;
  const programa = agente?.program?.name || painel?.program?.name;
  if (programa) return programa;
  const doMod = (paineis ?? []).find((p) => p?.tab === aba?.id && !p.terminal && p.title);
  return doMod ? doMod.title : "Terminal";
}

/**
 * O nome da linha de um agente (barra, "Precisa de você"): o da aba dele. Com vários na mesma aba, o painel nomeado
 * ou o título do próprio agente distingue cada sessão.
 * `abas`: as do espaço do agente; `agentes`: todos (para contar os da aba).
 */
export function nomeDoAgente(agente, abas = [], paineis = [], agentes = []) {
  const aba = (abas ?? []).find((x) => x?.id === agente?.tab) ?? { id: agente?.tab };
  const vizinhos = (agentes ?? []).filter((a) => a?.tab === agente?.tab).length;
  if (vizinhos > 1) {
    // O que sobra é o nome da aba contado só com ele: nunca o título da sessão do vizinho.
    return agente?.pane_name || tituloUtil(agente?.title, agente?.program, pastaDoAgente(agente, paineis))
      || nomeDaAba(aba, paineis, [agente]);
  }
  return nomeDaAba(aba, paineis, [agente]);
}

/** O estado NOSSO de uma aba: o mais urgente dos agentes dela (`estadoNosso` de cada um, pelo item da fila). */
export function estadoDaAba(aba, agentes = [], itemDe = new Map()) {
  const dela = (agentes ?? []).filter((a) => a?.tab === aba?.id);
  return maisUrgente(dela.map((a) => estadoNosso(itemDe.get(a.address), a)));
}

/**
 * O estado NOSSO de um agente: o item da fila manda (bloqueio, erro e confiança = "blocked", pronto = "done"); sem item,
 * "working" se trabalha, senão null (parado). O `done` do herdr não serve: fica `done` depois de visto.
 */
export function estadoNosso(item, agente) {
  if (item?.tipo === "bloqueio" || item?.tipo === "erro" || item?.tipo === "confianca") return "blocked";
  if (item?.tipo === "pronto") return "done";
  return agente?.status === "working" ? "working" : null;
}

const URGENCIA = ["blocked", "done", "working"];

/** O mais urgente de uma lista de estados (blocked > done > working), ou null. */
export function maisUrgente(estados) {
  const lista = [...(estados ?? [])];
  return URGENCIA.find((u) => lista.includes(u)) ?? null;
}

const semBarra = (c) => String(c ?? "").replace(/\/+$/, "");

/** O checkout principal tem o `.git` (o `comum`) dentro do próprio topo; um worktree ligado não. */
export const ehPrincipal = (topo, comum) => Boolean(topo) && Boolean(comum) && semBarra(comum) === `${semBarra(topo)}/.git`;

/**
 * Os espaços de um grupo em árvore: cada worktree ligado fica sob o primeiro espaço principal do mesmo repositório no
 * grupo, na ordem em que vinha. `repoDe(s)` = `{ id, principal }` ou null (repositório desconhecido: fica solto).
 * Devolve `[{ espaco, worktrees: [espaco] }]`.
 */
export function arvoreDoGrupo(espacos, repoDe) {
  const lista = espacos ?? [];
  const principalDe = new Map(); // id do repo -> id do espaço principal
  for (const s of lista) {
    const r = repoDe(s);
    if (r?.principal && !principalDe.has(r.id)) principalDe.set(r.id, s.id);
  }
  const filhos = new Map();
  const soltos = [];
  for (const s of lista) {
    const r = repoDe(s);
    const pai = r && !r.principal ? principalDe.get(r.id) : undefined;
    if (pai) {
      if (!filhos.has(pai)) filhos.set(pai, []);
      filhos.get(pai).push(s);
    } else soltos.push(s);
  }
  return soltos.map((s) => ({ espaco: s, worktrees: filhos.get(s.id) ?? [] }));
}

/**
 * O que a pílula da aba (e a linha guardada na barra) mostram. `fixados`: os endereços dos terminais fixados
 * (`fixadosDe`, lib/fixar.js); a aba está fixada se um terminal dela estiver.
 */
export function dadosDaAba(a, espaco, paineis, agentes, itemDe = new Map(), fixados = new Set()) {
  const painel = painelDaAba(a, paineis);
  const agente = agenteDaAba(a, agentes);
  const programa = agente?.program ?? painel?.program ?? null;
  return {
    id: a.id, nome: nomeDaAba(a, paineis, agentes), programa, terminal: agente?.address ?? painel?.terminal ?? null, pasta: painel?.cwd ?? espaco?.folder ?? null,
    estado: estadoDaAba(a, agentes, itemDe), ativa: a.active,
    fixada: (paineis ?? []).some((p) => p?.tab === a.id && p.terminal && fixados.has(p.terminal)),
  };
}
