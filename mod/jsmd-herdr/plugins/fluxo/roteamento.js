// O roteador por etapa (G04, decisão F8): dado o perfil que a etapa pede (`fixo`, `peso` ou `necessidade`), diz qual
// perfil do catálogo pega o ticket. Puro: não importa a plataforma nem `equipe.js`; tudo chega por parâmetro (quem monta
// a disponibilidade é `gestor-do-mod.js`). A disponibilidade é decidida pelo programa (a por modelo fica para depois).
//
// Retorno de `escolherPerfil`, um só formato:
//   { ok: true, id, perfil: <objeto do catálogo>, motivo? }   (`motivo` só em `necessidade`)
//   { ok: false, bloqueado: true, motivo: "sem-perfil", chamar: "decisao" }   (ninguém disponível: o TL chama uma decisão)
//   { ok: false, motivo }   (recusa: "tipo-desconhecido", e em `necessidade` "sem-escolha", "sem-motivo",
//                            "perfil-desconhecido" ou "indisponivel")

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const lista = (v) => (Array.isArray(v) ? v : []);
const SEM_PERFIL = Object.freeze({ ok: false, bloqueado: true, motivo: "sem-perfil", chamar: "decisao" });
const semPerfil = () => ({ ...SEM_PERFIL });

/**
 * O perfil pode ser escolhido agora? Só quando todas as condições valem: o programa está instalado no sistema (quando
 * `programasInstalados` vem), o plugin dele está ligado (o Claude é do núcleo e não precisa), a pasta o liberou e a
 * conta dele (`contas` é o `shared("jsmd-herdr.contas")`), se o mod a conhece, não está esgotada nem esperando. Conta
 * desconhecida não bloqueia. `esperaAte` e `agora` estão em ms; sem `agora`, qualquer espera marcada conta como futura.
 * @param {any} perfil
 * @param {{ programasInstalados?: string[], pluginsLigados?: string[], provedoresDaPasta?: string[], contas?: any, agora?: number } | undefined} disponibilidade
 */
export function perfilDisponivel(perfil, disponibilidade) {
  if (!ehObjeto(perfil) || typeof perfil.programa !== "string" || !perfil.programa) return false;
  const d = ehObjeto(disponibilidade) ? disponibilidade : {};
  const programa = perfil.programa;
  if (Array.isArray(d.programasInstalados) && !d.programasInstalados.includes(programa)) return false;
  if (programa !== "claude" && !lista(d.pluginsLigados).includes(programa)) return false;
  if (!lista(d.provedoresDaPasta).includes(programa)) return false;
  const conta = lista(ehObjeto(d.contas) ? d.contas.itens : null).find((c) => ehObjeto(c) && c.id === programa);
  if (conta) {
    if (conta.esgotada === true) return false;
    const agora = typeof d.agora === "number" ? d.agora : 0;
    if (typeof conta.esperaAte === "number" && conta.esperaAte > agora) return false;
  }
  return true;
}

const doCatalogo = (catalogo, id) => lista(catalogo?.perfis).find((p) => ehObjeto(p) && p.id === id) ?? null;
const aceito = (perfil) => ({ ok: true, id: perfil.id, perfil });

function fixo(roteamento, catalogo, disponibilidade) {
  for (const id of lista(roteamento.perfis)) {
    const perfil = typeof id === "string" ? doCatalogo(catalogo, id) : null;
    if (perfil && perfilDisponivel(perfil, disponibilidade)) return aceito(perfil);
  }
  return semPerfil();
}

function peso(etapa, catalogo, historico, disponibilidade) {
  // O menor (atribuidos + 1) / peso; a comparação cruzada evita a divisão, e o empate fica com o primeiro da lista.
  let melhor = null;
  for (const item of lista(etapa.roteamento.perfis)) {
    if (!Array.isArray(item) || typeof item[0] !== "string") continue;
    const p = item[1];
    if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) continue;
    const perfil = doCatalogo(catalogo, item[0]);
    if (!perfil || !perfilDisponivel(perfil, disponibilidade)) continue;
    const atribuidos = lista(historico).filter((h) => ehObjeto(h) && h.etapa === etapa.id && h.perfil === perfil.id).length;
    if (!melhor || (atribuidos + 1) * melhor.peso < (melhor.atribuidos + 1) * p) melhor = { perfil, peso: p, atribuidos };
  }
  return melhor ? aceito(melhor.perfil) : semPerfil();
}

function necessidade(catalogo, disponibilidade, escolha) {
  if (!lista(catalogo?.perfis).some((p) => perfilDisponivel(p, disponibilidade))) return semPerfil();
  if (!ehObjeto(escolha) || typeof escolha.perfil !== "string") return { ok: false, motivo: "sem-escolha" };
  const motivo = typeof escolha.motivo === "string" ? escolha.motivo.trim() : "";
  if (!motivo) return { ok: false, motivo: "sem-motivo" };
  const perfil = doCatalogo(catalogo, escolha.perfil);
  if (!perfil) return { ok: false, motivo: "perfil-desconhecido" };
  if (!perfilDisponivel(perfil, disponibilidade)) return { ok: false, motivo: "indisponivel" };
  return { ...aceito(perfil), motivo };
}

/**
 * Escolhe o perfil da etapa. `etapa` é `{ id, roteamento }`; `catalogo` o normalizado; `historicoDoTopico` a lista
 * `{ etapa, perfil }` do que já foi atribuído (todos os tickets do tópico contam); `disponibilidade` é exatamente o
 * segundo argumento de `perfilDisponivel`; `escolhaDoTL` é `{ perfil, motivo }`, só lida em `necessidade`.
 * @param {{ etapa?: any, catalogo?: any, historicoDoTopico?: any[], disponibilidade?: any, escolhaDoTL?: any }} p
 * @returns {any}
 */
export function escolherPerfil({ etapa, catalogo, historicoDoTopico, disponibilidade, escolhaDoTL } = {}) {
  const roteamento = etapa?.roteamento;
  if (!ehObjeto(roteamento)) return { ok: false, motivo: "tipo-desconhecido" };
  if (roteamento.tipo === "fixo") return fixo(roteamento, catalogo, disponibilidade);
  if (roteamento.tipo === "peso") return peso(etapa, catalogo, historicoDoTopico, disponibilidade);
  if (roteamento.tipo === "necessidade") return necessidade(catalogo, disponibilidade, escolhaDoTL);
  return { ok: false, motivo: "tipo-desconhecido" };
}
