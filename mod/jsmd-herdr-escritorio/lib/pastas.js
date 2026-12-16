// Cópia de mod/jsmd-herdr/lib/pastas.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Pastas do jsmd-herdr (M1): agrupam espaços por arrasto (atribuição) ou por regra (caminho, repositório, máquina).
import { lerGuardados, removerGuardado } from "./guardados.js";
// Módulo puro: sem herdr nem calço. As funções devolvem estado novo e nunca alteram o recebido; as de edição lançam
// Error com mensagem para a pessoa quando não dá. O estado vai no shared `jsmd-herdr.pastas` (formato `v: 1`).

export const CORES = ["ansi1", "ansi2", "ansi3", "ansi4", "ansi5", "ansi6", "ansi9", "ansi10", "ansi11", "ansi12", "ansi13", "ansi14"];
const COR_PADRAO = "ansi4";
const ID = /^p-[A-Za-z0-9][A-Za-z0-9-]{0,60}$/;
const LETRAS = "abcdefghijklmnopqrstuvwxyz0123456789";

const semBarra = (c) => String(c).replace(/\/+$/, "") || "/";
const txt = (v) => typeof v === "string" && v !== "";
const maq = (m) => (typeof m === "string" ? m : null);

/** Gerador de id padrão: `p-` + 8 letras/dígitos. Nos testes, injete o seu. */
export function gerarIdPasta() {
  let s = "p-";
  for (let i = 0; i < 8; i++) s += LETRAS[Math.floor(Math.random() * LETRAS.length)];
  return s;
}

/**
 * A chave de um espaço: [máquina, "id:<id>"]. O id sobrevive ao reinício da janela e do core (medido no B2 da issue
 * #1), e dois espaços da mesma pasta não dividem mais atribuição, dobra, ordem, arquivadas nem guardado.
 */
export function chaveDoEspaco(s) {
  return JSON.stringify([s?.machine ?? null, `id:${s?.id}`]);
}

/**
 * A chave antiga (até a v0.2.0): [máquina, pasta sem barra final], ou a do id sem pasta. Só serve de padrão para um
 * espaço novo na mesma pasta (o reaberto); `lib/chaves-espaco.js` a converte e a apaga.
 */
export function chaveAntigaDoEspaco(s) {
  return s?.folder ? JSON.stringify([s?.machine ?? null, semBarra(s.folder)]) : chaveDoEspaco(s);
}

/** A chave é do formato novo (`[máquina, "id:…"]`)? */
export function ehChaveDeId(chave) {
  try {
    const v = JSON.parse(chave);
    return Array.isArray(v) && v.length === 2 && typeof v[1] === "string" && v[1].startsWith("id:");
  } catch {
    return false;
  }
}

export function chaveDaPasta(maquina, caminho) {
  return JSON.stringify([maquina ?? null, semBarra(caminho ?? "")]);
}

/** `caminho` está em `raiz` ou é a própria `raiz`. "/" contém tudo; "/a" não contém "/ab". */
export function dentro(caminho, raiz) {
  if (!txt(caminho) || !txt(raiz)) return false;
  const r = semBarra(raiz);
  const c = semBarra(caminho);
  return r === "/" || c === r || c.startsWith(r + "/");
}

/**
 * `*` num trecho do caminho casa qualquer nome daquele nível (sem atravessar `/`; `cliente-*` casa `cliente-a`).
 * Devolve o comprimento da regra sem os `*` se `caminho` está dentro dela, senão null. Sem `*`, é `dentro` comum.
 */
export function casaCaminho(caminho, regra) {
  if (!txt(caminho) || !txt(regra)) return null;
  if (!regra.includes("*")) return dentro(caminho, regra) ? semBarra(regra).length : null;
  const r = semBarra(regra).split("/");
  const c = semBarra(caminho).split("/");
  if (c.length < r.length) return null;
  for (let i = 0; i < r.length; i++) {
    const t = r[i];
    if (!t.includes("*")) {
      if (t !== c[i]) return null;
      continue;
    }
    const re = new RegExp("^" + t.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
    if (!re.test(c[i])) return null;
  }
  return semBarra(regra).replace(/\*/g, "").length;
}

/** Uma regra válida e normalizada, ou null. */
function normalizarRegra(r) {
  if (!r || typeof r !== "object") return null;
  if (r.tipo === "caminho" && txt(r.caminho)) return { tipo: "caminho", caminho: semBarra(r.caminho), maquina: maq(r.maquina) };
  if (r.tipo === "repo" && txt(r.repo)) return { tipo: "repo", repo: r.repo };
  if (r.tipo === "maquina") return { tipo: "maquina", maquina: maq(r.maquina) };
  return null;
}

const mesmaRegra = (a, b) => a.tipo === b.tipo && a.caminho === b.caminho && a.repo === b.repo && (a.maquina ?? null) === (b.maquina ?? null);

const nomeValido = (n) => String(n ?? "").trim().slice(0, 40);

/** O estado gravado, corrigido. Nunca lança. */
export function lerPastas(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const vistos = new Set();
  const pastas = [];
  for (const p of Array.isArray(r.pastas) ? r.pastas : []) {
    if (!p || typeof p.id !== "string" || !ID.test(p.id) || vistos.has(p.id)) continue;
    vistos.add(p.id);
    const regras = [];
    for (const x of Array.isArray(p.regras) ? p.regras : []) {
      const n = normalizarRegra(x);
      if (n && !regras.some((o) => mesmaRegra(o, n))) regras.push(n);
    }
    pastas.push({
      id: p.id,
      nome: nomeValido(p.nome) || "Pasta",
      cor: CORES.includes(p.cor) ? p.cor : COR_PADRAO,
      dobrada: p.dobrada === true,
      regras,
    });
  }
  const atribuicoes = {};
  if (r.atribuicoes && typeof r.atribuicoes === "object" && !Array.isArray(r.atribuicoes)) {
    for (const [k, v] of Object.entries(r.atribuicoes)) {
      if (v === null || (typeof v === "string" && vistos.has(v))) atribuicoes[k] = v;
    }
  }
  const migrados = (Array.isArray(r.migrados) ? r.migrados : []).filter((m, i, a) => typeof m === "string" && a.indexOf(m) === i);
  const espacosDobrados = (Array.isArray(r.espacosDobrados) ? r.espacosDobrados : []).filter((k, i, a) => typeof k === "string" && a.indexOf(k) === i);
  const guardados = lerGuardados(r.guardados);
  return { v: 1, pastas, atribuicoes, migrados, espacosDobrados, guardados };
}

/**
 * Onde o espaço mora: `s.folder` se tem; senão o cwd do primeiro painel com terminal de uma aba do espaço
 * (`paineis` = panes(): { tab, terminal, cwd }); senão `casa`.
 */
export function caminhoDoEspaco(s, paineis, casa) {
  if (s?.folder) return s.folder;
  const abas = new Set((s?.tabs ?? []).map((t) => t?.id));
  const p = (paineis ?? []).find((x) => x && abas.has(x.tab) && x.terminal && txt(x.cwd));
  return p ? p.cwd : casa;
}

const TIPO_ORDEM = { caminho: 0, repo: 1, maquina: 2 };

/**
 * A pasta de um espaço. `repo` = { id, topo } | null. O arrasto (inclusive null) vence tudo; depois, a regra mais
 * específica. Empate: caminho antes de repo, depois a pasta que vem antes na ordem.
 * @param {any} estado
 * @param {any} s
 * @param {{ caminho?: string | null, repo?: { id: string, topo: string } | null }} [contexto]
 */
export function pastaDoEspaco(estado, s, { caminho = null, repo = null } = {}) {
  // Pelo id; a chave antiga vale até a migração a converter (sem um desenho com o espaço fora da pasta).
  const at = estado?.atribuicoes ?? {};
  const chave = Object.hasOwn(at, chaveDoEspaco(s)) ? chaveDoEspaco(s) : chaveAntigaDoEspaco(s);
  if (Object.hasOwn(at, chave)) {
    const v = at[chave];
    if (v === null) return { pasta: null, por: "arrasto" };
    if ((estado.pastas ?? []).some((p) => p.id === v)) return { pasta: v, por: "arrasto" };
  }
  const maquina = s?.machine ?? null;
  /** @type {{ peso: number, tipo: number, id: string } | null} */
  let melhor = null;
  for (const p of estado?.pastas ?? []) {
    for (const r of p.regras ?? []) {
      let peso = null;
      if (r.tipo === "caminho") {
        if ((r.maquina ?? null) === maquina) peso = casaCaminho(caminho, r.caminho);
      } else if (r.tipo === "repo") {
        if (repo && repo.id === r.repo && txt(repo.topo)) peso = semBarra(repo.topo).length;
      } else if (r.tipo === "maquina") {
        if ((r.maquina ?? null) === maquina) peso = -1;
      }
      if (peso === null) continue;
      // `>` estrito: em empate total fica a primeira pasta (a que já estava como melhor).
      const c = { peso, tipo: TIPO_ORDEM[r.tipo], id: p.id };
      if (!melhor || c.peso > melhor.peso || (c.peso === melhor.peso && c.tipo < melhor.tipo)) melhor = c;
    }
  }
  return melhor ? { pasta: melhor.id, por: ["caminho", "repo", "maquina"][melhor.tipo] } : { pasta: null, por: null };
}

// --- Edição ---

function achar(estado, id) {
  const i = estado.pastas.findIndex((p) => p.id === id);
  if (i < 0) throw new Error("Pasta não encontrada.");
  return i;
}

const trocar = (estado, id, f) => ({ ...estado, pastas: estado.pastas.map((p) => (p.id === id ? f(p) : p)) });

function checarNome(estado, nome, exceto = null) {
  const n = nomeValido(nome);
  if (!n) throw new Error("Dê um nome à pasta.");
  if (estado.pastas.some((p) => p.id !== exceto && p.nome.toLowerCase() === n.toLowerCase())) throw new Error(`Já existe uma pasta "${n}".`);
  return n;
}

export function criarPasta(estado, { nome, cor } = {}, gerarId = gerarIdPasta) {
  const n = checarNome(estado, nome);
  let id = gerarId();
  for (let i = 0; estado.pastas.some((p) => p.id === id); i++) {
    if (i > 100) throw new Error("Não foi possível criar a pasta.");
    id = gerarId();
  }
  const pasta = { id, nome: n, cor: CORES.includes(cor) ? cor : COR_PADRAO, dobrada: false, regras: [] };
  return { ...estado, pastas: [...estado.pastas, pasta] };
}

export function renomearPasta(estado, id, nome) {
  achar(estado, id);
  const n = checarNome(estado, nome, id);
  return trocar(estado, id, (p) => ({ ...p, nome: n }));
}

export function mudarCor(estado, id, cor) {
  achar(estado, id);
  if (!CORES.includes(cor)) throw new Error("Cor inválida.");
  return trocar(estado, id, (p) => ({ ...p, cor }));
}

export function dobrarPasta(estado, id, dobrada) {
  achar(estado, id);
  return trocar(estado, id, (p) => ({ ...p, dobrada: Boolean(dobrada) }));
}

/**
 * Recolhe ou expande um espaço na barra (`chave` = `chaveDoEspaco`, o id, estável entre reinícios): dois espaços da
 * mesma pasta dobram cada um por si. A chave de um espaço fechado fica (o guardado reaberto a leva, `transferirChave`
 * em lib/chaves-espaco.js); sozinha ela não desenha nada.
 */
export function dobrarEspaco(estado, chave, dobrado) {
  const set = new Set(Array.isArray(estado.espacosDobrados) ? estado.espacosDobrados : []);
  if (dobrado) set.add(chave);
  else set.delete(chave);
  const espacosDobrados = [...set];
  if (igualDobrados(estado.espacosDobrados, espacosDobrados)) return estado;
  return { ...estado, espacosDobrados };
}

export function espacoEstaDobrado(estado, chave) {
  return Array.isArray(estado?.espacosDobrados) && estado.espacosDobrados.includes(chave);
}

const igualDobrados = (a, b) => {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  return x.length === y.length && x.every((k, i) => k === y[i]);
};

/** Apaga a pasta com as regras dela e as atribuições a ela: os espaços voltam às regras (ou ficam fora). */
export function apagarPasta(estado, id) {
  achar(estado, id);
  const atribuicoes = Object.fromEntries(Object.entries(estado.atribuicoes).filter(([, v]) => v !== id));
  return { ...estado, pastas: estado.pastas.filter((p) => p.id !== id), atribuicoes };
}

export function moverPasta(estado, id, indice) {
  const de = achar(estado, id);
  const para = Math.max(0, Math.min(estado.pastas.length - 1, Math.trunc(Number(indice)) || 0));
  const pastas = [...estado.pastas];
  const [p] = pastas.splice(de, 1);
  pastas.splice(para, 0, p);
  return { ...estado, pastas };
}

/** O arrasto: o espaço vai para a pasta, ou para "fora de pasta" (null), que vence as regras. */
export function atribuir(estado, chave, idOuNull) {
  if (idOuNull !== null) achar(estado, idOuNull);
  return { ...estado, atribuicoes: { ...estado.atribuicoes, [chave]: idOuNull } };
}

/** Volta o espaço às regras. */
export function soltarAtribuicao(estado, chave) {
  if (!Object.hasOwn(estado.atribuicoes, chave)) return estado;
  const { [chave]: _fora, ...atribuicoes } = estado.atribuicoes;
  return { ...estado, atribuicoes };
}

/** A mesma regra fica numa pasta só: se estava em outra, sai de lá. */
export function adicionarRegra(estado, id, regra) {
  achar(estado, id);
  const r = normalizarRegra(regra);
  if (!r) throw new Error("Regra inválida.");
  return {
    ...estado,
    pastas: estado.pastas.map((p) => {
      const sem = p.regras.filter((o) => !mesmaRegra(o, r));
      return p.id === id ? { ...p, regras: [...sem, r] } : sem.length === p.regras.length ? p : { ...p, regras: sem };
    }),
  };
}

export function removerRegra(estado, id, indice) {
  const i = achar(estado, id);
  if (!Number.isInteger(indice) || indice < 0 || indice >= estado.pastas[i].regras.length) throw new Error("Regra não encontrada.");
  return trocar(estado, id, (p) => ({ ...p, regras: p.regras.filter((_, k) => k !== indice) }));
}

// --- Migração dos perfis da H2f (`shared("as-perfis")`) ---

const ID_PERFIL = /^[a-z0-9][a-z0-9-]{0,40}$/;
const perfisValidos = (raw) => (raw && typeof raw === "object" && Array.isArray(raw.perfis) ? raw.perfis : []).filter((p) => p && typeof p.id === "string" && ID_PERFIL.test(p.id));

function nomeLivre(pastas, nome) {
  const usado = (n) => pastas.some((p) => p.nome.toLowerCase() === n.toLowerCase());
  if (!usado(nome)) return nome;
  for (let i = 2; ; i++) {
    const sufixo = ` (${i})`;
    const n = nome.slice(0, 40 - sufixo.length) + sufixo;
    if (!usado(n)) return n;
  }
}

/**
 * Cada perfil vira a pasta `p-h2f-<id>`: grupo vira atribuições (sem trocar as que já existem), máquina vira regra de
 * máquina. Pasta que já existe não é tocada, então rodar de novo (mesmo sem a marca) dá o mesmo resultado.
 */
export function migrarPerfis(estado, perfisRaw) {
  const perfis = perfisValidos(perfisRaw);
  if (estado.migrados.includes("h2f") || !perfis.length) return estado;
  const pastas = [...estado.pastas];
  const atribuicoes = { ...estado.atribuicoes };
  for (const p of perfis) {
    const id = `p-h2f-${p.id}`;
    if (pastas.some((x) => x.id === id)) continue;
    const base = nomeValido(p.nome) || p.id;
    const regras = p.tipo === "maquina" ? [{ tipo: "maquina", maquina: maq(p.maquina) }] : [];
    // Cores em rodízio, a partir de onde as pastas existentes pararam: pastas migradas não nascem todas iguais.
    pastas.push({ id, nome: nomeLivre(pastas, base), cor: CORES[(CORES.indexOf(COR_PADRAO) + pastas.length) % CORES.length], dobrada: false, regras });
    if (p.tipo !== "maquina") {
      for (const k of Array.isArray(p.espacos) ? p.espacos : []) {
        if (typeof k === "string" && !Object.hasOwn(atribuicoes, k)) atribuicoes[k] = id;
      }
    }
  }
  return { ...estado, pastas, atribuicoes, migrados: [...estado.migrados, "h2f"] };
}

/** O escopo inicial a partir do perfil ativo e dos últimos espaços por perfil da H2f. */
export function migrarEscopo(perfisRaw) {
  const perfis = perfisValidos(perfisRaw);
  const existe = (id) => perfis.some((p) => p.id === id);
  const raw = perfisRaw && typeof perfisRaw === "object" ? perfisRaw : {};
  const ultimo = {};
  if (raw.ultimo && typeof raw.ultimo === "object") {
    for (const [k, v] of Object.entries(raw.ultimo)) {
      if (typeof v !== "string") continue;
      if (k === "*") ultimo["*"] = v;
      else if (existe(k)) ultimo[`p-h2f-${k}`] = v;
    }
  }
  return { v: 1, escopo: typeof raw.ativo === "string" && existe(raw.ativo) ? `p-h2f-${raw.ativo}` : null, ultimo };
}

/**
 * De onde nasce o espaço novo de uma pasta, sem perguntar (como o herdr: a pasta do terminal em que você está).
 * Ordem: a primeira regra de caminho desta máquina (a "pasta inicial"); o terminal em foco, se ele é desta pasta (ou
 * se o espaço é fora de pasta, `pasta` null); o caminho do último espaço usado na pasta; a casa.
 */
export { removerGuardado };

export function pastaInicial({ pasta, cwdFocado, focadoNaPasta, caminhoLembrado, casa }) {
  const regra = (pasta?.regras ?? []).find((r) => r.tipo === "caminho" && (r.maquina ?? null) === null);
  if (regra) return regra.caminho;
  if (txt(cwdFocado) && (focadoNaPasta || !pasta)) return cwdFocado;
  if (txt(caminhoLembrado)) return caminhoLembrado;
  return casa;
}
