// O ciclo do gestor de um épico (M3, D50/D57 revista/D74/D76), puro: os argumentos do `hc` para iniciar, a primeira
// mensagem, as orientações efetivas da pasta, quem está em cada ticket (pelos rótulos dos terminais) e o que matar para
// parar a árvore. Quem roda o `hc`, grava os arquivos e chama o programa de tickets é `gestor-do-mod.js`.
//
// Medido (pesquisa da M0, 2 e 3, e na M3): `hc run --bg` resolve o programa no PATH do CORE (não no de quem chama) e
// devolve `{address, name, state, turn}`; `hc wait` logo depois volta no `idle` da subida; o nome do terminal só aceita
// 1 a 32 de a-z 0-9 - _; matar o gestor derruba a árvore, menos quem tem `--outlive-parent`; `hc kill` de terminal já
// terminado sai com 0 e de terminal que não existe, com 3; `hc ls --json` NÃO traz os rótulos (o `terminals()` do mod traz).
import { ESTADOS, transicaoValida } from "./epico.js";
import { argvDe } from "./equipe.js";
import { DADOS, caminhosDe } from "../../lib/caminhos.js";
import { MARCADOR_USO, orientacoesDoGestor, orientacoesDoPlanejador, orientacoesDoTrabalhador } from "./orientacoes.js";
import { faltaLer, repoDaPasta } from "../../lib/repos.js";
import { linhaDeComando } from "../../lib/shell.js";
import { PAPEL_GESTOR, PAPEL_PLANEJADOR, ROTULO, SCRIPT_DE_TICKETS, nomeDoGestor, nomeDoPlanejador } from "./rotulos-do-epico.js";

// Os rótulos e os nomes do épico moram em `rotulos-do-epico.js` (o programa de tickets os importa sem o resto).
export { PAPEL_GESTOR, PAPEL_PLANEJADOR, ROTULO, SCRIPT_DE_TICKETS, comRotulosDoEpico, nomeDoGestor, nomeDoPlanejador } from "./rotulos-do-epico.js";
const RE_ID_DA_PASTA = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
/** Onde mora tudo do mod, relativo à casa do herdr-app (`lib/caminhos.js`). */
export { DADOS };
/** O tempo do `hc wait` da subida do gestor (s). Com o diálogo de confiança, o claude informa `blocked` antes disso. */
export const ESPERA_DA_SUBIDA_S = 30;

const rotulos = (t) => (t && typeof t.labels === "object" && t.labels) || {};
/** O terminal está vivo (o `terminals()` do herdr ou uma linha de `hc ls --json`). */
export const vivo = (t) => Boolean(t) && typeof t === "object" && t.state !== "finished" && typeof t.exit_code !== "number";

/**
 * Os terminais vivos com o rótulo deste épico.
 * @param {any[] | null | undefined} terminais @param {string} idDoEpico @returns {any[]}
 */
export const terminaisDoEpico = (terminais, idDoEpico) =>
  (terminais ?? []).filter((t) => vivo(t) && rotulos(t)[ROTULO.epico] === idDoEpico);

/** O gestor vivo do épico (rótulo `jsmd-herdr.papel=gestor`), ou null. Um por épico. */
export const gestorDoEpico = (terminais, idDoEpico) =>
  terminaisDoEpico(terminais, idDoEpico).find((t) => rotulos(t)[ROTULO.papel] === PAPEL_GESTOR) ?? null;

/** O planejador vivo do épico (rótulo `jsmd-herdr.papel=planejador`), ou null. Um por épico. */
export const planejadorDoEpico = (terminais, idDoEpico) =>
  terminaisDoEpico(terminais, idDoEpico).find((t) => rotulos(t)[ROTULO.papel] === PAPEL_PLANEJADOR) ?? null;

/** O `status` do herdr como palavra (`terminals()` dá a palavra; `hc get` dá `{state}`). */
const statusDe = (t) => (typeof t?.status === "string" ? t.status : t?.status?.state ?? null);

/**
 * O estado do gestor para a janela: "parado" (nenhum vivo), "esperando" (bloqueado: precisa de você) ou "vivo";
 * `status` é o do herdr (working, idle, done, blocked).
 */
export function estadoDoGestor(terminal) {
  if (!terminal) return { estado: "parado", status: null };
  const status = statusDe(terminal);
  if (status === "blocked" || status === "error") return { estado: "esperando", status };
  return { estado: "vivo", status };
}

/**
 * Quem está no ticket: os terminais vivos do épico com o rótulo do ticket. Com `execucao` (a corrente do ticket), os da
 * execução corrente vêm primeiro; um terminal de execução velha ainda vivo também aparece (é órfão: o reconciliar o aponta).
 */
export function quemNoTicket(terminais, idDoEpico, ticket) {
  const doTicket = terminaisDoEpico(terminais, idDoEpico).filter((t) => rotulos(t)[ROTULO.ticket] === ticket?.id);
  const corrente = (t) => Boolean(ticket?.execucao) && rotulos(t)[ROTULO.execucao] === ticket.execucao;
  return [...doTicket.filter(corrente), ...doTicket.filter((t) => !corrente(t))];
}

/** Os caminhos que entram nas orientações e onde elas moram. `casa`: a casa do herdr-app (`appHome()`). */
export function caminhosDoGestor(casa, idDaPasta, { node = "node" } = {}) {
  const c = caminhosDe(casa);
  const pasta = c.orientacoesDaPasta(idDaPasta);
  return {
    casa: c.casa,
    node,
    tickets: `${c.casa}/${SCRIPT_DE_TICKETS}`,
    uso: c.scriptDeUso,
    pastaDoUso: `${c.uso}/claude`,
    relatos: c.relatos,
    tmp: c.tmp,
    orientacoes: pasta,
    gestor: `${pasta}/gestor.md`,
    trabalhador: `${pasta}/trabalhador.md`,
    planejador: `${pasta}/planejador.md`,
  };
}

/** O comando que mostra o uso de 5 h (no lugar de `{{COMANDO_USO}}`): `uso.mjs claude`, uma linha de JSON. */
export const comandoDeUso = (caminhos) => linhaDeComando([caminhos.node, caminhos.uso, "claude", "60000", caminhos.pastaDoUso]);

/**
 * As orientações efetivas da pasta (o que vai para os arquivos): o texto de `orientacoes.js` com a equipe da pasta, os
 * caminhos reais e o comando de uso no lugar do marcador. O épico fica como `<id-do-epico>`: o gestor o recebe na
 * primeira mensagem (D74), e o trabalhador, na do gestor.
 */
export function orientacoesEfetivas({ equipe, idDaPasta, caminhos }) {
  const uso = comandoDeUso(caminhos);
  const comuns = { equipe, idDaPasta, caminhos };
  return {
    gestor: orientacoesDoGestor(comuns).split(MARCADOR_USO).join(uso),
    trabalhador: orientacoesDoTrabalhador(comuns).split(MARCADOR_USO).join(uso),
    planejador: orientacoesDoPlanejador(comuns),
  };
}

/**
 * Os argumentos do `hc` para iniciar o gestor (sem tarefa no argv: ela vai por `hc send`). Null se a equipe não dá argv.
 * @param {{ idDoEpico: string, idDaPasta?: string | null, cwd: string, equipe: any }} p
 */
export function argsDoInicio({ idDoEpico, idDaPasta = null, cwd, equipe }) {
  const argv = argvDe(equipe?.gestor);
  if (!argv || typeof cwd !== "string" || !cwd) return null;
  return [
    "run", "--bg", "--json", "--name", nomeDoGestor(idDoEpico),
    "--label", `${ROTULO.epico}=${idDoEpico}`, "--label", `${ROTULO.papel}=${PAPEL_GESTOR}`,
    ...(typeof idDaPasta === "string" && RE_ID_DA_PASTA.test(idDaPasta) ? ["--label", `${ROTULO.pasta}=${idDaPasta}`] : []),
    "--cwd", cwd, "--", ...argv,
  ];
}

/**
 * Os argumentos do `hc` para iniciar o planejador (M7): como o gestor, com o programa e o modelo do gestor da equipe e
 * o rótulo `jsmd-herdr.papel=planejador`. Null se a equipe não dá argv.
 * @param {{ idDoEpico: string, idDaPasta?: string | null, cwd: string, equipe: any }} p
 */
export function argsDoPlanejador({ idDoEpico, idDaPasta = null, cwd, equipe }) {
  const argv = argvDe(equipe?.gestor);
  if (!argv || typeof cwd !== "string" || !cwd) return null;
  return [
    "run", "--bg", "--json", "--name", nomeDoPlanejador(idDoEpico),
    "--label", `${ROTULO.epico}=${idDoEpico}`, "--label", `${ROTULO.papel}=${PAPEL_PLANEJADOR}`,
    ...(typeof idDaPasta === "string" && RE_ID_DA_PASTA.test(idDaPasta) ? ["--label", `${ROTULO.pasta}=${idDaPasta}`] : []),
    "--cwd", cwd, "--", ...argv,
  ];
}

/** A primeira mensagem do planejador: SÓ o caminho das orientações dele e o id do épico (as instruções ele lê no `listar`). */
export const primeiraMensagemDoPlanejador = ({ idDoEpico, caminhoDoPlanejador }) =>
  `Você é o planejador do épico "${idDoEpico}". Leia inteiras as suas orientações em ${caminhoDoPlanejador} e siga-as; onde elas dizem <id-do-epico>, use ${idDoEpico} (sem as aspas).`;

/** A primeira mensagem (D74): SÓ o caminho das orientações e o id do épico; nunca texto de ticket nem do épico. */
export const primeiraMensagem = ({ idDoEpico, caminhoDoGestor }) =>
  `Você é o gestor do épico "${idDoEpico}". Leia inteiras as suas orientações em ${caminhoDoGestor} e siga-as; onde elas dizem <id-do-epico>, use ${idDoEpico} (sem as aspas).`;

const semBarra = (c) => String(c ?? "").replace(/\/+$/, "") || "/";
/** A raiz do checkout principal de um repositório pelo `git-common-dir` (`/r/.git` → `/r`); bare fica como está. */
const raizDoComum = (comum) => (/\/\.git\/?$/.test(comum) ? semBarra(comum).replace(/\/\.git$/, "") : null);

/**
 * Onde o gestor nasce: a raiz do repositório da pasta (o checkout principal), senão a pasta de um espaço dela, senão a
 * regra de caminho dela (sem `*`). `espacos`: [{ id, active, machine }]; `info.get(id)`: { pasta, caminho, repo }
 * (a cena da M1: `pasta` é o id); `repos`: o cache `jsmd-herdr.repos`; `pasta`: a pasta de `jsmd-herdr.pastas` (com as regras). Só
 * espaços desta máquina. `{ cwd, repo }`: `repo` é true na raiz de um repositório, false fora de um e null quando o cache
 * ainda não leu a pasta (não se sabe); `cwd` null: não há onde.
 * @param {{ pasta: any, espacos?: any[], info?: Map<string, any>, repos?: any }} cena
 */
export function ondeNasceOGestor({ pasta, espacos = [], info = new Map(), repos = null }) {
  if (!pasta) return { cwd: null, repo: false };
  const daPasta = (espacos ?? []).filter((s) => !s?.machine && info.get(s.id)?.pasta === pasta.id);
  const ordem = [...daPasta.filter((s) => s.active), ...daPasta.filter((s) => !s.active)];
  /** O lugar do repositório `r` ({ id, topo }): a raiz do checkout principal, senão o topo. */
  const doRepo = (r) => {
    const comum = r?.id ? repos?.repos?.[r.id]?.comum : null;
    const raiz = comum ? raizDoComum(comum) : null;
    if (raiz) return { cwd: raiz, repo: true };
    return r?.topo ? { cwd: semBarra(r.topo), repo: true } : null;
  };
  /** Uma pasta sem repositório conhecido: false se o cache a leu (não é), null se não leu (não se sabe). */
  const semRepo = (caminho) => ({ cwd: semBarra(caminho), repo: faltaLer(repos, null, caminho) ? null : false });
  for (const s of ordem) {
    const lugar = doRepo(info.get(s.id)?.repo);
    if (lugar) return lugar;
  }
  for (const regra of pasta.regras ?? []) {
    if (regra.tipo !== "repo") continue;
    const raiz = raizDoComum(repos?.repos?.[regra.repo]?.comum ?? "");
    if (raiz && !repos.repos[regra.repo].maquina) return { cwd: raiz, repo: true };
  }
  for (const s of ordem) if (info.get(s.id)?.caminho) return semRepo(info.get(s.id).caminho);
  const regra = (pasta.regras ?? []).find((r) => r.tipo === "caminho" && !r.maquina && !r.caminho.includes("*"));
  if (!regra) return { cwd: null, repo: false };
  // A regra de caminho pode apontar um repositório que o cache já leu (de um espaço que esteve aberto ali).
  return doRepo(repoDaPasta(repos, null, regra.caminho)) ?? semRepo(regra.caminho);
}

/** Só o caminho de `ondeNasceOGestor` (o planejador nasce em qualquer pasta: ele só lê). */
export const cwdDoGestor = (cena) => ondeNasceOGestor(cena).cwd;

/**
 * Por que o gestor não pode nascer ali, ou null. Com a equipe em "worktree nova", cada ticket vai numa worktree do
 * repositório, e o `reconciliar` lê `git worktree list` onde o gestor nasceu: fora de repositório, nada disso funciona.
 * @param {{ cwd: string | null, repo: boolean | null }} onde @param {any} equipe
 */
export function motivoParaNaoIniciar(onde, equipe, repos = []) {
  if (!onde?.cwd) return "Sem onde iniciar: abra um espaço desta pasta (no repositório) antes";
  if (onde.repo !== true && (equipe?.worktree ?? "nova") === "nova") {
    // Épico com repositórios e a pasta do gestor fora deles (G02): até o G05 o gestor só sabe criar worktree no
    // repositório onde nasce, e as worktrees dele contam como do primeiro repositório do épico.
    if (repos?.length) {
      return `${onde.cwd} não é um repositório git, e cada ticket vai numa worktree nova: no lápis do épico, grave a pasta do gestor no primeiro repositório do tópico (${repos[0]}), ou, em Configurações › Gestor e equipe, mude "Cada ticket" para "Mesma pasta"`;
    }
    const oQue = onde.repo === null ? `Ainda não sei se ${onde.cwd} é um repositório git` : `${onde.cwd} não é um repositório git`;
    const doTopico = onde.repo === false ? "; ou escolha os repositórios do tópico no lápis do épico" : "";
    return `${oQue}, e cada ticket vai numa worktree nova: dê à pasta uma regra de repositório ou abra um espaço dela no repositório${doTopico} (ou, em Configurações › Gestor e equipe, mude "Cada ticket" para "Mesma pasta")`;
  }
  return null;
}

/**
 * Onde o gestor de um épico nasce (G02): a pasta gravada no épico; senão, com um repositório, ele; com vários, a raiz
 * comum se ela está ao menos dois níveis abaixo da HOME, senão a pasta de dados do épico (`pastaDeDados`, decisões do
 * usuário); sem repositórios, `onde` (o `ondeNasceOGestor` da pasta). `{ cwd, repo }`: até o G05, só o primeiro
 * repositório do épico conta como repositório do gestor (as worktrees da forma antiga são atribuídas a ele).
 * @param {{ epico: any, onde: { cwd: string | null, repo: boolean | null }, pastaDeDados: string | null, home: string | null }} p
 * @returns {{ cwd: string | null, repo: boolean | null }}
 */
export function pastaDoGestor({ epico, onde, pastaDeDados, home }) {
  const repos = Array.isArray(epico?.repos) ? epico.repos.filter((r) => typeof r === "string" && r) : [];
  const gravada = typeof epico?.pastaGestor === "string" ? epico.pastaGestor : "";
  if (gravada) return { cwd: gravada, repo: repos.length ? gravada === repos[0] : gravada === onde?.cwd ? onde.repo : false };
  if (repos.length === 1) return { cwd: repos[0], repo: true };
  if (repos.length > 1) {
    const partes = repos.map((r) => semBarra(r).split("/").filter(Boolean));
    const comum = [];
    for (let i = 0; partes.every((p) => i < p.length && p[i] === partes[0][i]); i++) comum.push(partes[0][i]);
    const base = semBarra(home ?? "").split("/").filter(Boolean);
    const dentroDaHome = home && base.length > 0 && base.every((s, i) => comum[i] === s);
    if (dentroDaHome && comum.length - base.length >= 2) {
      const cwd = `/${comum.join("/")}`;
      return { cwd, repo: cwd === repos[0] };
    }
    return { cwd: pastaDeDados ?? null, repo: false };
  }
  return { cwd: onde?.cwd ?? null, repo: onde?.repo ?? false };
}

/**
 * Os repositórios que a vista grava num épico antigo sem `repos` (decisão 12 antiga): a pasta, se é repositório;
 * nenhum, se não é (a vista avisa); null quando ainda não se sabe (o cache não leu a pasta: nem grava nem avisa).
 */
export function reposDaMigracao(onde) {
  if (onde?.repo === true && onde.cwd) return [onde.cwd];
  return onde?.repo === null ? null : [];
}

/** O que matar para parar a árvore: o gestor primeiro (a cascata leva os filhos), depois quem sobrar com o rótulo. */
export function planoDeParada(terminais, idDoEpico) {
  const todos = terminaisDoEpico(terminais, idDoEpico);
  const g = todos.find((t) => rotulos(t)[ROTULO.papel] === PAPEL_GESTOR) ?? null;
  return { gestor: g?.address ?? null, outros: todos.filter((t) => t !== g).map((t) => t.address).filter(Boolean) };
}

/**
 * A lista que vai ao `reconciliar` depois de parar: o que o herdr diz, menos os que acabamos de matar (o `terminals()`
 * ainda pode trazê-los vivos), só com os campos que o programa lê.
 */
/** @param {any[] | null | undefined} terminais @param {Set<string>} [mortos] @returns {any[]} */
export function terminaisParaReconciliar(terminais, mortos = new Set()) {
  return (terminais ?? [])
    .filter((t) => t && typeof t === "object")
    .map((t) => ({
      address: t.address, name: t.name ?? null,
      state: mortos.has(t.address) ? "finished" : t.state ?? "live",
      ...(typeof t.exit_code === "number" ? { exit_code: t.exit_code } : {}),
      labels: rotulos(t),
    }));
}

/** Os tickets por estado, na ordem dos estados (a fazer, andando, revisão, pronto, bloqueado). */
export function porEstado(tickets) {
  const grupos = Object.fromEntries(ESTADOS.map((e) => [e, []]));
  for (const t of tickets ?? []) (grupos[t?.estado] ?? grupos["a-fazer"]).push(t);
  return ESTADOS.map((estado) => ({ estado, tickets: grupos[estado] }));
}

/**
 * Para onde a pessoa pode mover um ticket na janela: as transições válidas, menos "andando" (só com execução, pelo
 * gestor) e menos revisão e pronto sem relato registrado (o programa recusaria).
 */
export function movimentosDe(ticket) {
  if (!ticket) return [];
  return ESTADOS.filter((p) => p !== ticket.estado && p !== "andando" && transicaoValida(ticket.estado, p)
    && (!["revisao", "pronto"].includes(p) || Boolean(ticket.relato)));
}

/**
 * A chave dos rótulos do jsmd-herdr nos terminais vivos: muda quando alguém entra ou sai de um ticket (a janela relê o
 * épico). O estado (working, idle) não entra: a janela o desenha direto do `terminals()`, sem reler nada.
 */
export function chaveDosRotulos(terminais) {
  return (terminais ?? [])
    .filter((t) => vivo(t) && rotulos(t)[ROTULO.epico])
    .map((t) => `${t.address}:${rotulos(t)[ROTULO.epico]}:${rotulos(t)[ROTULO.papel] ?? ""}:${rotulos(t)[ROTULO.ticket] ?? ""}:${rotulos(t)[ROTULO.execucao] ?? ""}`)
    .sort()
    .join("|");
}

/** Os épicos de `listar` agrupados por pasta, na ordem das pastas (as que não existem mais vão no fim, pelo id). */
export function epicosPorPasta(epicos, pastas = []) {
  const ordem = new Map((pastas ?? []).map((p, i) => [p.id, i]));
  const grupos = new Map();
  for (const e of epicos ?? []) {
    if (!grupos.has(e.pasta)) grupos.set(e.pasta, []);
    grupos.get(e.pasta).push(e);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => (ordem.get(a) ?? 1e9) - (ordem.get(b) ?? 1e9) || String(a).localeCompare(String(b)))
    .map(([pasta, lista]) => ({ pasta, epicos: lista }));
}

// --- primeira mensagem pendente (o gestor parou no diálogo de confiança da pasta) --------------------------------
//
// A decisão de confiar na pasta é do usuário: o mod não responde por ele. Na subida, o gestor que para em `blocked`
// fica com a primeira mensagem pendente (em `shared`, por épico); quando os `terminals()` o mostram `idle` sem turno, a
// mensagem vai sozinha, uma vez. Estado: `{ v: 1, epicos: { [idDoEpico]: { terminal, pasta, desde, folga, enviadoEm } } }`
// (`desde`: ms; `folga`: turnos que o programa anda sozinho ao sair do diálogo e que não contam como conversa: o codex
// anda um, `working` → `idle` com `turn: 1`, logo depois de confiar, sem tarefa nenhuma; medido, pesquisa 6.12;
// `enviadoEm`: quando um `hc send` dela saiu. A pendência só sai depois da entrega: se a plataforma largar o `hc send`
// (pesquisa 6.10), passado `PRAZO_DO_ENVIO_MS` o turno do gestor diz se chegou, e quem reenvia confere no core antes).

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const RE_ID_PENDENTE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/**
 * As pendências normalizadas (o que não reconhece, ignora).
 * @returns {{ v: 1, epicos: Record<string, { terminal: string, pasta: string, desde: number, folga?: number, enviadoEm?: number, falhas?: number }> }}
 */
export function lerPendentes(raw) {
  /** @type {Record<string, { terminal: string, pasta: string, desde: number, folga?: number, enviadoEm?: number, falhas?: number }>} */
  const epicos = {};
  if (ehObjeto(raw) && raw.v === 1 && ehObjeto(raw.epicos)) {
    for (const [id, p] of Object.entries(raw.epicos)) {
      if (!RE_ID_PENDENTE.test(id) || !ehObjeto(p) || typeof p.terminal !== "string" || !p.terminal || typeof p.pasta !== "string" || !p.pasta) continue;
      const folga = Number.isInteger(p.folga) && p.folga > 0 && p.folga <= 3 ? p.folga : 0;
      const enviadoEm = Number.isFinite(p.enviadoEm) ? p.enviadoEm : null;
      const falhas = Number.isInteger(p.falhas) && p.falhas > 0 && p.falhas < 100 ? p.falhas : 0;
      epicos[id] = {
        terminal: p.terminal, pasta: p.pasta, desde: Number.isFinite(p.desde) ? p.desde : 0, ...(folga ? { folga } : {}),
        ...(enviadoEm !== null ? { enviadoEm } : {}), ...(falhas ? { falhas } : {}),
      };
    }
  }
  return { v: 1, epicos };
}

/**
 * Marca a primeira mensagem do épico como pendente, para o gestor nesse terminal.
 * @param {any} raw @param {string} idDoEpico
 * @param {{ terminal: string, pasta: string, desde?: number, folga?: number, enviadoEm?: number | null, falhas?: number }} alvo
 */
export function comPendente(raw, idDoEpico, { terminal, pasta, desde = 0, folga = 0, enviadoEm = null, falhas = 0 }) {
  const e = lerPendentes(raw);
  return lerPendentes({ v: 1, epicos: { ...e.epicos, [idDoEpico]: { terminal, pasta, desde, folga, enviadoEm, falhas } } });
}

/** Conta uma falha da conferência no core (o `hc ls` do reenvio); sem pendência, nada muda. */
export function comFalha(raw, idDoEpico) {
  const p = lerPendentes(raw).epicos[idDoEpico];
  return p ? comPendente(raw, idDoEpico, { ...p, falhas: (p.falhas ?? 0) + 1 }) : lerPendentes(raw);
}

/** Depois de tantas falhas seguidas da conferência no core, o reenvio desiste e a pessoa é avisada. */
export const FALHAS_ATE_DESISTIR = 3;

/** Marca que um `hc send` da pendência do épico saiu agora (`agora`, ms); sem pendência, nada muda. */
export function comEnvio(raw, idDoEpico, agora) {
  const p = lerPendentes(raw).epicos[idDoEpico];
  return p ? comPendente(raw, idDoEpico, { ...p, enviadoEm: agora }) : lerPendentes(raw);
}

/**
 * Quanto um `hc send` da primeira mensagem pode ficar sem voltar antes de a pendência valer de novo (ms). O `hc send`
 * cola e dá Enter em ~1 s (espera a tela assentar 800 ms); o prazo fica bem acima disso, para um `hc send` lento não
 * voltar depois de um reenvio. Passado isso, o turno do gestor decide.
 */
export const PRAZO_DO_ENVIO_MS = 60_000;

/**
 * Quanto um gestor pendente pode faltar nos `terminals()` antes de ser dado como sumido (ms). Logo depois do `hc run` a
 * lista do herdr pode ainda não o trazer; e o terminal que saiu (a pessoa escolheu não confiar) some da lista.
 */
export const SUMIDO_DEPOIS_MS = 60_000;

/** Tira a pendência do épico. */
export function semPendente(raw, idDoEpico) {
  const { [idDoEpico]: _fora, ...resto } = lerPendentes(raw).epicos;
  return { v: 1, epicos: resto };
}

/** O número do turno do terminal (o `terminals()` traz `turn` como o `hc ls --json`); ausente vale 0. */
const turnoDe = (t) => (typeof t?.turn === "number" ? t.turn : 0);

/**
 * O que o core diz da primeira mensagem, antes de um reenvio (`t`: o terminal do gestor no `hc ls`, na hora). Só reenvia
 * com o gestor `idle` e sem turno além da `folga` (parado, sem a mensagem); andou um turno ou trabalha: `entregue`.
 * Qualquer outro estado (bloqueado, sem estado, terminou) `esperar`: fica para a próxima conferência. No máximo uma entrega.
 * @returns {"reenviar" | "entregue" | "esperar"}
 */
export function entregaNoCore(t, folga = 0) {
  if (turnoDe(t) > folga || statusDe(t) === "working") return "entregue";
  return statusDe(t) === "idle" ? "reenviar" : "esperar";
}

/**
 * O que fazer com cada pendência, pelos terminais: `mandar` quando o gestor guardado está vivo, com o rótulo de gestor
 * do épico (`papel`: o planejador tem as pendências dele, numa chave à parte), `idle` e sem turno além da `folga` (a
 * pessoa respondeu à confiança); `esquecer` quando ele morreu, não é mais o gestor do épico, já andou um turno além da
 * folga (a pessoa falou com ele, ou a mensagem chegou) ou falta na lista há mais de `SUMIDO_DEPOIS_MS`; nada enquanto
 * espera (`blocked`, sem estado, working), enquanto a lista ainda não o trouxe ou enquanto um `hc send` dela está
 * dentro do `PRAZO_DO_ENVIO_MS`. `reenvio`: um `hc send` já saiu e não voltou (quem manda confere no core antes,
 * `entregaNoCore`).
 * @returns {{ epico: string, acao: "mandar" | "esquecer", terminal: string, pasta: string, folga?: number, reenvio?: boolean }[]}
 */
export function decidirPendentes(raw, terminais, agora = Date.now(), papel = PAPEL_GESTOR) {
  const acoes = [];
  for (const [epico, { terminal, pasta, desde, folga = 0, enviadoEm }] of Object.entries(lerPendentes(raw).epicos)) {
    if (enviadoEm !== undefined && agora - enviadoEm < PRAZO_DO_ENVIO_MS) continue;
    const t = (terminais ?? []).find((x) => x?.address === terminal);
    const p = { terminal, pasta };
    if (!t) {
      if (agora - desde > SUMIDO_DEPOIS_MS) acoes.push({ epico, acao: "esquecer", ...p });
      continue;
    }
    const doEpico = rotulos(t)[ROTULO.epico] === epico && rotulos(t)[ROTULO.papel] === papel;
    if (!vivo(t) || !doEpico || turnoDe(t) > folga) acoes.push({ epico, acao: "esquecer", ...p });
    else if (statusDe(t) === "idle") acoes.push({ epico, acao: "mandar", ...p, folga, reenvio: enviadoEm !== undefined });
  }
  return acoes;
}

/**
 * Os épicos (de `listar`) com ticket "andando" e nenhum terminal vivo com o rótulo deles, nem o gestor (o planejador
 * não conta): ninguém vai mexer neles, e o `reconciliar` os acerta (volta a "a fazer", ou a revisão com relato).
 * @returns {{ id: string, pasta: string }[]}
 */
export function epicosParaReconciliar(epicos, terminais) {
  // O planejador não mexe em ticket: vivo, não segura a reconciliação.
  const quemMexe = (t) => rotulos(t)[ROTULO.papel] !== PAPEL_PLANEJADOR;
  return (epicos ?? [])
    .filter((e) => (e?.tickets ?? []).some((t) => t?.estado === "andando") && terminaisDoEpico(terminais, e.id).filter(quemMexe).length === 0)
    .map((e) => ({ id: e.id, pasta: e.pasta }));
}
