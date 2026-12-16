// Cópia de mod/jsmd-herdr/lib/ordem.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Ordem manual dos agentes por espaço (`jsmd-herdr.ordemAgentes`, v: 1; a chave é a `chaveDoEspaco`, pelo id do
// espaço: dois espaços da mesma pasta têm ordens separadas). Puro: quem grava é `mudarOrdem` (vistas/estado.js), por
// `publicar`.

const V = 1;

/** O estado gravado, corrigido. */
export function lerOrdem(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const porEspaco = {};
  if (r.porEspaco && typeof r.porEspaco === "object") {
    for (const [k, v] of Object.entries(r.porEspaco)) {
      if (typeof k === "string" && Array.isArray(v)) porEspaco[k] = v.filter((x) => typeof x === "string");
    }
  }
  return { v: V, porEspaco };
}

/** Endereços mortos saem, e com eles a chave que ficou vazia. `vivos`: os endereços de `agents()`. */
export function limparOrdem(estado, vivos) {
  const porEspaco = {};
  for (const [chave, lista] of Object.entries(estado.porEspaco)) {
    const resta = lista.filter((a) => vivos.has(a));
    if (resta.length) porEspaco[chave] = resta;
  }
  return { v: V, porEspaco };
}

/** Grava a ordem de um espaço (lista completa de endereços do espaço). */
export function ordemNoEspaco(estado, chave, ordem) {
  return { v: V, porEspaco: { ...estado.porEspaco, [chave]: [...ordem] } };
}

/**
 * A ordem de chegada com a gravada aplicada: os da lista que ainda existem, na ordem guardada; os novos no fim.
 * `lista` = endereços na ordem atual (sem a gravada).
 */
export function aplicarOrdemGravada(lista, gravada) {
  if (!gravada?.length) return [...lista];
  const por = new Map(lista.map((a) => [a, a]));
  const saida = [];
  const usados = new Set();
  for (const a of gravada) {
    if (por.has(a) && !usados.has(a)) {
      saida.push(a);
      usados.add(a);
    }
  }
  for (const a of lista) if (!usados.has(a)) saida.push(a);
  return saida;
}

/** Move `de` para a posição de `para` na lista (antes ou depois, como o `space.move`). */
export function reordenar(lista, de, para) {
  const iDe = lista.indexOf(de);
  const iPara = lista.indexOf(para);
  if (iDe < 0 || iPara < 0 || de === para) return null;
  const out = lista.filter((x) => x !== de);
  const novoPara = out.indexOf(para);
  const at = iDe < iPara ? novoPara + 1 : novoPara;
  out.splice(at, 0, de);
  return out;
}
