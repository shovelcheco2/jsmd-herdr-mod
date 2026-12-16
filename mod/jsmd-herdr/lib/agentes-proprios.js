// Agentes próprios (HERDR-124): um programa que o herdr vê como outro ganha nome e selo seus. O caso que abriu: o
// `empresa-claude` é um alias (`CLAUDE_CONFIG_DIR=~/.claude-empresa claude`), e para o herdr é o `claude` comum
// (mesmo processo, mesmo `app`). O que o diferencia é o ambiente do processo: a regra "VARIÁVEL=valor" é conferida no
// `/proc/<pid>/environ` do programa em primeiro plano do terminal (o `foreground.pid` do `terminals()`), lido uma vez
// por pid, na máquina do terminal. O selo é uma imagem (o logo da empresa) copiada para a casa do herdr-app e desenhada
// pequena no canto inferior esquerdo do ícone do programa (`iconeDoPrograma`, `vistas/ui.js`).
// Puro: a ponte (`agentes-proprios-do-mod.js`) liga ao `shared`, ao `readTextFile` e ao `terminals()`.
import { DADOS } from "./caminhos.js";

/** A configuração no `shared`: `{ itens: [{ id, nome, base, variavel, valor, selo }] }`. */
export const CHAVE = "jsmd-herdr.agentesProprios";
/** O que já se leu do ambiente de cada terminal: `{ [endereço]: { pid, vars: { NOME: valor | null } } }`. */
export const CHAVE_DOS_VISTOS = "jsmd-herdr.agentesProprios.vistos";
/** Onde os selos moram, relativo à casa do herdr-app (o `image()` lê dali). */
export const PASTA_DOS_SELOS = `${DADOS}/selos`;

const MAX_ITENS = 20;
const RE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const RE_BASE = /^[a-z0-9][a-z0-9._-]{0,40}$/;
const RE_VARIAVEL = /^[A-Za-z_][A-Za-z0-9_]{0,80}$/;
const EXTENSOES = { svg: "svg", png: "png", jpg: "jpg", jpeg: "jpg", webp: "webp" };
const RE_SELO = /^[A-Za-z0-9._/-]{1,200}\.(svg|png|jpg|webp)$/;

const ehObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const texto = (x, max) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);
const seloValido = (s) => typeof s === "string" && RE_SELO.test(s) && !s.startsWith("/") && !s.split("/").includes("..") ? s : null;

function item(x) {
  if (!ehObjeto(x)) return null;
  const nome = texto(x.nome, 40);
  const valor = typeof x.valor === "string" && x.valor.trim() ? x.valor.trim().slice(0, 300) : null;
  if (typeof x.id !== "string" || !RE_ID.test(x.id) || !nome || typeof x.base !== "string" || !RE_BASE.test(x.base)
    || typeof x.variavel !== "string" || !RE_VARIAVEL.test(x.variavel) || !valor) return null;
  return { id: x.id, nome, base: x.base, variavel: x.variavel, valor, selo: seloValido(x.selo) };
}

/** A configuração limpa: o inválido e o id repetido saem; selo só relativo à casa, sem `..`. */
export function normalizarConfig(raw) {
  const itens = [];
  for (const x of ehObjeto(raw) && Array.isArray(raw.itens) ? raw.itens : []) {
    const i = item(x);
    if (i && !itens.some((o) => o.id === i.id) && itens.length < MAX_ITENS) itens.push(i);
  }
  return { itens };
}

/** "VARIÁVEL=valor" → `{ variavel, valor }`, ou `{ erro }`. */
export function lerRegra(regra) {
  const s = String(regra ?? "").trim();
  const i = s.indexOf("=");
  const variavel = i > 0 ? s.slice(0, i).trim() : "";
  const valor = i > 0 ? s.slice(i + 1).trim() : "";
  if (!RE_VARIAVEL.test(variavel) || !valor) return { erro: "A regra é VARIÁVEL=valor (ex.: CLAUDE_CONFIG_DIR=~/.claude-empresa)." };
  return { variavel, valor };
}

const slug = (nome) => nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "agente";

/**
 * Grava um agente próprio (novo, ou o do `id`). `selo`: o caminho já copiado para a casa (`arquivoDoSelo`), ou null.
 * Devolve `{ config, erro, id }`; com erro, a configuração de antes.
 * @param {any} config
 * @param {{ id?: string | null, nome: string, base: string, regra: string, selo?: string | null }} dados
 */
export function salvarAgente(config, { id = null, nome, base, regra, selo = null }) {
  const cfg = normalizarConfig(config);
  const falha = (erro) => ({ config: cfg, erro, id });
  const n = texto(nome, 40);
  if (!n) return falha("Dê um nome ao agente (ex.: Claude da Empresa).");
  const b = String(base ?? "").trim();
  if (!RE_BASE.test(b)) return falha("O programa é a chave dele no herdr (ex.: claude, codex).");
  const r = lerRegra(regra);
  if (r.erro) return falha(r.erro);
  let novoId = id && cfg.itens.some((i) => i.id === id) ? id : null;
  if (!novoId) {
    if (cfg.itens.length >= MAX_ITENS) return falha(`No máximo ${MAX_ITENS} agentes próprios.`);
    const raiz = slug(n);
    novoId = raiz;
    for (let k = 2; cfg.itens.some((i) => i.id === novoId); k++) novoId = `${raiz}-${k}`;
  }
  const novo = { id: novoId, nome: n, base: b, variavel: r.variavel, valor: r.valor, selo: seloValido(selo) };
  const itens = cfg.itens.some((i) => i.id === novoId) ? cfg.itens.map((i) => (i.id === novoId ? novo : i)) : [...cfg.itens, novo];
  return { config: { itens }, erro: null, id: novoId };
}

export const removerAgente = (config, id) => ({ itens: normalizarConfig(config).itens.filter((i) => i.id !== id) });

/** As variáveis que as regras pedem, sem repetir, na ordem. */
export const variaveisDe = (itens) => [...new Set((itens ?? []).map((i) => i.variavel))];

/** Do texto do `/proc/<pid>/environ` (separado por NUL), só o HOME e as variáveis pedidas (null: não tem). */
export function lerAmbiente(environ, nomes) {
  const quero = new Set(["HOME", ...(nomes ?? [])]);
  const vars = Object.fromEntries([...quero].map((n) => [n, null]));
  for (const par of String(environ ?? "").split("\0")) {
    const i = par.indexOf("=");
    if (i > 0 && quero.has(par.slice(0, i))) vars[par.slice(0, i)] = par.slice(i + 1);
  }
  return vars;
}

const semBarraNoFim = (s) => (s.length > 1 ? s.replace(/\/+$/, "") : s);
/** O valor da regra bate com o do processo? `~` e `~/` usam o HOME do próprio processo (vale em outra máquina). */
function bate(atual, regra, home) {
  if (atual == null) return false;
  let esperado = regra;
  if (home && (regra === "~" || regra.startsWith("~/"))) esperado = `${home.replace(/\/+$/, "")}${regra.slice(1)}`;
  return semBarraNoFim(atual) === semBarraNoFim(esperado);
}

/** O primeiro agente próprio da base `chave` cuja regra bate com as variáveis lidas, ou null. */
export function casar(itens, chave, vars) {
  for (const i of itens ?? []) if (i.base === chave && bate(vars?.[i.variavel], i.valor, vars?.HOME)) return i;
  return null;
}

/** O Program do herdr com o nome e o selo do agente próprio (o resto fica: ícone, cor, tile). */
export const comSelo = (programa, i) => ({ ...programa, name: i.nome, selo: i.selo, proprio: i.id });

/** Os vistos só dos terminais que ainda vivem. */
export const podarVistos = (vistos, vivos) => {
  const v = new Set(vivos ?? []);
  return Object.fromEntries(Object.entries(ehObjeto(vistos) ? vistos : {}).filter(([k]) => v.has(k)));
};

/** A máquina do endereço de um terminal (`maq/t3` → `maq`; o desta máquina, sem barra → null). */
const maquinaDe = (endereco) => (endereco.includes("/") ? endereco.split("/")[0] : null);

/**
 * O reconhecedor: `programa(program, endereco)` devolve o Program com selo quando o terminal é de um agente próprio, e
 * o mesmo Program enquanto não sabe (a leitura do ambiente é assíncrona: quando grava o visto, o `shared` acorda as
 * vistas). Sem configuração, nem olha o terminal.
 * Recebe: `config()`, `vistos()`, `gravarVisto(endereco, { pid, vars })`, `lerAmbienteDe(pid, maquina)` (texto ou
 * null), `terminais()` (os do `terminals()`, com `foreground.pid`) e `checando()`.
 */
export function criarReconhecedor({ config, vistos, gravarVisto, lerAmbienteDe, terminais, checando }) {
  const lendo = new Set();
  let indice = { de: null, mapa: new Map() };
  const terminalDe = (endereco) => {
    const lista = terminais() ?? [];
    if (indice.de !== lista) indice = { de: lista, mapa: new Map(lista.map((t) => [t?.address, t])) };
    return indice.mapa.get(endereco);
  };
  return {
    programa(programa, endereco) {
      if (!programa || typeof endereco !== "string" || !endereco) return programa;
      const itens = config().itens;
      if (!itens.length) return programa;
      const daBase = itens.filter((i) => i.base === programa.key);
      if (!daBase.length) return programa;
      const pid = terminalDe(endereco)?.foreground?.pid;
      if (!Number.isInteger(pid) || pid <= 0) return programa;
      const nomes = variaveisDe(itens);
      const visto = vistos()?.[endereco];
      if (visto && visto.pid === pid && ehObjeto(visto.vars) && nomes.every((n) => n in visto.vars)) {
        const i = casar(daBase, programa.key, visto.vars);
        return i ? comSelo(programa, i) : programa;
      }
      const chave = `${endereco}|${pid}|${nomes.join(",")}`;
      if (lendo.has(chave) || checando()) return programa;
      lendo.add(chave);
      Promise.resolve()
        .then(() => lerAmbienteDe(pid, maquinaDe(endereco)))
        .catch(() => null)
        .then((environ) => gravarVisto(endereco, { pid, vars: lerAmbiente(environ, nomes) }))
        .catch(() => {})
        .finally(() => lendo.delete(chave));
      return programa;
    },
  };
}

/** O id do provedor de um agente próprio na vista Agentes (não colide com os dos plugins nem com os personalizados). */
export const idDoProvedor = (id) => `proprio-${id}`;

/**
 * Os agentes próprios como provedores da vista Agentes: cada um copia o provedor da base (ícone, cor, se tem leitor) e
 * ganha nome, selo e `proprio` (a base e a regra, que a fonte põe no ambiente do comando). Sem provedor da base (um
 * programa que não tem plugin), não entra. A chave de API e as esperas do delegate são da base: não vêm junto.
 */
export function provedoresProprios(base, itens) {
  return (itens ?? []).flatMap((i) => {
    const b = (base ?? []).find((p) => p.id === i.base);
    if (!b) return [];
    const { chave: _c, nota: _n, ...resto } = b;
    return [{ ...resto, id: idDoProvedor(i.id), nome: i.nome, agente: null, selo: i.selo, proprio: { id: i.id, base: b.id, variavel: i.variavel, valor: i.valor } }];
  });
}

/** O valor da regra com `~` trocado pela casa (para pôr no ambiente de um comando nesta máquina). */
export const valorExpandido = (valor, casa) => (valor === "~" || valor.startsWith("~/") ? `${String(casa).replace(/\/+$/, "")}${valor.slice(1)}` : valor);

/** A extensão aceita para o selo (pelo nome do arquivo), ou null. */
export function extensaoDoSelo(caminho) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(caminho ?? ""));
  return m ? EXTENSOES[m[1].toLowerCase()] ?? null : null;
}

/** Onde o selo copiado mora, relativo à casa. O número muda a cada troca: a plataforma guarda a imagem pelo caminho. */
export const arquivoDoSelo = (id, ext, n) => `${PASTA_DOS_SELOS}/${id}-${n}.${ext}`;

const numeroDe = (s) => {
  const n = Number.parseFloat(String(s ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};
const LADO = 64;

/**
 * O SVG com tamanho próprio pequeno (o lado maior com 64), mantendo a proporção e o desenho (`viewBox` do original,
 * ou feito do width/height). A imagem vai para o atlas da GPU no tamanho próprio (pesquisa 6.27): um logo de 2048 px
 * ocuparia o atlas à toa. Null se não é SVG ou não tem tamanho nenhum.
 */
export function normalizarSvg(fonte) {
  const s = String(fonte ?? "");
  const m = /<svg\b[^>]*>/i.exec(s);
  if (!m) return null;
  const tag = m[0];
  const attr = (nome) => new RegExp(`\\s${nome}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] ?? null;
  let viewBox = attr("viewBox");
  let w;
  let h;
  const vb = viewBox?.trim().split(/[\s,]+/).map(Number);
  if (vb?.length === 4 && vb[2] > 0 && vb[3] > 0) [w, h] = [vb[2], vb[3]];
  else {
    w = numeroDe(attr("width"));
    h = numeroDe(attr("height"));
    if (!w || !h) return null;
    viewBox = `0 0 ${w} ${h}`;
  }
  const escala = LADO / Math.max(w, h);
  const [lw, lh] = [Math.max(1, Math.round(w * escala)), Math.max(1, Math.round(h * escala))];
  let nova = tag.replace(/\s(width|height|viewBox)\s*=\s*["'][^"']*["']/gi, "");
  const fim = nova.endsWith("/>") ? "/>" : ">";
  nova = `${nova.slice(0, -fim.length).trimEnd()} viewBox="${viewBox}" width="${lw}" height="${lh}"${fim}`;
  return s.slice(0, m.index) + nova + s.slice(m.index + tag.length);
}
