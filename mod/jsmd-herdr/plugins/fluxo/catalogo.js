// O catálogo de perfis (G04, decisão F8): `{ v: 1, perfis, pastas }`. Um perfil é um programa com modelo e esforço e o
// que ele faz bem (`bomEm`); a pasta guarda os provedores liberados, os limites, as opções `aprovar` e `liberarAoConcluir`
// e quem é o gestor e os trabalhadores, como ids de perfil. Puro: sem a plataforma (a ponte é `gestor-do-mod.js`).
// Até o G09 a fonte continua sendo a equipe do `shared`; o catálogo sai dela em memória (`migrarEquipeParaCatalogo`).
import { ERRO_DE_ID, RE_ESFORCO, RE_MODELO, equipeGuardada, lerEquipe, limitesDe, padraoDoPrograma, programaGuardavel } from "./equipe.js";

const MAX_BOM_EM = 300;
const MAX_ID = 80;
const RE_ID = /^[a-z0-9][a-z0-9_-]*$/;

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const idValido = (id) => typeof id === "string" && id.length <= MAX_ID && RE_ID.test(id) && !ERRO_DE_ID.has(id);

function perfil(bruto, vistos) {
  if (!ehObjeto(bruto) || !idValido(bruto.id) || vistos.has(bruto.id)) return null;
  if (typeof bruto.programa !== "string" || !programaGuardavel(bruto.programa)) return null;
  const base = padraoDoPrograma(bruto.programa);
  const p = {
    id: bruto.id,
    programa: bruto.programa,
    modelo: typeof bruto.modelo === "string" && RE_MODELO.test(bruto.modelo) ? bruto.modelo : base.modelo,
    esforco: typeof bruto.esforco === "string" && RE_ESFORCO.test(bruto.esforco) ? bruto.esforco : base.esforco,
    bomEm: texto(bruto.bomEm, MAX_BOM_EM),
  };
  const especializacao = texto(bruto.especializacao, 40);
  const pet = texto(bruto.pet, MAX_ID);
  if (especializacao) p.especializacao = especializacao;
  if (pet) p.pet = pet;
  return p;
}

function pasta(bruta, ids) {
  const b = ehObjeto(bruta) ? bruta : {};
  const provedores = [];
  for (const p of Array.isArray(b.provedores) ? b.provedores : []) if (typeof p === "string" && programaGuardavel(p) && !provedores.includes(p)) provedores.push(p);
  if (!provedores.length) provedores.push("claude");
  return {
    provedores,
    gestor: typeof b.gestor === "string" && ids.has(b.gestor) ? b.gestor : null,
    trabalhadores: (Array.isArray(b.trabalhadores) ? b.trabalhadores : []).filter((id) => typeof id === "string" && ids.has(id)),
    ...limitesDe(b),
    aprovar: b.aprovar === true,
    liberarAoConcluir: b.liberarAoConcluir === true,
  };
}

/**
 * Lê um catálogo qualquer e devolve o normalizado: `{ v: 1, perfis, pastas }`. Nunca lança. Perfis de programa de
 * plugin que saiu ficam (dormentes); referência a perfil que não existe cai; `aprovar` e `liberarAoConcluir` só valem `true`.
 * @returns {any}
 */
export function normalizarCatalogo(raw) {
  if (!ehObjeto(raw) || raw.v !== 1) return { v: 1, perfis: [], pastas: {} };
  const perfis = [];
  const ids = new Set();
  for (const bruto of Array.isArray(raw.perfis) ? raw.perfis : []) {
    const p = perfil(bruto, ids);
    if (!p) continue;
    ids.add(p.id);
    perfis.push(p);
  }
  const pastas = {};
  if (ehObjeto(raw.pastas)) for (const [id, p] of Object.entries(raw.pastas)) if (id && !ERRO_DE_ID.has(id)) pastas[id] = pasta(p, ids);
  return { v: 1, perfis, pastas };
}

const slug = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * Cria o catálogo a partir da equipe antiga (`shared("jsmd-herdr.equipe")`): um perfil por membro distinto (programa,
 * modelo, esforço e `quandoUsar`, que vira `bomEm`), reaproveitado entre pastas. O id é `programa-modelo`; se esse id já é
 * de outro perfil, ganha `-<esforço>` e depois `-2`, `-3`… Os dormentes (plugin fora) ficam. Cada pasta ganha
 * `aprovar: false` e `liberarAoConcluir: false`. Não muta a entrada.
 * @returns {any}
 */
export function migrarEquipeParaCatalogo(equipeAntiga) {
  const estado = lerEquipe(equipeAntiga);
  const perfis = [];
  const porConteudo = new Map();
  const porId = new Set();
  const idDe = (m) => {
    const chave = JSON.stringify([m.programa, m.modelo, m.esforco, m.quandoUsar]);
    if (porConteudo.has(chave)) return porConteudo.get(chave);
    const base = slug(`${m.programa}-${m.modelo}`).slice(0, MAX_ID - 12) || "perfil";
    let id = base;
    if (porId.has(id)) id = `${base}-${slug(m.esforco) || "x"}`;
    for (let n = 2; porId.has(id); n++) id = `${base}-${slug(m.esforco) || "x"}-${n}`;
    porId.add(id);
    porConteudo.set(chave, id);
    perfis.push({ id, programa: m.programa, modelo: m.modelo, esforco: m.esforco, bomEm: m.quandoUsar });
    return id;
  };
  const pastas = {};
  for (const idDaPasta of Object.keys(estado.pastas)) {
    const p = equipeGuardada(estado, idDaPasta); // com os dormentes: `equipeDaPasta` os descarta
    const gestor = idDe(p.gestor);
    const trabalhadores = p.trabalhadores.map(idDe);
    const { gestor: _g, trabalhadores: _t, provedores, ...resto } = p;
    pastas[idDaPasta] = { provedores, gestor, trabalhadores, ...resto, aprovar: false, liberarAoConcluir: false };
  }
  return normalizarCatalogo({ v: 1, perfis, pastas });
}
