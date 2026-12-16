// O modelo do épico (M3, D56): ler e escrever o Markdown do épico e as transições de ticket. Puro: quem grava é
// `scripts/tickets.mjs`, o único programa que muda o arquivo (o mod e o gestor o chamam).
//
// Formato (um arquivo por épico, `epicos/<pasta>/<id>.md`):
//
//   ---
//   id: login
//   titulo: Login novo
//   pasta: loja
//   fonte: local
//   criado: "2026-12-02T10:00:00.000Z"
//   repos: ["/w/front","/w/back"]
//   espaco: s1
//   pasta-gestor: /w
//   ---
//
//   # Login novo
//
//   ## Instruções
//
//   ```instrucoes
//   texto livre do épico
//   ```
//
//   ## Contexto
//
//   ```contexto
//   links e notas do tópico
//   ```
//
//   ## Tickets
//
//   ### t1: Tela de login
//
//   - estado: andando
//   - execucao: x1
//   - terminal: w1
//   - repos: ["/w/front"]
//   - worktrees: ["/w/front-wt-t1"]
//   - branches: ["as/t1"]
//   - historico: {"quando":"…","de":"a-fazer","para":"andando","execucao":"x1"}
//
//   ```descricao
//   texto livre do ticket
//   ```
//
//   ## Propostas
//
//   - proxima: 3
//
//   ### p2: Rota da API
//
//   - depende: p1, t1
//   - criado: 2026-12-04T10:00:00.000Z
//
//   ```descricao
//   texto livre da proposta (o planejador escreveu; o gestor nunca vê)
//   ```
//
// As propostas (M7, D85) moram fora de `## Tickets`: o `resumo` (o `listar` do gestor) não as leva. Cada uma vira
// ticket só pelo clique do usuário (`aprovarProposta`, origem `planejador`). Dependência por id (`depende`): o ticket
// guarda os ids de ticket em `depende` e, enquanto a proposta de que depende não vira ticket, o id dela em
// `depende-pendente`. `proxima` é o número da próxima proposta: um id de proposta nunca volta a ser usado.
//
// Repositórios (G02): `repos` do épico são caminhos absolutos (array JSON numa linha; à mão, também separados por
// vírgula). O ticket guarda `repos`, `worktrees` e `branches` em listas paralelas (o par i é a worktree e a branch do
// repositório i; `repos` vazio vale o primeiro do épico). `worktree` e `branch` do objeto são DERIVADOS do par 0 e não
// se gravam; a linha antiga `- worktree:`/`- branch:` é lida como o par 0 e regravada no formato novo.
//
// A descrição e as instruções vão numa cerca mais longa que qualquer sequência de crases do texto: um texto vindo de
// fora (Entrada, Jira) não consegue fechar a cerca nem criar ticket falso. Parser tolerante: campo, seção ou linha que
// não conhece é guardado e reescrito; o que não dá para ler vira o padrão, sem erro.

export const ESTADOS = ["a-fazer", "andando", "revisao", "pronto", "bloqueado"];
export const ROTULOS = { "a-fazer": "A fazer", andando: "Andando", revisao: "Revisão", pronto: "Pronto", bloqueado: "Bloqueado" };
export const ORIGENS = ["local", "entrada", "planejador"];
/** As origens de um ticket criado direto (`ticket-novo`): "planejador" só vem de `aprovarProposta`, pelo clique. */
export const ORIGENS_DIRETAS = ["local", "entrada"];

const TRANSICOES = {
  "a-fazer": ["andando", "bloqueado"],
  andando: ["revisao", "pronto", "bloqueado", "a-fazer"],
  revisao: ["pronto", "a-fazer", "bloqueado"],
  bloqueado: ["a-fazer"],
  pronto: ["a-fazer"],
};
const COM_RELATO = ["revisao", "pronto"];
const SEM_EXECUCAO = ["a-fazer", "bloqueado"];
const MAX_HISTORICO = 10;
const MAX_TITULO = 200;
const MAX_CAMPO = 1000;
export const MAX_VOLTAS = 2;

const RE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const RE_CAMPO = /^- ([A-Za-z][\w-]*):(?: (.*))?$/;
const RE_TICKET = /^### ([A-Za-z0-9][A-Za-z0-9_.-]{0,63}):(?: (.*))?$/;
const RE_PROPOSTA = /^### (p\d{1,6}):(?: (.*))?$/;
const RE_FRENTE = /^([A-Za-z][\w-]*):(?: (.*))?$/;
const RE_CERCA = /^ {0,3}(`{3,}|~{3,})(.*)$/;

const CAMPOS = ["estado", "responsavel", "origem", "execucao", "terminal", "repos", "worktrees", "branches", "relato", "voltas", "motivo", "desde", "depende", "depende-pendente", "proposta", "aviso"];
/** Campos de lista (ids separados por vírgula) e o nome deles no objeto. */
const LISTAS = { depende: "depende", "depende-pendente": "dependePendente" };
const MAX_DEPENDENCIAS = 32;
const RE_ID_DE_PROPOSTA = /^p\d{1,6}$/;
const FRENTE = ["id", "titulo", "pasta", "fonte", "criado"];
/** Os campos de lista de caminhos do ticket (array JSON numa linha). */
const LISTAS_DE_PARES = ["repos", "worktrees", "branches"];
export const MAX_REPOS = 16;

/** Id de épico, pasta, ticket ou execução: vira nome de arquivo, então nada de barra, ponto no começo ou vazio. */
export const idValido = (s) => typeof s === "string" && RE_ID.test(s);
/** Id de proposta: `p` e um número. */
export const idDeProposta = (s) => typeof s === "string" && RE_ID_DE_PROPOSTA.test(s);

/** "p1, t2 t3" → ["p1", "t2", "t3"] (só ids válidos, sem repetir, no máximo 32). */
export function listaDeIds(v) {
  const vistos = [];
  for (const x of (Array.isArray(v) ? v : String(v ?? "").split(/[\s,]+/))) {
    if (idValido(x) && !vistos.includes(x)) vistos.push(x);
    if (vistos.length >= MAX_DEPENDENCIAS) break;
  }
  return vistos;
}

/** Um caminho absoluto, sem controle e sem a barra do fim. */
export const caminhoAbsoluto = (c) => typeof c === "string" && c.startsWith("/") && !/[\u0000-\u001f\u007f]/.test(c);
const semBarraNoFimDe = (c) => (c.length > 1 ? c.replace(/\/+$/, "") || "/" : c);

/** Os textos de uma lista: array, array JSON ou "a, b"; `null` quando o JSON não se lê. */
function textosDaLista(v) {
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : ""));
  const s = String(v ?? "").trim();
  if (!s) return [];
  if (s.startsWith("[")) {
    try {
      const j = JSON.parse(s);
      if (Array.isArray(j)) return j.map((x) => (typeof x === "string" ? x : ""));
    } catch {
      // ilegível
    }
    return null;
  }
  return s.split(",").map((x) => x.trim());
}

/**
 * Repositórios: só caminhos absolutos, sem repetir, no máximo 16. `{ repos, invalidos, demais }` (`invalidos`: os que
 * não são caminho absoluto, ou o texto inteiro quando é JSON ilegível; `demais`: quantos distintos passaram do 16º e
 * ficaram de fora, para quem recebe do usuário recusar em vez de cortar).
 */
export function listaDeRepos(v) {
  const textos = textosDaLista(v);
  if (textos === null) return { repos: [], invalidos: [String(v)], demais: 0 };
  const repos = [];
  const invalidos = [];
  const fora = [];
  for (const bruto of textos) {
    const c = String(bruto ?? "").trim();
    if (!c) continue;
    if (!caminhoAbsoluto(c)) {
      invalidos.push(c);
      continue;
    }
    const n = semBarraNoFimDe(c);
    if (repos.includes(n) || fora.includes(n)) continue;
    if (repos.length < MAX_REPOS) repos.push(n);
    else fora.push(n);
  }
  return { repos, invalidos, demais: fora.length };
}

/** A lista de pares se lê? Falso só para texto que começa com `[` e não é array JSON (quem chama recusa como uso). */
export const paresLegiveis = (v) => textosDaLista(v) !== null;

/** Uma lista de pares (worktrees ou branches): posições mantidas, vazios do fim cortados, no máximo 16. */
function listaDePares(v) {
  const l = (textosDaLista(v) ?? []).slice(0, MAX_REPOS).map((x) => linha(x));
  while (l.length && !l[l.length - 1]) l.pop();
  return l;
}

const iguais = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Uma linha só, sem controle, aparada. */
export function linha(v, max = MAX_CAMPO) {
  return String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "A fazer", "revisão", "a_fazer" → o id do estado; null se não for estado. */
export function normalizarEstado(s) {
  const n = semAcento(String(s ?? "")).toLowerCase().trim().replace(/[\s_]+/g, "-");
  return ESTADOS.includes(n) ? n : null;
}

export const transicaoValida = (de, para) => (TRANSICOES[de] ?? []).includes(para);

/** Onde mora o relato de uma execução, relativo a `data/jsmd-herdr-mod/`. */
export const caminhoDoRelato = (epico, ticket, execucao) => `relatos/${epico}/${ticket}-${execucao}.md`;

// ---------------------------------------------------------------------------------------------------------------
// Leitura

function ticketVazio(id, titulo) {
  return {
    id, titulo, descricao: "", estado: "a-fazer", responsavel: "", origem: "local", execucao: "", terminal: "",
    repos: [], worktrees: [], branches: [], worktree: "", branch: "", relato: "", voltas: 0, motivo: "", desde: "", depende: [], dependePendente: [], proposta: "", aviso: "",
    historico: [], extras: [], soltas: [],
  };
}

function propostaVazia(id, titulo) {
  return { id, titulo, descricao: "", depende: [], criado: "", aviso: "", extras: [], soltas: [] };
}

/** Separa `linhas` nas que casam `ehCabeca` fora de cerca. */
function dividir(linhas, ehCabeca) {
  const antes = [];
  const partes = [];
  let cerca = null;
  for (const l of linhas) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
    } else {
      const m = RE_CERCA.exec(l);
      if (m) cerca = m[1];
      else if (ehCabeca(l)) {
        partes.push({ cabeca: l, linhas: [] });
        continue;
      }
    }
    (partes.length ? partes[partes.length - 1].linhas : antes).push(l);
  }
  return { antes, partes };
}

function fechaCerca(l, cerca) {
  const m = RE_CERCA.exec(l);
  return Boolean(m) && m[1][0] === cerca[0] && m[1].length >= cerca.length && m[2].trim() === "";
}

/** Tira as linhas em branco das pontas. */
function aparar(linhas) {
  let a = 0;
  let b = linhas.length;
  while (a < b && linhas[a].trim() === "") a++;
  while (b > a && linhas[b - 1].trim() === "") b--;
  return linhas.slice(a, b);
}

/** O conteúdo da primeira cerca com essa etiqueta e o resto; sem ela, `null`. */
function tirarCerca(linhas, etiqueta) {
  for (let i = 0; i < linhas.length; i++) {
    const m = RE_CERCA.exec(linhas[i]);
    if (!m || m[2].trim() !== etiqueta || m[1][0] !== "`") continue;
    let fim = i + 1;
    while (fim < linhas.length && !fechaCerca(linhas[fim], m[1])) fim++;
    return { texto: linhas.slice(i + 1, fim).join("\n"), resto: [...linhas.slice(0, i), ...linhas.slice(fim + 1)] };
  }
  return null;
}

function valorDaFrente(bruto) {
  const v = (bruto ?? "").trim();
  if (v.startsWith('"')) {
    try {
      const j = JSON.parse(v);
      if (typeof j === "string") return j;
    } catch {
      // aspas tortas: fica o texto como está
    }
  }
  return v;
}

function entradaDoHistorico(bruto) {
  let j;
  try {
    j = JSON.parse(bruto);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const para = normalizarEstado(j.para);
  if (!para) return null;
  return historico(linha(j.quando, 40), normalizarEstado(j.de) ?? linha(j.de, 20), para, linha(j.execucao, 64), linha(j.motivo));
}

function historico(quando, de, para, execucao, motivo) {
  const h = { quando, de, para };
  if (execucao) h.execucao = execucao;
  if (motivo) h.motivo = motivo;
  return h;
}

function lerTicket(id, titulo, linhas) {
  const t = ticketVazio(id, linha(titulo, MAX_TITULO));
  const comDescricao = tirarCerca(linhas, "descricao");
  const corpo = comDescricao ? comDescricao.resto : linhas;
  const vistos = new Set();
  const soltas = [];
  const antigos = { worktree: null, branch: null };
  let cerca = null;
  for (const l of corpo) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
      soltas.push(l);
      continue;
    }
    const mc = RE_CERCA.exec(l);
    if (mc) {
      cerca = mc[1];
      soltas.push(l);
      continue;
    }
    const m = RE_CAMPO.exec(l);
    if (!m) {
      soltas.push(l);
      continue;
    }
    const chave = m[1];
    const valor = (m[2] ?? "").trim();
    if (chave === "worktree" || chave === "branch") {
      // O formato antigo (um par só): vira o par 0 se a lista nova não vier (decidido no fim).
      if (antigos[chave] === null) antigos[chave] = linha(valor);
      else t.extras.push([`${chave}-lido`, valor]);
      continue;
    }
    if (chave === "historico") {
      const h = entradaDoHistorico(valor);
      if (h) t.historico.push(h);
      else t.extras.push([chave, valor]);
      continue;
    }
    if (!CAMPOS.includes(chave) || vistos.has(chave)) {
      t.extras.push([chave, valor]);
      continue;
    }
    vistos.add(chave);
    if (chave === "estado") {
      const e = normalizarEstado(valor);
      if (e) t.estado = e;
      else t.extras.push(["estado-lido", valor]);
    } else if (chave === "origem") {
      if (ORIGENS.includes(valor)) t.origem = valor;
      else t.extras.push(["origem-lida", valor]);
    } else if (LISTAS[chave]) {
      t[LISTAS[chave]] = listaDeIds(valor);
    } else if (chave === "repos") {
      const { repos, invalidos } = listaDeRepos(valor);
      t.repos = repos;
      if (invalidos.length) t.extras.push(["repos-lido", valor]);
    } else if (LISTAS_DE_PARES.includes(chave)) {
      t[chave] = listaDePares(valor);
    } else if (chave === "proposta") {
      if (idDeProposta(valor)) t.proposta = valor;
      else t.extras.push(["proposta-lida", valor]);
    } else if (chave === "voltas") {
      const n = Number(valor);
      if (Number.isInteger(n) && n >= 0) t.voltas = n;
      else t.extras.push(["voltas-lidas", valor]);
    } else {
      t[chave] = linha(valor);
    }
  }
  for (const [antigo, lista] of [["worktree", "worktrees"], ["branch", "branches"]]) {
    if (antigos[antigo] === null) continue;
    // Com a lista nova presente, a linha antiga não vale: uma volta depois de o par ser limpo a ressuscitaria.
    if (vistos.has(lista)) t.extras.push([`${antigo}-lido`, antigos[antigo]]);
    else if (antigos[antigo]) t[lista] = [antigos[antigo]];
  }
  t.historico = t.historico.slice(-MAX_HISTORICO);
  if (comDescricao) {
    t.descricao = comDescricao.texto;
    t.soltas = aparar(soltas);
  } else {
    t.descricao = aparar(soltas).join("\n").trim();
  }
  return comPrimeiroPar(t);
}

/** `worktree` e `branch` derivados do par 0 (quem lê o formato antigo segue lendo). Muda e devolve `t`. */
function comPrimeiroPar(t) {
  t.worktrees = listaDePares(t.worktrees ?? []);
  t.branches = listaDePares(t.branches ?? []);
  t.worktree = t.worktrees[0] ?? "";
  t.branch = t.branches[0] ?? "";
  return t;
}

/**
 * Lê o texto de um épico. Nunca lança: o que não reconhece fica guardado (`extras`, `soltas`, `secoes`) e o que falta
 * vem de `padrao` ({ id, pasta }) ou fica vazio.
 */
export function ler(texto, padrao = {}) {
  const linhas = String(texto ?? "").replace(/\r\n?/g, "\n").split("\n");
  const e = {
    id: padrao.id ?? "", titulo: "", pasta: padrao.pasta ?? "", fonte: "local", criado: "", instrucoes: "",
    repos: [], espaco: "", pastaGestor: "", contexto: "",
    extrasFrente: [], intro: [], secoes: [], antesDosTickets: [], tickets: [], proximaProposta: 1, antesDasPropostas: [], propostas: [],
  };
  let corpo = linhas;
  if (linhas[0] === "---") {
    const fim = linhas.indexOf("---", 1);
    if (fim > 0) {
      const novosVistos = new Set();
      for (const l of linhas.slice(1, fim)) {
        const m = RE_FRENTE.exec(l);
        if (!m) {
          if (l.trim()) e.extrasFrente.push([null, l]);
          continue;
        }
        const v = valorDaFrente(m[2]);
        if (NOVOS_DA_FRENTE.includes(m[1])) {
          if (!novosVistos.has(m[1])) {
            novosVistos.add(m[1]);
            lerNovoDaFrente(e, m[1], v, (m[2] ?? "").trim());
          } else e.extrasFrente.push([`${m[1]}-lido`, (m[2] ?? "").trim()]);
          continue;
        }
        if (FRENTE.includes(m[1]) && !(m[1] === "id" && !idValido(v)) && !(m[1] === "pasta" && !idValido(v))) e[m[1]] = linha(v, m[1] === "titulo" ? MAX_TITULO : MAX_CAMPO);
        else e.extrasFrente.push([m[1], (m[2] ?? "").trim()]);
      }
      corpo = linhas.slice(fim + 1);
    }
  }
  const { antes, partes } = dividir(corpo, (l) => l.startsWith("## "));
  const intro = [];
  let tituloVisto = false;
  for (const l of antes) {
    if (!tituloVisto && l.startsWith("# ")) {
      tituloVisto = true;
      if (!e.titulo) e.titulo = linha(l.slice(2), MAX_TITULO);
      continue;
    }
    intro.push(l);
  }
  e.intro = aparar(intro);
  if (!e.titulo) e.titulo = e.id;

  let instrucoesVistas = false;
  let contextoVisto = false;
  let ticketsVistos = false;
  let propostasVistas = false;
  for (const p of partes) {
    const nome = semAcento(p.cabeca.slice(3)).toLowerCase().trim();
    if (!instrucoesVistas && (nome === "instrucoes" || nome === "instrucoes do epico")) {
      instrucoesVistas = true;
      const c = tirarCerca(p.linhas, "instrucoes");
      e.instrucoes = c ? c.texto : aparar(p.linhas).join("\n").trim();
    } else if (!contextoVisto && nome === "contexto") {
      contextoVisto = true;
      const c = tirarCerca(p.linhas, "contexto");
      e.contexto = c ? c.texto : aparar(p.linhas).join("\n").trim();
    } else if (!ticketsVistos && nome === "tickets") {
      ticketsVistos = true;
      lerTickets(e, p.linhas);
    } else if (!propostasVistas && nome === "propostas") {
      propostasVistas = true;
      lerPropostas(e, p.linhas);
    } else {
      e.secoes.push({ cabeca: p.cabeca, linhas: aparar(p.linhas) });
    }
  }
  return e;
}

/** Os campos novos da frente (G02): `repos`, `espaco`, `pasta-gestor`. O que não vale fica em `<campo>-lido`. */
const NOVOS_DA_FRENTE = ["repos", "espaco", "pasta-gestor"];
function lerNovoDaFrente(e, chave, v, bruto) {
  if (chave === "repos") {
    const { repos, invalidos } = listaDeRepos(v);
    e.repos = repos;
    if (invalidos.length) e.extrasFrente.push(["repos-lido", bruto]);
  } else if (chave === "espaco") {
    e.espaco = linha(v, 200);
  } else if (caminhoAbsoluto(v)) {
    e.pastaGestor = semBarraNoFimDe(v);
  } else if (v) {
    e.extrasFrente.push(["pasta-gestor-lida", bruto]);
  }
}

function lerTickets(e, linhas) {
  const { antes, partes } = dividir(linhas, (l) => l.startsWith("### "));
  const antesDosTickets = [...antes];
  const blocos = [];
  for (const p of partes) {
    const m = RE_TICKET.exec(p.cabeca);
    if (m && idValido(m[1])) blocos.push({ id: m[1], titulo: m[2] ?? "", linhas: p.linhas });
    else if (blocos.length) blocos[blocos.length - 1].linhas.push(p.cabeca, ...p.linhas);
    else antesDosTickets.push(p.cabeca, ...p.linhas);
  }
  e.antesDosTickets = aparar(antesDosTickets);
  e.tickets = blocos.map((b) => lerTicket(b.id, b.titulo, b.linhas));
}

function lerProposta(id, titulo, linhas) {
  const p = propostaVazia(id, linha(titulo, MAX_TITULO));
  const comDescricao = tirarCerca(linhas, "descricao");
  const corpo = comDescricao ? comDescricao.resto : linhas;
  const vistos = new Set();
  const soltas = [];
  let cerca = null;
  for (const l of corpo) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
      soltas.push(l);
      continue;
    }
    const mc = RE_CERCA.exec(l);
    if (mc) {
      cerca = mc[1];
      soltas.push(l);
      continue;
    }
    const m = RE_CAMPO.exec(l);
    if (!m) {
      soltas.push(l);
      continue;
    }
    const chave = m[1];
    const valor = (m[2] ?? "").trim();
    if (!CAMPOS_DA_PROPOSTA.includes(chave) || vistos.has(chave)) {
      p.extras.push([chave, valor]);
      continue;
    }
    vistos.add(chave);
    if (chave === "depende") p.depende = listaDeIds(valor);
    else p[chave] = linha(valor);
  }
  if (comDescricao) {
    p.descricao = comDescricao.texto;
    p.soltas = aparar(soltas);
  } else {
    p.descricao = aparar(soltas).join("\n").trim();
  }
  return p;
}

const CAMPOS_DA_PROPOSTA = ["depende", "criado", "aviso"];
const RE_PROXIMA = /^- proxima: (\d{1,6})$/;

function lerPropostas(e, linhas) {
  const { antes, partes } = dividir(linhas, (l) => l.startsWith("### "));
  const antesDasPropostas = [];
  for (const l of antes) {
    const m = RE_PROXIMA.exec(l.trim());
    if (m) e.proximaProposta = Math.max(1, Number(m[1]));
    else antesDasPropostas.push(l);
  }
  const blocos = [];
  for (const p of partes) {
    const m = RE_PROPOSTA.exec(p.cabeca);
    if (m && !blocos.some((b) => b.id === m[1])) blocos.push({ id: m[1], titulo: m[2] ?? "", linhas: p.linhas });
    else if (blocos.length) blocos[blocos.length - 1].linhas.push(p.cabeca, ...p.linhas);
    else antesDasPropostas.push(p.cabeca, ...p.linhas);
  }
  e.antesDasPropostas = aparar(antesDasPropostas);
  e.propostas = blocos.map((b) => lerProposta(b.id, b.titulo, b.linhas));
  // O contador nunca fica para trás de um id que já existe (arquivo editado à mão).
  for (const p of e.propostas) e.proximaProposta = Math.max(e.proximaProposta, Number(p.id.slice(1)) + 1);
}

// ---------------------------------------------------------------------------------------------------------------
// Escrita

/** Cerca mais longa que qualquer sequência de crases do texto. */
function cercar(etiqueta, texto) {
  let maior = 0;
  for (const m of texto.matchAll(/`+/g)) maior = Math.max(maior, m[0].length);
  const cerca = "`".repeat(Math.max(3, maior + 1));
  return [`${cerca}${etiqueta}`, ...texto.split("\n"), cerca];
}

const valorSeguroNaFrente = (v) => /^[A-Za-z0-9/][^:#"'\n]*$/.test(v) && v === v.trim();

function escreverTicket(t) {
  const out = [`### ${t.id}: ${linha(t.titulo, MAX_TITULO)}`, ""];
  for (const c of CAMPOS) {
    if (LISTAS_DE_PARES.includes(c)) {
      const l = c === "repos" ? listaDeRepos(t.repos ?? []).repos : listaDePares(t[c] ?? []);
      if (l.length) out.push(`- ${c}: ${JSON.stringify(l)}`);
      continue;
    }
    const v = c === "voltas" ? (t.voltas ? String(t.voltas) : "") : LISTAS[c] ? listaDeIds(t[LISTAS[c]]).join(", ") : linha(t[c]);
    if (v) out.push(`- ${c}: ${v}`);
  }
  for (const [k, v] of t.extras) out.push(v ? `- ${k}: ${v}` : `- ${k}:`);
  for (const h of t.historico) out.push(`- historico: ${JSON.stringify(h)}`);
  if (t.descricao) out.push("", ...cercar("descricao", t.descricao));
  if (t.soltas.length) out.push("", ...t.soltas);
  return out;
}

function escreverProposta(p) {
  const campos = [];
  for (const c of CAMPOS_DA_PROPOSTA) {
    const v = c === "depende" ? listaDeIds(p.depende).join(", ") : linha(p[c]);
    if (v) campos.push(`- ${c}: ${v}`);
  }
  for (const [k, v] of p.extras) campos.push(v ? `- ${k}: ${v}` : `- ${k}:`);
  const out = [`### ${p.id}: ${linha(p.titulo, MAX_TITULO)}`];
  if (campos.length) out.push("", ...campos);
  if (p.descricao) out.push("", ...cercar("descricao", p.descricao));
  if (p.soltas.length) out.push("", ...p.soltas);
  return out;
}

/** O texto do épico. `ler(escrever(e))` devolve `e`. */
export function escrever(e) {
  const out = ["---"];
  for (const k of FRENTE) {
    const v = linha(e[k], k === "titulo" ? MAX_TITULO : MAX_CAMPO);
    if (v) out.push(`${k}: ${valorSeguroNaFrente(v) ? v : JSON.stringify(v)}`);
  }
  // Fora do laço: `valorSeguroNaFrente` poria o array entre aspas.
  const repos = listaDeRepos(e.repos ?? []).repos;
  if (repos.length) out.push(`repos: ${JSON.stringify(repos)}`);
  for (const [k, campo] of [["espaco", "espaco"], ["pasta-gestor", "pastaGestor"]]) {
    const v = linha(e[campo]);
    if (v) out.push(`${k}: ${valorSeguroNaFrente(v) ? v : JSON.stringify(v)}`);
  }
  for (const [k, v] of e.extrasFrente) out.push(k === null ? v : v ? `${k}: ${v}` : `${k}:`);
  out.push("---", "", `# ${linha(e.titulo, MAX_TITULO)}`);
  if (e.intro.length) out.push("", ...e.intro);
  if (e.instrucoes) out.push("", "## Instruções", "", ...cercar("instrucoes", e.instrucoes));
  if (e.contexto) out.push("", "## Contexto", "", ...cercar("contexto", e.contexto));
  for (const s of e.secoes) {
    out.push("", s.cabeca);
    if (s.linhas.length) out.push("", ...s.linhas);
  }
  out.push("", "## Tickets");
  if (e.antesDosTickets.length) out.push("", ...e.antesDosTickets);
  for (const t of e.tickets) out.push("", ...escreverTicket(t));
  const propostas = e.propostas ?? [];
  if (propostas.length || (e.proximaProposta ?? 1) > 1 || e.antesDasPropostas?.length) {
    out.push("", "## Propostas", "", `- proxima: ${e.proximaProposta ?? 1}`);
    if (e.antesDasPropostas?.length) out.push("", ...e.antesDasPropostas);
    for (const p of propostas) out.push("", ...escreverProposta(p));
  }
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------------
// Criação

export function novoEpico({ id, titulo, pasta, instrucoes = "", fonte = "local", agora, repos = [], espaco = "", pastaGestor = "", contexto = "" }) {
  const gestor = String(pastaGestor ?? "").trim();
  return {
    id, titulo: linha(titulo, MAX_TITULO) || id, pasta, fonte: linha(fonte) || "local", criado: agora ?? "",
    instrucoes: String(instrucoes ?? "").replace(/\r\n?/g, "\n").trim(),
    repos: listaDeRepos(repos).repos, espaco: linha(espaco, 200), pastaGestor: caminhoAbsoluto(gestor) ? semBarraNoFimDe(gestor) : "",
    contexto: String(contexto ?? "").replace(/\r\n?/g, "\n").trim(),
    extrasFrente: [], intro: [], secoes: [], antesDosTickets: [], tickets: [], proximaProposta: 1, antesDasPropostas: [], propostas: [],
  };
}

/** Troca as instruções do épico (as do usuário; vazio tira). Devolve `{ epico, mudou }`. */
export function definirInstrucoes(e, instrucoes) {
  const novo = String(instrucoes ?? "").replace(/\r\n?/g, "\n").trim();
  if (novo === e.instrucoes) return { epico: e, mudou: false };
  return { epico: { ...e, instrucoes: novo }, mudou: true };
}

/** Troca o contexto do épico (links, docs, notas do tópico; vazio tira). Devolve `{ epico, mudou }`. */
export function definirContexto(e, contexto) {
  const novo = String(contexto ?? "").replace(/\r\n?/g, "\n").trim();
  if (novo === (e.contexto ?? "")) return { epico: e, mudou: false };
  return { epico: { ...e, contexto: novo }, mudou: true };
}

/** Troca o espaço do épico (um id; não confere se o espaço existe: um id órfão é tolerado). */
export function definirEspaco(e, espaco) {
  const novo = linha(espaco, 200);
  if (novo === (e.espaco ?? "")) return { epico: e, mudou: false };
  return { epico: { ...e, espaco: novo }, mudou: true };
}

/** Troca a pasta do gestor (caminho absoluto; vazio volta ao cálculo). Devolve `{ epico, mudou }` ou `{ erro }`. */
export function definirPastaGestor(e, pasta) {
  const bruto = String(pasta ?? "").trim();
  if (bruto && !caminhoAbsoluto(bruto)) return { erro: `a pasta do gestor precisa ser um caminho absoluto: ${JSON.stringify(bruto)}` };
  const novo = bruto ? semBarraNoFimDe(bruto) : "";
  if (novo === (e.pastaGestor ?? "")) return { epico: e, mudou: false };
  return { epico: { ...e, pastaGestor: novo }, mudou: true };
}

/** Os repositórios de um ticket: os dele; vazio vale o primeiro do épico; sem nenhum, vazio. */
export function reposDoTicket(e, t) {
  if ((t?.repos ?? []).length) return [...t.repos];
  return (e?.repos ?? []).length ? [e.repos[0]] : [];
}

/** Recusa de repositórios: não absolutos, ou fora de `e.repos` (quando o épico tem). null quando valem. */
function recusaDeRepos(e, repos, invalidos = []) {
  if (invalidos.length) return `repositório precisa ser caminho absoluto: ${invalidos.map((x) => JSON.stringify(x)).join(", ")}`;
  const doEpico = e.repos ?? [];
  const fora = doEpico.length ? repos.filter((r) => !doEpico.includes(r)) : [];
  if (fora.length) return `repositório fora do épico ${e.id}: ${fora.join(", ")} (os do épico: ${doEpico.join(", ")})`;
  return null;
}

/**
 * Troca os repositórios do épico. Antes, o ticket com worktree e `repos` vazio passa a apontar o repositório que valia
 * para ele (o primeiro da lista antiga; só se ela não era vazia): mudar a ordem não troca o repositório dele. O ticket
 * que cita um repositório que saiu da lista fica como está e vai em `avisos` (decisão do usuário). Devolve
 * `{ epico, mudou, avisos }` ou `{ erro }`.
 */
export function definirRepos(e, repos) {
  const { repos: novos, invalidos } = listaDeRepos(repos);
  if (invalidos.length) return { erro: recusaDeRepos({}, [], invalidos) };
  const antigos = e.repos ?? [];
  if (iguais(novos, antigos)) return { epico: e, mudou: false, avisos: [] };
  const tickets = e.tickets.map((t) => {
    if (!antigos.length || (t.repos ?? []).length || !(t.worktrees ?? []).some(Boolean)) return t;
    return { ...t, repos: [antigos[0]] };
  });
  const epico = { ...e, repos: novos, tickets };
  const avisos = novos.length ? tickets.filter((t) => reposDoTicket(epico, t).some((r) => !novos.includes(r))).map((t) => t.id) : [];
  return { epico, mudou: true, avisos };
}

/** Troca o título do épico (o id e o arquivo ficam). Vazio é erro. Devolve `{ epico, mudou }` ou `{ erro }`. */
export function definirTitulo(e, titulo) {
  const novo = linha(titulo, MAX_TITULO);
  if (!novo) return { erro: "título vazio" };
  if (novo === e.titulo) return { epico: e, mudou: false };
  return { epico: { ...e, titulo: novo }, mudou: true };
}

function proximoId(e) {
  let maior = 0;
  for (const t of e.tickets) {
    const m = /^t(\d+)$/.exec(t.id);
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return `t${maior + 1}`;
}

/** Ticket novo em "a fazer". Devolve `{ epico, ticket }` ou `{ erro }`. */
export function novoTicket(e, { titulo, descricao = "", origem = "local", responsavel = "", agora = "", repos = [] }) {
  const tit = linha(titulo, MAX_TITULO);
  if (!tit) return { erro: "o ticket precisa de título" };
  const lr = listaDeRepos(repos);
  const recusa = recusaDeRepos(e, lr.repos, lr.invalidos);
  if (recusa) return { erro: recusa };
  if (origem === "planejador") return { erro: "a origem planejador só vem de aprovar uma proposta (o clique do usuário na janela)" };
  if (!ORIGENS_DIRETAS.includes(origem)) return { erro: `origem desconhecida: ${origem} (use ${ORIGENS_DIRETAS.join(" ou ")})` };
  const t = ticketVazio(proximoId(e), tit);
  t.descricao = String(descricao ?? "").replace(/\r\n?/g, "\n").trim();
  t.origem = origem;
  t.responsavel = linha(responsavel);
  t.desde = agora;
  t.repos = lr.repos;
  return { epico: { ...e, tickets: [...e.tickets, t] }, ticket: t };
}

// ---------------------------------------------------------------------------------------------------------------
// Propostas (M7, D85). O planejador propõe; cada proposta vira ticket só pelo clique do usuário, uma por uma.

const MAX_PROPOSTAS = 200;

/**
 * Onde aponta um id de dependência: `{ tipo: "proposta", id }` (proposta viva), `{ tipo: "ticket", id }` (ticket, ou a
 * proposta que já virou esse ticket: o ticket guarda `proposta`), ou null (não existe, ou foi descartada).
 */
export function resolverDependencia(e, id) {
  if ((e.propostas ?? []).some((p) => p.id === id)) return { tipo: "proposta", id };
  if (e.tickets.some((t) => t.id === id)) return { tipo: "ticket", id };
  const virou = idDeProposta(id) ? e.tickets.find((t) => t.proposta === id) : null;
  return virou ? { tipo: "ticket", id: virou.id } : null;
}

/** Proposta nova (do planejador). `depende`: ids de propostas ou de tickets que já existem. Devolve `{ epico, proposta }` ou `{ erro }`. */
export function novaProposta(e, { titulo, descricao = "", depende = [], agora = "" }) {
  const tit = linha(titulo, MAX_TITULO);
  if (!tit) return { erro: "a proposta precisa de título" };
  const propostas = e.propostas ?? [];
  if (propostas.length >= MAX_PROPOSTAS) return { erro: `o épico já tem ${propostas.length} propostas esperando: aprove ou descarte antes de propor mais` };
  const brutos = Array.isArray(depende) ? depende : String(depende ?? "").split(/[\s,]+/).filter(Boolean);
  const invalidos = brutos.filter((x) => !idValido(x));
  if (invalidos.length) return { erro: `dependência inválida: ${invalidos.join(", ")}` };
  // Cortar calado deixaria o ticket começar com dependência que não está pronta: acima do teto, recusa.
  if (new Set(brutos).size > MAX_DEPENDENCIAS) return { erro: `dependências demais (${new Set(brutos).size}; no máximo ${MAX_DEPENDENCIAS}): divida a proposta` };
  const deps = [];
  for (const id of listaDeIds(brutos)) {
    const r = resolverDependencia(e, id);
    if (!r) return { erro: `a dependência ${id} não existe no épico ${e.id} (use o id de uma proposta ou de um ticket que já existe)` };
    if (!deps.includes(r.id)) deps.push(r.id);
  }
  const n = Math.max(1, e.proximaProposta ?? 1);
  const p = propostaVazia(`p${n}`, tit);
  p.descricao = String(descricao ?? "").replace(/\r\n?/g, "\n").trim();
  p.depende = deps;
  p.criado = agora;
  return { epico: { ...e, proximaProposta: n + 1, propostas: [...propostas, p] }, proposta: p };
}

/**
 * Aprova a proposta: vira ticket "a fazer" com `origem: planejador`. As dependências que já são ticket vão em
 * `depende`; as que ainda são proposta ficam em `depende-pendente` e se ligam quando ela virar ticket. Quem esperava
 * por esta proposta (ticket pendente ou outra proposta) passa a apontar o ticket novo. Devolve `{ epico, ticket }` ou
 * `{ erro }`.
 */
export function aprovarProposta(e, id, { agora = "" } = {}) {
  const propostas = e.propostas ?? [];
  const p = propostas.find((x) => x.id === id);
  if (!p) return { erro: `a proposta ${id} não existe no épico ${e.id}` };
  const depende = [];
  const pendente = [];
  for (const d of p.depende) {
    const r = resolverDependencia(e, d);
    if (r?.tipo === "ticket") depende.includes(r.id) || depende.push(r.id);
    else if (r?.tipo === "proposta") pendente.includes(r.id) || pendente.push(r.id);
  }
  const t = ticketVazio(proximoId(e), linha(p.titulo, MAX_TITULO));
  t.descricao = p.descricao;
  t.origem = "planejador";
  t.proposta = p.id;
  t.depende = depende;
  t.dependePendente = pendente;
  t.aviso = p.aviso;
  t.desde = agora;
  const tickets = e.tickets.map((x) => (x.dependePendente.includes(id)
    ? { ...x, dependePendente: x.dependePendente.filter((d) => d !== id), depende: listaDeIds([...x.depende, t.id]) }
    : x));
  const restantes = propostas.filter((x) => x.id !== id).map((x) => (x.depende.includes(id)
    ? { ...x, depende: listaDeIds(x.depende.map((d) => (d === id ? t.id : d))) }
    : x));
  return { epico: { ...e, tickets: [...tickets, t], propostas: restantes }, ticket: t };
}

/**
 * Descarta a proposta (some do épico). Quem dependia dela (ticket pendente ou outra proposta) perde a dependência e
 * ganha um aviso na linha. Devolve `{ epico, avisados }` (ids) ou `{ erro }`.
 */
export function descartarProposta(e, id) {
  const propostas = e.propostas ?? [];
  if (!propostas.some((x) => x.id === id)) return { erro: `a proposta ${id} não existe no épico ${e.id}` };
  const aviso = `a dependência ${id} foi descartada antes de virar ticket`;
  const avisados = [];
  const tickets = e.tickets.map((x) => {
    if (!x.dependePendente.includes(id)) return x;
    avisados.push(x.id);
    return { ...x, dependePendente: x.dependePendente.filter((d) => d !== id), aviso };
  });
  const restantes = propostas.filter((x) => x.id !== id).map((x) => {
    if (!x.depende.includes(id)) return x;
    avisados.push(x.id);
    return { ...x, depende: x.depende.filter((d) => d !== id), aviso };
  });
  return { epico: { ...e, tickets, propostas: restantes }, avisados };
}

/**
 * As dependências do ticket que ainda não estão em "pronto": `[{ id, estado }]` (`estado: "proposta"` para a pendente;
 * `"sumiu"` para o id que não é ticket do épico).
 */
export function dependenciasAbertas(e, ticket) {
  const abertas = [];
  for (const id of ticket?.depende ?? []) {
    const d = e.tickets.find((t) => t.id === id);
    // Um id que não é ticket (apagado à mão, digitado errado) não conta como pronto.
    if (!d) abertas.push({ id, estado: "sumiu" });
    else if (d.estado !== "pronto") abertas.push({ id, estado: d.estado });
  }
  for (const id of ticket?.dependePendente ?? []) abertas.push({ id, estado: "proposta" });
  return abertas;
}

// ---------------------------------------------------------------------------------------------------------------
// Transições. Cada uma devolve `{ epico, mudou }` (épico novo; o de entrada não muda) ou `{ erro }`.

function comTicket(e, id) {
  const i = e.tickets.findIndex((t) => t.id === id);
  if (i < 0) return { erro: `o ticket ${id} não existe no épico ${e.id}` };
  return { i, t: { ...e.tickets[i], historico: [...e.tickets[i].historico] } };
}

const trocar = (e, i, t) => ({ ...e, tickets: e.tickets.map((x, j) => (j === i ? t : x)) });

function transitar(t, para, { agora, execucao = t.execucao, motivo = "" }) {
  t.historico = [...t.historico, historico(agora ?? "", t.estado, para, execucao, linha(motivo))].slice(-MAX_HISTORICO);
  t.estado = para;
  t.desde = agora ?? "";
  t.motivo = linha(motivo);
}

/** a fazer → andando, com o id de execução. Uma execução por ticket: outra execução é recusada; a mesma, sem efeito. */
export function iniciar(e, id, { execucao, terminal, worktree, branch, responsavel, agora, repos, worktrees, branches }) {
  if (!idValido(execucao)) return { erro: `execução inválida: ${JSON.stringify(execucao ?? "")}` };
  const term = linha(terminal);
  if (!term) return { erro: "falta o terminal da execução" };
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  if (t.estado === "andando") {
    if (t.execucao === execucao) return { epico: e, mudou: false };
    return { erro: `o ticket ${id} já tem execução viva (${t.execucao || "sem id"}, terminal ${t.terminal || "?"}); reconcilie antes` };
  }
  if (t.estado !== "a-fazer") return { erro: `o ticket ${id} está ${t.estado}; só começa de a-fazer` };
  // Dependência que não está pronta segura o ticket (M7): o gestor que ignorar a orientação é recusado aqui, antes de
  // lançar o trabalhador (o protocolo registra antes de lançar).
  const abertas = dependenciasAbertas(e, t);
  if (abertas.length) {
    const palavra = (d) => (d.estado === "proposta" ? "proposta ainda não aprovada" : d.estado === "sumiu" ? "não existe no épico" : d.estado);
    return { erro: `o ticket ${id} depende de ${abertas.map((d) => `${d.id} (${palavra(d)})`).join(", ")}: só começa quando todas estiverem em pronto` };
  }
  // Os repositórios (G02), conferidos antes de mudar qualquer coisa: a recusa não grava nada.
  const lr = repos !== undefined ? listaDeRepos(repos) : null;
  const efetivos = lr ? lr.repos : reposDoTicket(e, t);
  const recusa = recusaDeRepos(e, efetivos, lr?.invalidos ?? []);
  if (recusa) return { erro: recusa };
  const lw = worktrees !== undefined ? listaDePares(worktrees) : null;
  const lb = branches !== undefined ? listaDePares(branches) : null;
  const limite = Math.max(1, efetivos.length);
  if ((lw?.length ?? 0) > limite || (lb?.length ?? 0) > limite) {
    return { erro: `mais worktrees ou branches que repositórios (${limite}): passe --repos na mesma ordem` };
  }
  transitar(t, "andando", { agora, execucao });
  t.aviso = "";
  t.execucao = execucao;
  t.terminal = term;
  t.relato = "";
  // Repositórios novos sem pares novos: cada par antigo segue o seu repositório (HERDR-146). O repositório do par antigo
  // é o de reposDoTicket (o primeiro do épico quando o ticket não tem), antes e depois; sem nenhum, o par fica onde estava.
  const antigos = lr ? reposDoTicket(e, t) : [];
  const novos = lr ? reposDoTicket(e, { repos: lr.repos }) : [];
  const realinhar = (l) => (antigos.length && novos.length ? novos.map((r) => (antigos.includes(r) ? (l[antigos.indexOf(r)] ?? "") : "")) : l);
  if (lr) t.repos = lr.repos;
  t.worktrees = lw ?? realinhar([...(t.worktrees ?? [])]);
  t.branches = lb ?? realinhar([...(t.branches ?? [])]);
  // A forma antiga (um par só) troca o par 0, como antes sobrescrevia.
  if (!lw && worktree !== undefined && linha(worktree)) t.worktrees[0] = linha(worktree);
  if (!lb && branch !== undefined && linha(branch)) t.branches[0] = linha(branch);
  for (const l of [t.worktrees, t.branches]) for (let j = 0; j < l.length; j++) l[j] ??= "";
  comPrimeiroPar(t);
  if (responsavel !== undefined && linha(responsavel)) t.responsavel = linha(responsavel);
  return { epico: trocar(e, i, t), mudou: true };
}

/** Aponta o relato da execução corrente (o arquivo já foi gravado por quem chama). Repetir não muda nada. */
export function registrarRelato(e, id, { execucao }) {
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  // Pronto é fim: um relato novo (repetido ou atrasado) não reescreve o resultado que o gestor já aceitou.
  if (t.estado === "pronto") return { erro: `o ticket ${id} já está pronto: o relato não muda mais` };
  if (!t.execucao || t.execucao !== execucao) {
    return { erro: `a execução ${execucao} não é a corrente do ticket ${id} (${t.execucao || "nenhuma"}, estado ${t.estado})` };
  }
  const caminho = caminhoDoRelato(e.id, t.id, execucao);
  if (t.relato === caminho) return { epico: e, mudou: false };
  t.relato = caminho;
  return { epico: trocar(e, i, t), mudou: true };
}

/**
 * Muda o estado. `temRelato`: o relato da execução corrente está gravado (quem chama confere o arquivo). Revisão e
 * pronto exigem relato. Com `execucao`, só move se ela for a corrente (trabalhador velho não mexe no ticket).
 */
export function mover(e, id, { para: bruto, execucao, motivo, temRelato, agora }) {
  const para = normalizarEstado(bruto);
  if (!para) return { erro: `estado desconhecido: ${bruto} (use ${ESTADOS.join(", ")})` };
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  if (execucao !== undefined && execucao !== t.execucao) {
    return { erro: `a execução ${execucao} não é a corrente do ticket ${id} (${t.execucao || "nenhuma"})` };
  }
  if (para === t.estado) return { epico: e, mudou: false };
  if (para === "andando") return { erro: "para andar, use iniciar (com o id de execução)" };
  if (!transicaoValida(t.estado, para)) return { erro: `transição inválida: ${t.estado} → ${para}` };
  if (COM_RELATO.includes(para)) {
    if (!t.execucao || !temRelato) return { erro: `o ticket ${id} não tem relato gravado da execução corrente; use relatar antes de ${para}` };
    t.relato = caminhoDoRelato(e.id, t.id, t.execucao);
  }
  const de = t.estado;
  transitar(t, para, { agora, motivo });
  if (SEM_EXECUCAO.includes(para)) {
    t.execucao = "";
    t.terminal = "";
    t.relato = "";
  }
  if (de === "bloqueado" && para === "a-fazer") t.voltas = 0;
  return { epico: trocar(e, i, t), mudou: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Reconciliação com os terminais do `hc` e as worktrees

const vivo = (term) => term && typeof term === "object" && term.state !== "finished" && typeof term.exit_code !== "number";
const semBarraNoFim = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

/**
 * `(worktree, repo) => true` quando a worktree sumiu, pelo que veio em `worktrees`; null para não conferir. Com o mapa,
 * o par de repositório explícito confere só na lista dele; o implícito (`repo` vazio), na união de todos, e só sai
 * quando todo repositório do épico respondeu.
 */
function worktreeSumiu(e, worktrees) {
  if (!worktrees) return null;
  if (Array.isArray(worktrees)) {
    const plana = new Set(worktrees.map(semBarraNoFim));
    return (w) => !plana.has(semBarraNoFim(w));
  }
  const entradas = worktrees instanceof Map ? [...worktrees] : typeof worktrees === "object" ? Object.entries(worktrees) : [];
  const porRepo = new Map(entradas.map(([r, l]) => [semBarraNoFim(String(r)), Array.isArray(l) ? new Set(l.map(semBarraNoFim)) : null]));
  const esperados = (e.repos ?? []).length ? e.repos : [...porRepo.keys()];
  const todosResponderam = esperados.length > 0 && esperados.every((r) => porRepo.get(r) instanceof Set);
  return (w, repo) => {
    const c = semBarraNoFim(w);
    if (repo) {
      const l = porRepo.get(semBarraNoFim(repo));
      return l instanceof Set && !l.has(c);
    }
    return todosResponderam && [...porRepo.values()].every((l) => !l?.has(c));
  };
}

/**
 * Confere o épico com o que está vivo. `terminais`: a lista de `hc ls --json` (ou `terminals()`, com `labels`);
 * `worktrees`: caminhos existentes, uma lista plana (vale para todos os pares) ou um `Map`/objeto `repo -> caminhos[] |
 * null` (G02: cada par confere só no seu repositório; repo ausente ou null não limpa nada dele), ou null para não conferir; `relatosGravados`: Set de "<ticket>-<execucao>" com
 * arquivo de relato. Ticket andando com terminal morto: com relato vai a revisão; sem relato volta a fazer (ou
 * bloqueado depois de `maxVoltas` voltas). Execução que ficou registrada fora de "andando" é limpa. Devolve
 * `{ epico, mudancas, orfaos }`; `orfaos` são terminais vivos com o rótulo deste épico que nenhum ticket andando usa.
 */
export function reconciliar(e, { terminais, worktrees = null, relatosGravados, maxVoltas = MAX_VOLTAS, agora }) {
  const vivos = new Set();
  for (const term of terminais) {
    if (!vivo(term)) continue;
    if (typeof term.address === "string") vivos.add(term.address);
    if (typeof term.name === "string") vivos.add(term.name);
  }
  const sumiu = worktreeSumiu(e, worktrees);
  const mudancas = [];
  const tickets = e.tickets.map((orig) => {
    const t = { ...orig, historico: [...orig.historico] };
    const de = t.estado;
    let motivo = "";
    if (t.estado === "andando" && !(t.terminal && vivos.has(t.terminal))) {
      const terminal = t.terminal || "?";
      if (t.execucao && relatosGravados.has(`${t.id}-${t.execucao}`)) {
        motivo = `o terminal ${terminal} terminou com relato`;
        t.relato = caminhoDoRelato(e.id, t.id, t.execucao);
        transitar(t, "revisao", { agora, motivo });
      } else {
        const n = t.voltas + 1;
        const para = t.voltas >= maxVoltas ? "bloqueado" : "a-fazer";
        motivo = para === "bloqueado" ? `o terminal ${terminal} sumiu sem relato; voltou ${n} vezes` : `o terminal ${terminal} sumiu sem relato`;
        transitar(t, para, { agora, motivo });
        t.voltas = n;
        t.execucao = "";
        t.terminal = "";
        t.relato = "";
      }
    }
    if (SEM_EXECUCAO.includes(t.estado) && (t.execucao || t.terminal || t.relato)) {
      if (!motivo) motivo = "execução órfã limpa";
      t.execucao = "";
      t.terminal = "";
      t.relato = "";
    }
    if (sumiu && SEM_EXECUCAO.includes(t.estado)) {
      const wts = [...(t.worktrees ?? [])];
      const brs = [...(t.branches ?? [])];
      let limpou = false;
      wts.forEach((w, j) => {
        if (!w || !sumiu(w, (t.repos ?? [])[j] || "")) return;
        if (!motivo) motivo = `a worktree ${w} não existe mais`;
        wts[j] = "";
        if (j < brs.length) brs[j] = "";
        limpou = true;
      });
      if (limpou) {
        t.worktrees = wts;
        t.branches = brs;
        comPrimeiroPar(t);
      }
    }
    if (!motivo) return orig;
    mudancas.push({ ticket: t.id, de, para: t.estado, motivo });
    return t;
  });
  const novo = mudancas.length ? { ...e, tickets } : e;
  const emUso = new Set();
  const execucoesVivas = new Set();
  for (const t of novo.tickets) {
    if (t.estado !== "andando") continue;
    if (t.terminal) emUso.add(t.terminal);
    if (t.execucao) execucoesVivas.add(t.execucao);
  }
  const orfaos = [];
  for (const term of terminais) {
    if (!vivo(term) || !term.labels || term.labels["jsmd-herdr.epico"] !== e.id) continue;
    // O gestor e o planejador não usam ticket e não são órfãos.
    if (term.labels["jsmd-herdr.papel"] === "gestor" || term.labels["jsmd-herdr.papel"] === "planejador") continue;
    const exec = term.labels["jsmd-herdr.execucao"];
    if (emUso.has(term.address) || emUso.has(term.name) || (exec && execucoesVivas.has(exec))) continue;
    orfaos.push(term.address ?? term.name);
  }
  return { epico: novo, mudancas, orfaos };
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura para a vista e o gestor

/** O que a vista e o gestor leem: tudo menos descrição, instruções e o que não é do modelo. */
export function resumoDoTicket(t) {
  const { descricao: _d, extras: _x, soltas: _s, historico: h, ...resto } = t;
  return { ...resto, historico: h };
}

/** O resumo do épico (o `listar`): sem descrições, sem o texto das instruções (só se há) e SEM as propostas (M7). */
export function resumo(e) {
  return {
    id: e.id, titulo: e.titulo, pasta: e.pasta, fonte: e.fonte, criado: e.criado, temInstrucoes: Boolean(e.instrucoes),
    repos: [...(e.repos ?? [])], espaco: e.espaco ?? "", pastaGestor: e.pastaGestor ?? "", temContexto: Boolean(e.contexto),
    tickets: e.tickets.map(resumoDoTicket),
  };
}

/** A linha de uma proposta para a janela (sem a descrição). */
export function resumoDaProposta(p) {
  return { id: p.id, titulo: p.titulo, depende: [...p.depende], criado: p.criado, aviso: p.aviso };
}
