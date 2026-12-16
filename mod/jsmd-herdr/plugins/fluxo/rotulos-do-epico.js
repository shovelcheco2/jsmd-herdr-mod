// Os rótulos e os nomes de terminal de um épico, puros e sem dependência: quem os usa é o ciclo do gestor
// (`gestor.js`, que os reexporta) e o programa de tickets (`tickets.mjs`, que não carrega o registro de plugins).

/** O programa de tickets do plugin, relativo à casa do herdr-app. */
export const SCRIPT_DE_TICKETS = "mods/jsmd-herdr/plugins/fluxo/tickets.mjs";

// `pasta`: o id da pasta do épico; quem roda em segundo plano (sem espaço) não tem outro jeito de dizer de que pasta é,
// e a fila usa o rótulo para pô-lo no escopo dela (fatia P).
export const ROTULO = { epico: "jsmd-herdr.epico", papel: "jsmd-herdr.papel", ticket: "jsmd-herdr.ticket", execucao: "jsmd-herdr.execucao", pasta: "jsmd-herdr.pasta" };
export const PAPEL_GESTOR = "gestor";
/** O planejador do épico (M7, D85): propõe tickets; não muda estado nem lança ninguém. */
export const PAPEL_PLANEJADOR = "planejador";

const RE_NOME = /^[a-z0-9_-]{1,32}$/;

/** Um hash curto e estável (FNV-1a, 6 letras de base 36), para encurtar nome sem colidir. */
function hashCurto(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(6, "0").slice(-6);
}

/** `<prefixo>-<épico>`, só com o que o `hc` aceita; id longo ou com maiúscula/ponto ganha um hash. */
function nomeComPrefixo(prefixo, idDoEpico) {
  const limpo = String(idDoEpico ?? "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  const direto = `${prefixo}-${limpo}`;
  if (limpo === idDoEpico && RE_NOME.test(direto)) return direto;
  return `${prefixo}-${limpo.slice(0, 24 - prefixo.length).replace(/-+$/, "")}-${hashCurto(String(idDoEpico))}`;
}

/** O nome do terminal do gestor: `gestor-<épico>`, só com o que o `hc` aceita; id longo ou com maiúscula/ponto ganha um hash. */
export const nomeDoGestor = (idDoEpico) => nomeComPrefixo("gestor", idDoEpico);
/** O nome do terminal do planejador: `plan-<épico>` (a mesma regra do gestor). */
export const nomeDoPlanejador = (idDoEpico) => nomeComPrefixo("plan", idDoEpico);

/**
 * `hc ls --json` não traz os rótulos (pesquisa da M0), mas filtra por eles: a lista de
 * `hc ls --json --label jsmd-herdr.epico=<id>` é a dos terminais do épico. Devolve essa lista com o rótulo do épico
 * posto em quem veio sem rótulo, e o papel do gestor e do planejador pelo nome (o deles é fixo). Assim o `reconciliar`
 * rodado pelo gestor acha os órfãos, como o da janela, que lê o `terminals()` com rótulos.
 */
export function comRotulosDoEpico(terminais, idDoEpico) {
  return (terminais ?? [])
    .filter((t) => t && typeof t === "object")
    .map((t) => {
      const ja = t.labels && typeof t.labels === "object" ? t.labels : {};
      if (ja[ROTULO.epico]) return t;
      const papel = t.name === nomeDoGestor(idDoEpico) ? PAPEL_GESTOR : t.name === nomeDoPlanejador(idDoEpico) ? PAPEL_PLANEJADOR : null;
      return { ...t, labels: { ...ja, [ROTULO.epico]: idDoEpico, ...(papel && !ja[ROTULO.papel] ? { [ROTULO.papel]: papel } : {}) } };
    });
}
