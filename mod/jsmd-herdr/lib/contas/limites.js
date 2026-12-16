// O aviso de limite (HERDR-100): quando uma barra de uso (5 h, semana ou teto por modelo) passa de 80, 90 ou 95%, um
// aviso, uma vez por janela de limite. Módulo puro: a ponte (`lib/limites-do-mod.js`) lê os crachás, guarda o estado
// em arquivo e chama o `notify()`.
//
// Estado: `{ v: 1, itens: { "<provedor>/<barra>": { limiar, renovaEm } } }`, o maior limiar já passado na janela atual
// e a data de renovação que a acompanha. Sem hora gravada: uma leitura que não muda nada não grava.
//
// Regras (plano da HERDR-100, passo 3):
// (a) barra sem estado (primeira leitura): marca o maior limiar já passado e não avisa.
// (b) renovação, com S a data guardada e N a nova: (b1) as duas: renova se N > S + 1 h; (b2) a barra chega já renovada
//     (uso 0, sem data, como `barrasDoProvedor` a devolve): renova; (b3) nenhuma: renova se o uso cai 20 pontos abaixo
//     do limiar guardado; (b4) só N: só pela queda (b3), e guarda N; (b5) só S, uso > 0: renova se agora >= S ou pela
//     queda, e guarda S até renovar. Renovar zera o limiar antes de ver o cruzamento.
// (c) o maior limiar passado sempre fica gravado, ligado ou não (religar não dá aviso atrasado); o aviso sai uma vez,
//     pelo maior limiar ligado entre os que acabaram de ser passados.
import { idsParaLer, rotuloDaRenovacao } from "./apresentacao.js";
import { LIMIARES, provedores } from "./config.js";

export { LIMIARES };
const HORA = 3_600_000;
const HISTERESE = 20;

/** @typedef {{ limiar: number, renovaEm: number | null }} ItemDeLimite */
/** @returns {{ v: 1, itens: Record<string, ItemDeLimite> }} */
const vazio = () => ({ v: 1, itens: {} });

/** Tolerante: o que não reconhece, ignora. */
export function normalizarEstado(bruto) {
  const e = vazio();
  const itens = bruto && typeof bruto === "object" && !Array.isArray(bruto) && bruto.itens && typeof bruto.itens === "object" && !Array.isArray(bruto.itens) ? bruto.itens : {};
  for (const [k, x] of Object.entries(itens)) {
    if (!x || typeof x !== "object" || (x.limiar !== 0 && !LIMIARES.includes(x.limiar))) continue;
    e.itens[k] = { limiar: x.limiar, renovaEm: Number.isFinite(x.renovaEm) ? x.renovaEm : null };
  }
  return e;
}

/** As barras que podem avisar: janela (5 h, semana) e teto por modelo, com uso. Quotas (extra ou manual) e saldo, não. */
export function barrasQueAvisam(cracha) {
  if (!cracha || cracha.saldo) return [];
  return (Array.isArray(cracha.barras) ? cracha.barras : []).filter((b) => (b.origem === "janela" || b.origem === "modelo") && b.uso !== null && Number.isFinite(b.uso));
}

/** Os provedores que a vigia lê: os que `idsParaLer` lê, sem as esperas e sem os de saldo. */
export function idsQuePodemAvisar(config) {
  const comSaldo = new Set(provedores(config).filter((p) => p.saldo).map((p) => p.id));
  return idsParaLer(config).filter((id) => id !== "esperas" && !comSaldo.has(id));
}

export const nivelDoLimiar = (limiar) => (limiar >= 95 ? "error" : "warning");

const maiorPassado = (uso) => LIMIARES.filter((l) => uso >= l).at(-1) ?? 0;

function renovou(item, b, agora) {
  const S = item.renovaEm;
  const N = Number.isFinite(b.renovaEm) ? b.renovaEm : null;
  const caiu = b.uso <= item.limiar - HISTERESE;
  if (b.uso === 0 && N === null) return true; // b2
  if (S !== null && N !== null) return N > S + HORA; // b1
  if (S === null) return caiu; // b3 e b4
  return agora >= S || caiu; // b5
}

/**
 * Uma leitura: `crachas` (os visíveis, de `crachasVisiveis`), `ligados` (os limiares ligados) → `{ estado, avisos }`.
 * Cada aviso: `{ provedor, nome, barra, rotulo, uso, limiar, renovaEm, nivel }`. O estado de entrada não muda.
 */
export function avaliarLimites({ estado, crachas, ligados = LIMIARES, agora = Date.now() }) {
  const e = normalizarEstado(estado);
  /** @type {Record<string, ItemDeLimite>} */
  const itens = { ...e.itens };
  const avisos = [];
  const lig = new Set(Array.isArray(ligados) ? ligados : []);
  for (const c of Array.isArray(crachas) ? crachas : []) {
    for (const b of barrasQueAvisam(c)) {
      const chave = `${c.id}/${b.id}`;
      const N = Number.isFinite(b.renovaEm) ? b.renovaEm : null;
      const passado = maiorPassado(b.uso);
      const antes = itens[chave];
      if (!antes) {
        itens[chave] = { limiar: passado, renovaEm: N };
        continue;
      }
      let { limiar, renovaEm } = antes;
      if (renovou(antes, b, agora)) {
        limiar = 0;
        renovaEm = N;
      } else if (renovaEm === null && N !== null) {
        renovaEm = N; // b4: o leitor passou a dar a data
      }
      if (passado > limiar) {
        const cruzados = LIMIARES.filter((l) => l > limiar && l <= passado && lig.has(l));
        const l = cruzados.at(-1);
        if (l) avisos.push({ provedor: c.id, nome: c.nome, barra: b.id, rotulo: b.rotulo, uso: b.uso, limiar: l, renovaEm: N, nivel: nivelDoLimiar(l) });
        limiar = passado;
      }
      if (limiar !== antes.limiar || renovaEm !== antes.renovaEm) itens[chave] = { limiar, renovaEm };
    }
  }
  return { estado: /** @type {{ v: 1, itens: Record<string, ItemDeLimite> }} */ ({ v: 1, itens }), avisos };
}

const nomeDaJanela = (rotulo) => (rotulo === "5h" ? "5 h" : rotulo === "7d" ? "semana" : rotulo);

/** O `{ title, body, level }` do `notify()`. Sem US$ e sem "esgota em". */
export function textoDoAviso(aviso, agora = Date.now()) {
  const renova = Number.isFinite(aviso.renovaEm) && aviso.renovaEm > agora ? ` · renova ${rotuloDaRenovacao(aviso.renovaEm, agora)}` : "";
  return {
    title: `${aviso.nome}: ${nomeDaJanela(aviso.rotulo)} em ${aviso.uso}%`,
    body: `passou de ${aviso.limiar}%${renova}`,
    level: aviso.nivel ?? nivelDoLimiar(aviso.limiar),
  };
}
