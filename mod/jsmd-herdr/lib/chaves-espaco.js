// A chave do espaço pelo id (B2 da issue #1). Até a v0.2.0 a chave era a pasta de criação, e espaços da mesma pasta
// dividiam atribuição, dobra, ordem, arquivadas e guardado. Puro: recebe os estados já lidos e devolve os novos; quem
// grava é `manterChaves` (vistas/estado.js), por `publicar`.
//
// - Chave antiga (pela pasta) de um espaço vivo: o valor vai a cada espaço vivo que a divide (o que a pessoa vê não
//   muda) e a chave sai, para não puxar um espaço novo criado depois na mesma pasta.
// - Chave antiga sem espaço vivo (espaço fechado): fica; um espaço reaberto na mesma pasta a adota.
// - Id morto: sai, menos o de um guardado, o protegido (reabertura em curso) e o de máquina sem espaço à vista (a
//   máquina pode só ter caído).
// Sem espaço vivo (o `spaces()` vem vazio na subida), nada muda. Rodar de novo dá o mesmo resultado.
import { chaveAntigaDoEspaco, chaveDoEspaco, ehChaveDeId } from "./pastas.js";

const maquinaDaChave = (k) => {
  try {
    return JSON.parse(k)[0] ?? null;
  } catch {
    return undefined;
  }
};

/**
 * @param {{ pastas: any, ordem: any, escopo: any, arquivadas: any }} estados os quatro estados lidos (`lerPastas`,
 *   `lerOrdem`, `lerEscopo`, `lerArquivadas`)
 * @param {any[]} espacos `spaces()`
 * @param {{ agentes?: { address: string, space: string }[] | null, protegidas?: Set<string> }} [opcoes] `agentes`
 *   separa a ordem antiga pelos terminais de cada espaço; sem ela, cada espaço leva a lista inteira (os endereços de
 *   fora não aparecem na ordem desenhada)
 */
export function migrarChaves(estados, espacos, { agentes = null, protegidas = new Set() } = {}) {
  const vivos = (espacos ?? []).filter((s) => s && s.id != null);
  if (!vivos.length) return estados;
  const porIndice = [...vivos].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  /** @type {Map<string, any[]>} chave antiga → espaços vivos que a têm */
  const porAntiga = new Map();
  for (const s of porIndice) {
    const k = chaveAntigaDoEspaco(s);
    if (k === chaveDoEspaco(s)) continue;
    if (!porAntiga.has(k)) porAntiga.set(k, []);
    porAntiga.get(k).push(s);
  }
  const idsVivos = new Set(vivos.map(chaveDoEspaco));
  const maquinasVivas = new Set(vivos.map((s) => s.machine ?? null));
  const guardadas = new Set((estados.pastas?.guardados ?? []).map((g) => g.chave));
  const morto = (k) => ehChaveDeId(k) && !idsVivos.has(k) && !guardadas.has(k) && !protegidas.has(k) && maquinasVivas.has(maquinaDaChave(k));

  /** Mapa por chave: converte as antigas dos vivos e poda os mortos. `valor(s, v)` dá o valor de cada espaço. */
  const migrarMapa = (mapa, valor = (_s, v) => v) => {
    let mudou = false;
    const saida = { ...mapa };
    for (const [k, v] of Object.entries(mapa)) {
      const donos = porAntiga.get(k);
      if (donos) {
        for (const s of donos) {
          const novo = chaveDoEspaco(s);
          if (!Object.hasOwn(saida, novo)) saida[novo] = valor(s, v);
        }
        delete saida[k];
        mudou = true;
      } else if (morto(k)) {
        delete saida[k];
        mudou = true;
      }
    }
    return mudou ? saida : mapa;
  };

  const migrarLista = (lista) => {
    const saida = [];
    for (const k of lista) {
      const donos = porAntiga.get(k);
      if (donos) saida.push(...donos.map(chaveDoEspaco));
      else if (!morto(k)) saida.push(k);
    }
    const unicos = [...new Set(saida)];
    return unicos.length === lista.length && unicos.every((k, i) => k === lista[i]) ? lista : unicos;
  };

  // pastas: atribuições, dobras e guardados (o guardado gravado pela pasta que voltou vivo sai, como antes)
  const p = estados.pastas;
  const atribuicoes = migrarMapa(p.atribuicoes ?? {});
  const espacosDobrados = migrarLista(p.espacosDobrados ?? []);
  const guardadosAntes = p.guardados ?? [];
  const guardados = guardadosAntes.filter((g) => !porAntiga.has(g.chave));
  const pastas = atribuicoes === p.atribuicoes && espacosDobrados === p.espacosDobrados && guardados.length === guardadosAntes.length
    ? p : { ...p, atribuicoes, espacosDobrados, guardados: guardados.length === guardadosAntes.length ? guardadosAntes : guardados };

  // ordem: cada espaço fica com os endereços dele
  const doEspaco = agentes ? (s) => new Set(agentes.filter((a) => a.space === s.id).map((a) => a.address)) : null;
  const o = estados.ordem;
  const porEspaco = migrarMapa(o.porEspaco ?? {}, (s, lista) => {
    if (!doEspaco) return [...lista];
    const meus = doEspaco(s);
    const resta = lista.filter((a) => meus.has(a));
    // sem terminal do espaço na lista (ainda não listado), leva a lista inteira: perder a ordem é pior
    return resta.length ? resta : [...lista];
  });
  const ordem = porEspaco === o.porEspaco ? o : { ...o, porEspaco };

  // escopo: o último espaço lembrado por escopo é um valor, não uma chave do mapa
  const e = estados.escopo;
  let ultimo = e.ultimo ?? {};
  for (const [esc, k] of Object.entries(ultimo)) {
    const donos = porAntiga.get(k);
    if (donos) ultimo = { ...ultimo, [esc]: chaveDoEspaco(donos[0]) };
  }
  const escopo = ultimo === e.ultimo ? e : { ...e, ultimo };

  // arquivadas: a lista e as seções abertas
  const a = estados.arquivadas;
  const arqPor = migrarMapa(a.porEspaco ?? {}, (_s, lista) => lista.map((x) => ({ ...x })));
  const abertas = migrarMapa(a.abertas ?? {}, (_s, v) => ({ ...v }));
  const arquivadas = arqPor === a.porEspaco && abertas === a.abertas ? a : { ...a, porEspaco: arqPor, abertas };

  if (pastas === p && ordem === o && escopo === e && arquivadas === a) return estados;
  return { ...estados, pastas, ordem, escopo, arquivadas };
}

/**
 * Um guardado reaberto pelo mod nasce com outro id: o que estava na chave dele (`de`) vai para a do espaço novo
 * (`para`), sem trocar o que `para` já tem. A ordem velha só sai: os terminais são outros.
 */
export function transferirChave(estados, de, para) {
  if (!de || !para || de === para) return estados;
  const mover = (mapa) => {
    if (!Object.hasOwn(mapa ?? {}, de)) return mapa;
    const { [de]: v, ...resto } = mapa;
    return Object.hasOwn(resto, para) ? resto : { ...resto, [para]: v };
  };
  const p = estados.pastas;
  const dobrados = p.espacosDobrados ?? [];
  const espacosDobrados = dobrados.includes(de) ? [...new Set(dobrados.map((k) => (k === de ? para : k)))] : dobrados;
  const atribuicoes = mover(p.atribuicoes ?? {});
  const pastas = atribuicoes === p.atribuicoes && espacosDobrados === dobrados ? p : { ...p, atribuicoes, espacosDobrados };

  const o = estados.ordem;
  const ordem = Object.hasOwn(o.porEspaco ?? {}, de) ? { ...o, porEspaco: Object.fromEntries(Object.entries(o.porEspaco).filter(([k]) => k !== de)) } : o;

  const e = estados.escopo;
  const temDe = Object.values(e.ultimo ?? {}).includes(de);
  const escopo = temDe ? { ...e, ultimo: Object.fromEntries(Object.entries(e.ultimo).map(([k, v]) => [k, v === de ? para : v])) } : e;

  const a = estados.arquivadas;
  const porEspaco = mover(a.porEspaco ?? {});
  const abertas = mover(a.abertas ?? {});
  const arquivadas = porEspaco === a.porEspaco && abertas === a.abertas ? a : { ...a, porEspaco, abertas };

  if (pastas === p && ordem === o && escopo === e && arquivadas === a) return estados;
  return { ...estados, pastas, ordem, escopo, arquivadas };
}
