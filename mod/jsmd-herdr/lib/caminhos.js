// Onde mora cada dado do mod, na casa do herdr-app (`appHome()`): tudo em `data/jsmd-herdr-mod/` (nunca na pasta de
// dados da instalação antiga, sem o sufixo `-mod`, D69). Puro: recebe a casa. Usado pelo mod, pelos programas de fora
// (o de tickets mora no plugin `fluxo`) e pelo instalador, para todos concordarem.
export const DADOS = "data/jsmd-herdr-mod";
/** As pastas de dados que o instalador cria (e o desinstalar não apaga: são dados da pessoa). */
export const PASTAS_DE_DADOS = ["entrada", "epicos", "gestores", "orientacoes", "relatos", "tmp"];
/** Os programas de fora do mod, relativos à casa. */
export const SCRIPTS = "mods/jsmd-herdr/scripts";
export const SCRIPT_DE_USO = `${SCRIPTS}/uso.mjs`;
/** O Node que o instalador gravou (uma linha), relativo à casa. */
export const ARQUIVO_DO_NODE = `${DADOS}/node`;
/** O registro do instalador, relativo à casa. */
export const REGISTRO_DA_INSTALACAO = `${DADOS}/instalado.json`;
/** O registro dos plugins (origem, dono e hash por arquivo), relativo à casa. */
export const REGISTRO_DOS_PLUGINS = `${DADOS}/plugins.json`;

const semBarra = (casa) => String(casa ?? "").replace(/\/+$/, "");

/** Os caminhos absolutos de uma casa. `epicosDaPasta(null)` é a pasta de todos os épicos. */
export function caminhosDe(casa) {
  const raiz = semBarra(casa);
  const dados = `${raiz}/${DADOS}`;
  return {
    casa: raiz,
    dados,
    epicos: `${dados}/epicos`,
    epicosDaPasta: (pasta) => (pasta ? `${dados}/epicos/${pasta}` : `${dados}/epicos`),
    entrada: `${dados}/entrada`,
    // A pasta neutra do gestor de um épico de vários repositórios sem raiz comum útil (G02): uma por épico, para o
    // pedido de confiança do agente ficar só nela.
    gestorDoEpico: (pasta, epico) => `${dados}/gestores/${pasta}/${epico}`,
    orientacoes: `${dados}/orientacoes`,
    orientacoesDaPasta: (pasta) => `${dados}/orientacoes/${pasta}`,
    relatos: `${dados}/relatos`,
    tmp: `${dados}/tmp`,
    uso: `${dados}/uso`,
    /** O "já avisado" do aviso de limite (`lib/limites-do-mod.js`): um arquivo, não uma pasta. */
    avisosDeLimite: `${dados}/avisos-de-limite.json`,
    // As especializações (uma `.md` por id): a pasta NÃO é criada pelo instalador, nasce na primeira leitura com os padrões.
    especializacoes: `${dados}/especializacoes`,
    catalogo: `${dados}/catalogo.json`,
    // A cópia da equipe antiga (`shared`), gravada uma vez antes de o catálogo valer.
    backupDaEquipe: `${dados}/equipe-antes-do-catalogo.json`,
    node: `${raiz}/${ARQUIVO_DO_NODE}`,
    scriptDeUso: `${raiz}/${SCRIPT_DE_USO}`,
  };
}
