// As fontes da vista Contas, sem daemon: a do Claude (núcleo) e as dos plugins instalados (`lib/plugins.js`). Cada uma
// roda um comando (pelo `sh` limpo de `comando.js`) ou lê um arquivo pequeno e devolve `{ leitura }` ou
// `{ aviso: { tipo, texto } }`, nunca lança. Quem roda o processo (`exec`) e lê o arquivo (`lerArquivo`) é passado:
// módulo puro. Sem plugin nenhum, só o Claude tem fonte (D79).
import { ARGV_DO_CLAUDE, SEGUNDOS_DO_CLAUDE, lerSaidaDoClaude } from "./claude.js";
import { caminhoDaChave } from "./chave.js";
import { AVISO_SEM_NODE, comandoLimpo, situacao } from "./comando.js";
import { caminhosDe } from "../caminhos.js";
import { PASTA_DOS_PLUGINS } from "../plugins.js";
import { valorExpandido } from "../agentes-proprios.js";

/** A pasta de um plugin embutido instalado (`mods/jsmd-herdr/plugins/<id>` na casa do herdr-app). */
export const pastaDoPlugin = (casaDoApp, id) => `${casaDoApp}/mods/jsmd-herdr/${PASTA_DOS_PLUGINS}/${id}`;
/** A pasta vazia de cada CLI (o claude e o agy não leem projeto nenhum). */
export const pastaDeUso = (casaDoApp, id) => `${caminhosDe(casaDoApp).uso}/${id}`;

/**
 * `registro`: o de `lib/plugins.js` (provedores e esperas). `exec(comando, args, opcoes)`: o do herdr.
 * `lerArquivo(caminho)`: texto ou null. `casa()`, `casaDoApp()`: pastas. `agora()`: relógio (ms). `nodeDoMod()`: o
 * caminho do Node (o que o instalador gravou) ou `node`. `configDaChave(id)`: o arquivo da chave configurado para o
 * provedor (só o caminho; a chave em si nunca passa pelo JS), ou null para o padrão. `proprios`: os agentes próprios
 * da vista Agentes (`{ id, base, variavel, valor }`, o id já de provedor): cada um usa a fonte da base com a variável no
 * ambiente do comando (`env VAR=valor …`; o claude da empresa é o `/usage` com outro CLAUDE_CONFIG_DIR).
 * Devolve `{ [id]: () => Promise<…> }`: o Claude, cada provedor com fonte e, com o plugin delas, as `esperas`.
 */
export function criarFontes({ registro, exec, lerArquivo, casa, casaDoApp, nodeDoMod = async () => "node", configDaChave = /** @type {(id: string) => string | null} */ (() => null), agora = () => Date.now(), proprios = /** @type {{ id: string, base: string, variavel: string, valor: string }[]} */ ([]) }) {
  const rodar = async ({ argv, pasta, segundos, programa }) => {
    const { comando, args, opcoes } = comandoLimpo({ argv, pasta, segundos });
    let r;
    try {
      r = await exec(comando, args, opcoes);
    } catch (erro) {
      r = { rejeitou: true, erro };
    }
    const s = situacao(r, programa, segundos);
    if (s.aviso?.tipo === "ausente" && programa === "node") s.aviso.texto = AVISO_SEM_NODE;
    return s;
  };
  const provedores = registro?.provedores ?? [];
  const ctx = {
    rodar,
    rodarNode: async (script, args, segundos, pasta) => rodar({ argv: [await nodeDoMod(), script, ...args], pasta, segundos: segundos + 5, programa: "node" }),
    lerArquivo,
    casa,
    casaDoApp,
    agora,
    pastaDeUso: (id) => pastaDeUso(casaDoApp(), id),
    pastaDoPlugin: (id) => pastaDoPlugin(casaDoApp(), id),
    arquivoDaChave: (id) => {
      const p = provedores.find((x) => x.id === id);
      return p?.chave ? caminhoDaChave(configDaChave(id), casaDoApp(), casa(), p.chave.arquivo) : null;
    },
    /** Os nomes no `delegate.sh` dos provedores instalados. */
    agentes: () => provedores.map((p) => p.agente).filter(Boolean),
  };

  const fonteDoClaude = (rodarComo, pasta) => async () => {
    const s = await rodarComo({ argv: ARGV_DO_CLAUDE, pasta: pastaDeUso(casaDoApp(), pasta), segundos: SEGUNDOS_DO_CLAUDE, programa: "claude" });
    if (s.aviso) return s;
    // Com erro, o claude ainda responde o JSON com `is_error` (ex.: sem login): o parser diz o motivo.
    if (!s.ok && !s.stdout.trim()) return { aviso: { tipo: "erro", texto: `o claude saiu com ${s.code}: ${s.stderr.trim().split("\n")[0]?.slice(0, 100) ?? ""}`.trim() } };
    return lerSaidaDoClaude(s.stdout, agora());
  };
  /** @type {Record<string, () => Promise<any>>} */
  const fontes = { claude: fonteDoClaude(rodar, "claude") };
  for (const p of provedores) if (p.fonte && p.id !== "claude") fontes[p.id] = p.fonte(ctx);
  for (const x of proprios ?? []) {
    /** @param {{ argv: string[], pasta?: string, segundos: number, programa: string }} o */
    const comAmbiente = (o) => rodar({ ...o, argv: ["env", `${x.variavel}=${valorExpandido(x.valor, casa())}`, ...o.argv] });
    if (x.base === "claude") fontes[x.id] = fonteDoClaude(comAmbiente, x.id);
    else {
      const p = provedores.find((y) => y.id === x.base);
      if (p?.fonte) {
        fontes[x.id] = p.fonte({
          ...ctx, rodar: comAmbiente,
          rodarNode: async (script, args, segundos, pasta) => comAmbiente({ argv: [await nodeDoMod(), script, ...args], pasta, segundos: segundos + 5, programa: "node" }),
        });
      }
    }
  }
  if (registro?.esperas) fontes.esperas = registro.esperas.fonte(ctx);
  return fontes;
}
