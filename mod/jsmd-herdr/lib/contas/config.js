// Configuração da vista Contas: quem aparece, em que ordem, de onde vêm as barras (o leitor ou quotas manuais),
// as quotas manuais e as barras escolhidas para a linha compacta. Porte do `normalizarConfig` do daemon
// (`daemon/src/provedores.ts`, `main`) e das ações da engrenagem de `herdr/mods/as-contas/main.js`. Módulo puro: a
// seção "Contas" das configurações usa estas funções e grava pelo `gravarConfigDasContas` de `lib/contas-do-mod.js`.
//
// Os provedores vêm do registro dos plugins (D79): o Claude é do núcleo e cada outro vem do plugin dele. A configuração
// de um provedor de plugin nosso que não está instalado NÃO se perde: normalizar guarda o item (dormente), ele só não
// aparece (`IDS_DOS_PLUGINS_NOSSOS`).
//
// D63: sem US$ nos medidores automáticos; a quota manual guarda a unidade que a pessoa digitou. Um provedor com
// `chave` (a DeepSeek) guarda só o caminho do arquivo da chave (`arquivo`), nunca a chave.
import { validarCaminhoDaChave } from "./chave.js";
import { IDS_DOS_PLUGINS_NOSSOS } from "../plugins.js";
import { registro } from "../registro.js";
import { provedoresProprios } from "../agentes-proprios.js";

// Os agentes próprios (HERDR-124) entram como provedores: a ponte (`lib/agentes-proprios-do-mod.js`) dá a lista.
let lerAgentesProprios = () => [];
/** Quem dá os agentes próprios (`{ id, nome, base, variavel, valor, selo }[]`); os testes trocam. */
export const usarAgentesProprios = (f) => void (lerAgentesProprios = typeof f === "function" ? f : () => []);

/**
 * Os provedores instalados, na ordem padrão: `{ id, nome, leitor, agente, programa, cor, saldo?, chave?, nota? }`.
 * `leitor`: tem fonte automática; `agente`: o nome no `delegate.sh` (as esperas); `programa`: o ícone da tabela de
 * programas do herdr-app; `saldo`: a fonte traz dinheiro, não limite.
 */
export function catalogo() {
  const base = registro().provedores.map(({ fonte: _f, plugin: _p, posicao: _o, leitura: _l, ...p }) => p);
  return [...base, ...provedoresProprios(base, lerAgentesProprios())];
}

/**
 * Ids que um provedor personalizado não pode tomar: o Claude, os instalados e os dos plugins nossos mesmo fora (para
 * não colidir quando o plugin voltar). São também os que a configuração guarda.
 */
export const idsReservados = () => new Set(["claude", ...IDS_DOS_PLUGINS_NOSSOS, ...catalogo().map((p) => p.id)]);
/** Os provedores instalados com leitor automático. */
export const comLeitor = () => new Set(catalogo().filter((p) => p.leitor).map((p) => p.id));
/** Quantas barras a linha compacta mostra. */
export const MAX_NA_LINHA = 2;

/** Os limiares do aviso de limite (HERDR-100), globais; cada um liga e desliga em `avisos.desligados`. */
export const LIMIARES = Object.freeze([80, 90, 95]);

export const CONFIG_VAZIA = Object.freeze({ itens: {}, personalizados: [] });

export function slug(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

const tsValido = (s) => {
  if (typeof s === "number") return Number.isFinite(s) && s > 86_400_000 ? s : undefined;
  if (typeof s !== "string" || !s.trim()) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 86_400_000 ? t : undefined;
};

/** A unidade como a pessoa digitou (D63), aparada; vazia some. */
export function lerUnidade(v) {
  if (typeof v !== "string") return undefined;
  const s = v.trim().slice(0, 12);
  return s || undefined;
}

/** `fonte`, ou o `modo` antigo ("assinatura" era o leitor; "quota", as quotas manuais). */
const lerFonte = (c) =>
  c.fonte === "auto" || c.fonte === "manual" ? c.fonte : c.modo === "assinatura" ? "auto" : c.modo === "quota" ? "manual" : undefined;

function lerQuotas(lista) {
  const quotas = [];
  const ids = new Set();
  for (const q of Array.isArray(lista) ? lista : []) {
    if (!q || typeof q !== "object") continue;
    const nome = typeof q.nome === "string" ? q.nome.trim().slice(0, 24) : "";
    const limite = Number(q.limite);
    const usado = Number(q.usado);
    if (!nome || !Number.isFinite(limite) || limite <= 0 || !Number.isFinite(usado) || usado < 0) continue;
    let id = slug(typeof q.id === "string" && q.id.trim() ? q.id : nome) || `q${quotas.length + 1}`;
    for (let k = 2; ids.has(id); k++) id = `${id.replace(/-\d+$/, "")}-${k}`;
    ids.add(id);
    const unidade = lerUnidade(q.unidade);
    const renovaEm = tsValido(q.renovaEm);
    quotas.push({ id, nome, usado, limite, ...(unidade ? { unidade } : {}), ...(renovaEm ? { renovaEm } : {}) });
  }
  return quotas;
}

/**
 * Valida e normaliza (tolerante: o que não reconhece, ignora). Campos legados do daemon (`saldoApi`, a quota
 * "saldo" da DeepSeek) e qualquer chave desconhecida somem; o `modo` antigo vira `fonte`.
 */
export function normalizarConfig(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return { itens: {}, personalizados: [] };
  const personalizados = [];
  const validos = idsReservados();
  for (const p of Array.isArray(bruto.personalizados) ? bruto.personalizados : []) {
    if (!p || typeof p !== "object") continue;
    const nome = typeof p.nome === "string" ? p.nome.trim().slice(0, 40) : "";
    if (!nome) continue;
    const id = slug(typeof p.id === "string" && p.id.trim() ? p.id : nome);
    if (!id || validos.has(id)) continue;
    validos.add(id);
    personalizados.push({ id, nome });
  }
  const itens = {};
  const brutos = bruto.itens && typeof bruto.itens === "object" && !Array.isArray(bruto.itens) ? bruto.itens : {};
  // O item de um plugin nosso que não está instalado fica guardado (dormente): é a configuração de um plugin que saiu.
  const guardavel = (id) => validos.has(id);
  const cat = catalogo();
  const instalados = new Set([...cat.map((p) => p.id), ...personalizados.map((p) => p.id)]);
  const comChave = new Set(cat.filter((p) => p.chave).map((p) => p.id));
  for (const [id, c] of Object.entries(brutos)) {
    if (!guardavel(id) || !c || typeof c !== "object" || Array.isArray(c)) continue;
    const item = {};
    if (typeof c.visivel === "boolean") item.visivel = c.visivel;
    const fonte = lerFonte(c);
    if (fonte) item.fonte = fonte;
    if (typeof c.nome === "string" && c.nome.trim()) item.nome = c.nome.trim().slice(0, 40);
    // O arquivo da chave: só de provedor que lê com chave (o plugin diz) ou de plugin nosso fora (dormente).
    if (typeof c.arquivo === "string" && (comChave.has(id) || !instalados.has(id))) {
      const v = validarCaminhoDaChave(c.arquivo);
      if (!v.erro && v.caminho) item.arquivo = v.caminho;
    }
    // A quota "saldo" da DeepSeek era o saldo da API gravado pelo daemon (antes da `fonte`): é legado, sai.
    const quotas = lerQuotas(c.quotas).filter((q) => !(id === "deepseek" && q.id === "saldo"));
    if (quotas.length) item.quotas = quotas;
    if (Object.keys(item).length) itens[id] = item;
  }
  const ordem = [];
  for (const id of Array.isArray(bruto.ordem) ? bruto.ordem : []) if (typeof id === "string" && guardavel(id) && !ordem.includes(id)) ordem.push(id);
  const linha = {};
  if (bruto.linha && typeof bruto.linha === "object" && !Array.isArray(bruto.linha)) {
    for (const [id, ids] of Object.entries(bruto.linha)) {
      if (!guardavel(id) || !Array.isArray(ids)) continue;
      const lista = [...new Set(ids.filter((x) => typeof x === "string" && x))].slice(0, MAX_NA_LINHA);
      if (lista.length) linha[id] = lista;
    }
  }
  const desligados = LIMIARES.filter((l) => Array.isArray(bruto.avisos?.desligados) && bruto.avisos.desligados.includes(l));
  return {
    itens,
    personalizados,
    ...(ordem.length ? { ordem } : {}),
    ...(Object.keys(linha).length ? { linha } : {}),
    ...(desligados.length ? { avisos: { desligados } } : {}),
    ...(bruto.migrado === true ? { migrado: true } : {}),
  };
}

/**
 * A lista em `ordem` (ids); quem não está nela vai para o fim, na ordem em que veio.
 * @template {{ id: string }} T
 * @param {T[]} lista
 * @param {unknown} ordem
 * @returns {T[]}
 */
export function ordenarPorIds(lista, ordem) {
  const pos = new Map((Array.isArray(ordem) ? ordem : []).map((id, i) => [id, i]));
  return lista
    .map((x, i) => ({ x, i, p: pos.has(x.id) ? pos.get(x.id) : Infinity }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((y) => y.x);
}

/**
 * Os provedores na ordem da configuração (os instalados e os personalizados), com o que a engrenagem precisa:
 * `{ id, nome, leitor, personalizado, visivel, fonte, quotas, agente, programa, cor, saldo, chave, arquivo }`
 * (`arquivo`: o da chave como foi configurado, ou null para o padrão). O que a configuração guarda de um plugin
 * fora não aparece.
 */
export function provedores(config) {
  const cfg = normalizarConfig(config);
  const item = (id) => cfg.itens[id] ?? {};
  const base = catalogo().map((p) => ({ ...p, personalizado: false }));
  const custom = cfg.personalizados.map((p) => ({ id: p.id, nome: p.nome, leitor: false, agente: null, programa: null, personalizado: true }));
  return ordenarPorIds([...base, ...custom], cfg.ordem).map((p) => ({
    ...p,
    nome: item(p.id).nome ?? p.nome,
    visivel: item(p.id).visivel !== false,
    fonte: p.leitor && item(p.id).fonte !== "manual" ? "auto" : "manual",
    quotas: item(p.id).quotas ?? [],
    ...(p.chave ? { arquivo: item(p.id).arquivo ?? null } : {}),
  }));
}

// --- ações da engrenagem: cada uma devolve uma configuração nova (a de entrada não muda) ---

const comItem = (cfg, id, f) => {
  const c = normalizarConfig(cfg);
  const novo = f({ ...(c.itens[id] ?? {}) });
  const itens = { ...c.itens };
  if (novo && Object.keys(novo).length) itens[id] = novo;
  else delete itens[id];
  return { ...c, itens };
};

/** O arquivo da chave de um provedor (vazio: o padrão). Devolve `{ config, erro }`: com erro, a configuração volta igual. */
export function definirArquivoDaChave(cfg, id, texto) {
  const c = normalizarConfig(cfg);
  const v = validarCaminhoDaChave(texto);
  if (v.erro) return { config: c, erro: v.erro };
  return {
    config: comItem(c, id, (it) => {
      const { arquivo: _fora, ...resto } = it;
      return v.caminho ? { ...resto, arquivo: v.caminho } : resto;
    }),
    erro: null,
  };
}

/**
 * Sobe (-1) ou desce (+1) o provedor; a ordem gravada passa a ter todos os que aparecem, e os dormentes (plugin fora)
 * ficam no fim, na ordem em que estavam.
 */
export function moverProvedor(cfg, id, passo) {
  const c = normalizarConfig(cfg);
  const ids = provedores(c).map((p) => p.id);
  const i = ids.indexOf(id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= ids.length) return c;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const dormentes = (c.ordem ?? []).filter((x) => !ids.includes(x));
  return { ...c, ordem: [...ids, ...dormentes] };
}

/** Os limiares ligados do aviso de limite, em ordem. */
export const limiaresLigados = (cfg) => {
  const fora = normalizarConfig(cfg).avisos?.desligados ?? [];
  return LIMIARES.filter((l) => !fora.includes(l));
};

/**
 * Liga ou desliga um limiar (80, 90 ou 95); outro número devolve a configuração igual.
 * @returns {ReturnType<typeof normalizarConfig>}
 */
export function alternarLimiar(cfg, n) {
  const c = normalizarConfig(cfg);
  if (!LIMIARES.includes(n)) return c;
  const fora = c.avisos?.desligados ?? [];
  const novos = LIMIARES.filter((l) => (l === n ? !fora.includes(l) : fora.includes(l)));
  const { avisos: _a, ...resto } = c;
  return novos.length ? { ...resto, avisos: { desligados: novos } } : resto;
}

export const alternarVisivel = (cfg, id) => comItem(cfg, id, (it) => ({ ...it, visivel: it.visivel === false }));

/** "auto" (o leitor) ou "manual" (quotas); quem não tem leitor fica sempre "manual". */
export const definirFonte = (cfg, id, fonte) =>
  comItem(cfg, id, (it) => (comLeitor().has(id) && (fonte === "auto" || fonte === "manual") ? { ...it, fonte } : it));

/**
 * A data de renovação de uma quota como a pessoa digita: vazio = sem data (undefined); "AAAA-MM-DD", "DD/MM" ou
 * "DD/MM/AAAA" (meia-noite UTC; sem ano, o ano de `agora`); número em ms passa. Inválida: null.
 */
export function lerDataDaQuota(v, agora = Date.now()) {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "number") return tsValido(v) ?? null;
  const s = String(v).trim();
  if (!s) return undefined;
  const br = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(s);
  const iso = br ? `${br[3] ?? new Date(agora).getUTCFullYear()}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}T00:00:00Z`
    : /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : null;
  return iso ? (tsValido(iso) ?? null) : null;
}

/** A data de uma quota para o campo de texto (AAAA-MM-DD), ou "". */
export function dataDaQuotaParaTexto(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Cria ou troca uma quota manual. `quota`: { id?, nome, usado, limite, unidade?, renovaEm? }. Devolve
 * `{ config, erro }`: com erro, a configuração volta igual.
 */
export function salvarQuota(cfg, idProv, quota) {
  const c = normalizarConfig(cfg);
  const usado = Number(String(quota?.usado ?? "0").replace(",", ".") || 0);
  const limite = Number(String(quota?.limite ?? "").replace(",", "."));
  if (!Number.isFinite(limite) || limite <= 0) return { config: c, erro: "O limite precisa ser um número maior que zero." };
  if (!Number.isFinite(usado) || usado < 0) return { config: c, erro: "O usado precisa ser um número maior ou igual a zero." };
  const renovaEm = lerDataDaQuota(quota?.renovaEm);
  if (renovaEm === null) return { config: c, erro: "Data de renovação inválida (use AAAA-MM-DD ou DD/MM)." };
  const nome = String(quota?.nome ?? "").trim().slice(0, 24) || "Quota";
  const lista = [...(c.itens[idProv]?.quotas ?? [])];
  let id = typeof quota?.id === "string" && lista.some((q) => q.id === quota.id) ? quota.id : null;
  if (!id) {
    id = slug(nome) || `q${lista.length + 1}`;
    for (let n = 2; lista.some((q) => q.id === id); n++) id = `${slug(nome) || "q"}-${n}`;
  }
  const unidade = lerUnidade(quota?.unidade);
  const nova ={ id, nome, usado, limite, ...(unidade ? { unidade } : {}), ...(renovaEm ? { renovaEm } : {}) };
  const i = lista.findIndex((q) => q.id === id);
  if (i >= 0) lista[i] = nova;
  else lista.push(nova);
  return { config: comItem(c, idProv, (it) => ({ ...it, quotas: lista })), erro: null };
}

export const removerQuota = (cfg, idProv, idQuota) =>
  comItem(cfg, idProv, (it) => {
    const quotas = (it.quotas ?? []).filter((q) => q.id !== idQuota);
    const { quotas: _fora, ...resto } = it;
    return quotas.length ? { ...resto, quotas } : resto;
  });

/** Provedor personalizado novo. Devolve `{ config, id, erro }`. */
export function adicionarProvedor(cfg, nomeBruto) {
  const c = normalizarConfig(cfg);
  const nome = String(nomeBruto ?? "").trim().slice(0, 40);
  if (!nome) return { config: c, id: null, erro: "Digite o nome do novo provedor." };
  const id = slug(nome);
  if (!id) return { config: c, id: null, erro: "Nome de provedor inválido." };
  if (idsReservados().has(id) || c.personalizados.some((p) => p.id === id)) return { config: c, id: null, erro: `Já existe um provedor "${id}".` };
  return { config: { ...c, personalizados: [...c.personalizados, { id, nome }] }, id, erro: null };
}

export function removerProvedor(cfg, id) {
  const c = normalizarConfig(cfg);
  if (!c.personalizados.some((p) => p.id === id)) return c;
  const itens = { ...c.itens };
  delete itens[id];
  const linha = { ...(c.linha ?? {}) };
  delete linha[id];
  const ordem = (c.ordem ?? []).filter((x) => x !== id);
  const { ordem: _o, linha: _l, ...resto } = c;
  return { ...resto, itens, personalizados: c.personalizados.filter((p) => p.id !== id), ...(ordem.length ? { ordem } : {}), ...(Object.keys(linha).length ? { linha } : {}) };
}

/** As barras escolhidas para a linha compacta de um provedor (o alfinete do crachá aberto). */
export function definirLinha(cfg, idProv, ids) {
  const c = normalizarConfig(cfg);
  const linha = { ...(c.linha ?? {}) };
  const lista = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && x))].slice(-MAX_NA_LINHA);
  if (lista.length) linha[idProv] = lista;
  else delete linha[idProv];
  const { linha: _fora, ...resto } = c;
  return { ...resto, ...(Object.keys(linha).length ? { linha } : {}) };
}
