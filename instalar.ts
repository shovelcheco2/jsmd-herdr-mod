// Instala o mod do jsmd-herdr numa casa do herdr-app: `mod/jsmd-herdr/**` vai para `<casa>/mods/jsmd-herdr/**` e
// `layouts/*.json` para `<casa>/layouts/` (o `jsmd-herdr-mod.json` é gerado: o base mais os blocos dos plugins
// instalados). O editor (`mod/jsmd-herdr-editor/`) é um plugin de pasta própria, que entra pelo gerenciador (MP-b).
//
// Só mexe no que é dele. O que instalou fica em `<casa>/data/jsmd-herdr-mod/instalado.json` com o sha256 de cada arquivo:
//  - arquivo cujo conteúdo ainda bate com o registro é nosso e pode ser atualizado ou removido;
//  - arquivo editado pelo usuário (hash diferente) é preservado (com `forcar`, a versão dele vai para `.antes-<data>`);
//  - arquivo que está na casa mas não está no registro não é nosso: nunca é sobrescrito sem `forcar` nem apagado;
//  - registro ilegível = "não sei o que é meu": o comportamento do item anterior vale para tudo.
// Nesta fase nada vai para a casa do usuário sem `--casa` explícito.
//
// Plugins embutidos (D81, plano 4.2): `mod/jsmd-herdr/plugins/<id>/` da fonte NÃO entra com o núcleo. Cada plugin é
// instalado à parte (`--plugins a,b`) em `<casa>/mods/jsmd-herdr/plugins/<id>/`, com dono e hash por arquivo no
// registro dos plugins (`data/jsmd-herdr-mod/plugins.json`), e o índice de imports (`plugins/indice.js`) é gerado a
// partir do que está instalado: gravado por último ao instalar e primeiro ao remover (um import de arquivo que ainda
// não existe derruba a recarga do mod, pesquisa 6.13). Reinstalar o núcleo não apaga `plugins/`: atualiza os plugins
// instalados a partir da mesma fonte e regrava o índice. A fonte (o caminho desta cópia e o commit dela) fica no
// registro dos plugins: os plugins nossos vêm dessa cópia local, sem rede (D84).
// Migração (a casa que já tinha o mod antes dos plugins): a primeira reinstalação já instala os plugins dos provedores
// que a configuração das contas e a equipe usam, lidas do `shared.json` da casa (sem mudar nada nele). A da MP-b:
// a casa que tinha Portas no núcleo (o `substitui` do `plugin.json`) recebe o plugin, e o editor que era do núcleo
// passa a ser do plugin, com os arquivos onde estão.
// O gerenciador (a vista `config-plugins`, pela ponte `lib/plugins-do-mod.js`) chama o modo de plano (`--planejar`, só
// leitura, JSON) e depois confirma com `--plano <assinatura>`: aplica só se nada mudou entre os dois.
//
// Uso: node instalar.ts --casa <pasta> [--desinstalar] [--forcar] [--casa-do-usuario]
//      node instalar.ts --casa <pasta> --plugins a,b | --remover-plugins a,b | --listar-plugins | --regravar-plugins
//      node instalar.ts --casa <pasta> --planejar --plugins a,b | --planejar --remover-plugins a,b   (com --json)
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARQUIVO_DO_NODE, DADOS, PASTAS_DE_DADOS, REGISTRO_DA_INSTALACAO, REGISTRO_DOS_PLUGINS } from "./mod/jsmd-herdr/lib/caminhos.js";
import { igual } from "./mod/jsmd-herdr/lib/igual.js";
import { INDICE, PASTA_DOS_PLUGINS, RE_ID, canonicoDoLayout, gerarIndice, idsDoLayout, montarLayout, validarBotoesDoPlugin, validarLayoutDoPlugin, validarTeclasDoPlugin } from "./mod/jsmd-herdr/lib/plugins.js";
import { TECLAS, mesclarTeclas } from "./mod/jsmd-herdr/lib/teclas.js";

export const FONTE = dirname(fileURLToPath(import.meta.url));
// Os caminhos dos dados vêm de `lib/caminhos.js`, o mesmo que o mod e o programa de tickets usam: o registro, o Node
// que instalou (lido pelo mod em `lib/node-do-mod.js`) e as pastas de dados (o desinstalar não as apaga).
const REGISTRO = REGISTRO_DA_INSTALACAO;
export { PASTAS_DE_DADOS };
/** O que o instalador pode possuir na casa; o registro com outro caminho é ignorado (não apaga o que não é do mod). */
const PREFIXOS = ["mods/jsmd-herdr/", "mods/jsmd-herdr-editor/", "layouts/"];
/** O mod do núcleo (`mod/jsmd-herdr`). Os outros mods da fonte (o editor) são plugins de pasta própria (MP-b). */
const MODS = ["jsmd-herdr"];
/** O keys.json da casa: só é tocado com `--teclas`, e só para acrescentar. */
const TECLAS_ARQUIVO = "keys.json";
/** Pastas do herdr-app que o instalador nunca remove, mesmo vazias. */
const PASTAS_DO_HERDR = ["mods", "layouts", "data"];

export type Opcoes = {
  casa: string;
  /** O Node a gravar para o mod (padrão: o que roda o instalador). */
  node?: string;
  /** Raiz com `mod/jsmd-herdr/`, `mod/jsmd-herdr-editor/` (opcional) e `layouts/` (o padrão: este repositório). */
  fonte?: string;
  /** Sobrescreve o que o usuário editou ou o que não é nosso, guardando a versão antiga em `<arquivo>.antes-<data>`. */
  forcar?: boolean;
  /** Junta as teclas do jsmd-herdr à seção `layout:jsmd-herdr-mod` do `<casa>/keys.json`, sem trocar tecla que já existe. */
  teclas?: boolean;
  /** A lista permitida de terceiros (o padrão é a do instalador; os testes passam a deles): alinha o encaixe dos instalados. */
  listaPermitida?: readonly Terceiro[];
};
export type ConflitoDeTecla = { tecla: string; atual: unknown; nosso: unknown };
export type Resumo = {
  instalados: string[]; atualizados: string[]; preservados: string[]; removidos: string[];
  /** Os plugins: os já instalados atualizados da fonte, os da migração e o índice. */
  plugins: ResumoDosPlugins;
  /** Só com `teclas`: o que foi acrescentado ao keys.json e o que ficou como o usuário tinha. */
  teclas?: { adicionadas: string[]; conflitos: ConflitoDeTecla[] };
};
export type ResumoDaRemocao = { removidos: string[]; ficaram: string[] };
/** O que aconteceu com os plugins numa instalação (do núcleo ou só de plugins). */
export type ResumoDosPlugins = {
  instalados: string[]; atualizados: string[]; preservados: string[]; removidos: string[];
  /** O índice de imports: gravado, igual (já estava certo), preservado (editado, sem `forcar`) ou adiado (`semIndice`). */
  indice: "gravado" | "igual" | "preservado" | "adiado";
  /** O layout gerado (base + blocos dos plugins): gravado, igual, preservado (editado), sem base na fonte ou adiado. */
  layout?: "gravado" | "igual" | "preservado" | "sem-base" | "adiado";
  /** As teclas dos plugins na seção do keys.json da casa (só se a pessoa a tem). */
  teclas?: { adicionadas: string[]; removidas: string[] };
  /** Os plugins que a migração trouxe (só na primeira reinstalação de uma casa que já tinha o mod). */
  migrados?: string[];
  /** Plugins do registro que ficaram fora do índice porque o `plugin.js` deles não está na casa (apagado à mão). */
  foraDoIndice?: string[];
  /** O que a pessoa precisa saber e o instalador não resolve sozinho (o encaixe antigo num layout editado à mão). */
  avisos?: string[];
};

export class ErroDeInstalacao extends Error {}

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

type Registro = { versao: 1; arquivos: Record<string, string> };

// O nome antigo do mod (agentshift, até 2026-12-06). A casa instalada com ele passa ao novo antes de qualquer operação:
// as pastas mudam de nome (com os hashes, o registro segue valendo) e os nomes dentro dos registros e do keys.json
// também. O que já existe com o nome novo nunca é sobrescrito.
const PASTAS_DO_NOME_ANTIGO: readonly [string, string][] = [
  ["mods/agentshift", "mods/jsmd-herdr"],
  ["mods/agentshift-editor", "mods/jsmd-herdr-editor"],
  ["mods/agentshift-escritorio", "mods/jsmd-herdr-escritorio"],
  ["layouts/agentshift-mod.json", "layouts/jsmd-herdr-mod.json"],
  // O estado do layout que o herdr-app guarda (tamanhos, aba ativa e a árvore com os nomes dos mods).
  ["layouts/.state/agentshift-mod.json", "layouts/.state/jsmd-herdr-mod.json"],
  ["data/agentshift-mod", "data/jsmd-herdr-mod"],
  ["data/agentshift", "data/jsmd-herdr"],
  ["data/agentshift-editor", "data/jsmd-herdr-editor"],
  ["data/agentshift-escritorio", "data/jsmd-herdr-escritorio"],
];
const TROCAS_DO_NOME_ANTIGO: readonly [RegExp, string][] = [
  [/^layout:agentshift-mod$/, "layout:jsmd-herdr-mod"],
  [/^agentshift-mod$/, "jsmd-herdr-mod"],
  [/^layouts\/agentshift-mod\.json$/, "layouts/jsmd-herdr-mod.json"],
  [/^(mods|data)\/agentshift(-editor|-escritorio|-mod)?(?=\/|$)/, "$1/jsmd-herdr$2"],
  [/^agentshift(-editor|-escritorio)?(?=\.|$)/, "jsmd-herdr$1"],
];
const nomeNovo = (s: string) => TROCAS_DO_NOME_ANTIGO.reduce((t, [re, por]) => t.replace(re, por), s);
function comNomesNovos(v: unknown): unknown {
  if (typeof v === "string") return nomeNovo(v);
  if (Array.isArray(v)) return v.map(comNomesNovos);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [nomeNovo(k), comNomesNovos(x)]));
  return v;
}

/** Passa a casa do nome antigo ao novo. Devolve o que fez (vazio: nada a fazer), com o que ficou por já existir. */
export function migrarNomeAntigo(casaDada: string): string[] {
  const casa = resolve(casaDada);
  const feito: string[] = [];
  for (const [velho, novo] of PASTAS_DO_NOME_ANTIGO) {
    if (!existsSync(join(casa, velho))) continue;
    if (existsSync(join(casa, novo))) {
      feito.push(`${velho} ficou: ${novo} já existe`);
      continue;
    }
    renameSync(join(casa, velho), join(casa, novo));
    feito.push(`${velho} → ${novo}`);
  }
  for (const rel of [REGISTRO_DA_INSTALACAO, REGISTRO_DOS_PLUGINS, TECLAS_ARQUIVO, "layouts/.state/jsmd-herdr-mod.json"]) {
    const caminho = join(casa, rel);
    if (olhar(caminho).tipo !== "arquivo") continue;
    const texto = readFileSync(caminho, "utf8");
    if (!texto.includes("agentshift")) continue;
    let dado: unknown;
    try {
      dado = JSON.parse(texto);
    } catch {
      continue; // ilegível: o instalador já trata o registro ilegível, e o keys.json fica como o usuário deixou
    }
    const novo = comNomesNovos(dado);
    if (igual(novo, dado)) continue;
    escreverAtomico(caminho, `${JSON.stringify(novo, null, 2)}\n`);
    feito.push(rel);
  }
  return feito;
}

const caminhoSeguro = (rel: string) => PREFIXOS.some((p) => rel.startsWith(p)) && !rel.split("/").some((s) => s === ".." || s === "." || s === "");

/** O registro, ou `undefined` se não existe ou não dá para confiar nele (então nada é "meu"). */
function lerRegistro(casa: string): { registro?: Registro; ilegivel: boolean } {
  let bruto: string;
  try {
    bruto = readFileSync(join(casa, REGISTRO), "utf8");
  } catch {
    return { ilegivel: false };
  }
  try {
    const r = JSON.parse(bruto);
    if (r?.versao !== 1 || typeof r.arquivos !== "object" || r.arquivos === null || Array.isArray(r.arquivos)) throw new Error("formato");
    const arquivos: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.arquivos)) if (typeof v === "string" && /^[0-9a-f]{64}$/.test(v) && caminhoSeguro(k)) arquivos[k] = v;
    return { registro: { versao: 1, arquivos }, ilegivel: false };
  } catch {
    return { ilegivel: true };
  }
}

/** Arquivo temporário ao lado + rename: o herdr-app nunca vê um arquivo pela metade. */
function escreverAtomico(caminho: string, conteudo: Buffer | string): void {
  mkdirSync(dirname(caminho), { recursive: true });
  const tmp = join(dirname(caminho), `.${caminho.split("/").pop()}.tmp-${process.pid}`);
  try {
    writeFileSync(tmp, conteudo);
    renameSync(tmp, caminho);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

function gravarRegistro(casa: string, r: Registro): void {
  const arquivos = Object.fromEntries(Object.entries(r.arquivos).sort(([a], [b]) => (a < b ? -1 : 1)));
  const texto = JSON.stringify({ versao: 1, arquivos }, null, 2) + "\n";
  const atual = join(casa, REGISTRO);
  if (existsSync(atual) && readFileSync(atual, "utf8") === texto) return;
  escreverAtomico(atual, texto);
}

/** O que há no caminho: arquivo comum com seu hash, ou outra coisa (link, pasta), ou nada. */
function olhar(caminho: string): { tipo: "nada" } | { tipo: "arquivo"; hash: string } | { tipo: "outro" } {
  let st;
  try {
    st = lstatSync(caminho);
  } catch {
    return { tipo: "nada" };
  }
  return st.isFile() ? { tipo: "arquivo", hash: sha(readFileSync(caminho)) } : { tipo: "outro" };
}

/** Tira as pastas vazias de `rel` para cima, parando nas pastas do herdr-app e na casa. */
function podarVazias(casa: string, rel: string): void {
  let d = dirname(rel);
  while (d !== "." && !PASTAS_DO_HERDR.includes(d)) {
    try {
      rmdirSync(join(casa, d)); // só remove se estiver vazia
    } catch {
      return;
    }
    d = dirname(d);
  }
}

/** Remove `rel` da casa se ainda é o arquivo que instalamos (mesmo hash). Diz o que aconteceu. */
function removerSeIntacto(casa: string, rel: string, hash: string): "removido" | "ficou" | "sumiu" {
  const achado = olhar(join(casa, rel));
  if (achado.tipo === "nada") return "sumiu";
  if (achado.tipo !== "arquivo" || achado.hash !== hash) return "ficou";
  rmSync(join(casa, rel));
  podarVazias(casa, rel);
  return "removido";
}

function dataParaBackup(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, "Z").replace(/[-:]/g, "");
}

function guardarAntiga(caminho: string): void {
  const base = `${caminho}.antes-${dataParaBackup()}`;
  let destino = base;
  for (let n = 2; existsSync(destino); n++) destino = `${base}-${n}`;
  renameSync(caminho, destino);
}

/** Os arquivos da fonte: `mod/jsmd-herdr/**`, `mod/jsmd-herdr-editor/**` e `layouts/*.json`, por caminho relativo à casa. */
function lerFonte(fonte: string): Map<string, Buffer> {
  if (!existsSync(join(fonte, "mod", MODS[0]))) throw new ErroDeInstalacao(`a fonte não tem mod/${MODS[0]}: ${join(fonte, "mod", MODS[0])}`);
  const arquivos = new Map<string, Buffer>();
  for (const mod of MODS) {
    const pastaDoMod = join(fonte, "mod", mod);
    if (!existsSync(pastaDoMod)) continue;
    for (const d of readdirSync(pastaDoMod, { recursive: true, withFileTypes: true }))
      if (d.isFile()) {
        const rel = join(d.parentPath, d.name).slice(pastaDoMod.length + 1);
        // `plugins/` não é do núcleo: cada plugin entra à parte, e o índice é gerado (`instalarPlugins`).
        if (mod === MODS[0] && (rel === PASTA_DOS_PLUGINS || rel.startsWith(`${PASTA_DOS_PLUGINS}/`))) continue;
        arquivos.set(`mods/${mod}/${rel}`, readFileSync(join(d.parentPath, d.name)));
      }
  }
  const pastaDeLayouts = join(fonte, "layouts");
  if (existsSync(pastaDeLayouts))
    for (const d of readdirSync(pastaDeLayouts, { withFileTypes: true }))
      if (d.isFile() && d.name.endsWith(".json")) arquivos.set(`layouts/${d.name}`, readFileSync(join(pastaDeLayouts, d.name)));
  return arquivos;
}

/** Calcula a mescla das teclas (sem gravar): um keys.json inválido falha aqui, antes de qualquer cópia. */
function prepararTeclas(casa: string) {
  const caminho = join(casa, TECLAS_ARQUIVO);
  const achado = olhar(caminho);
  if (achado.tipo === "outro") throw new ErroDeInstalacao(`${caminho} não é um arquivo comum; as teclas não foram tocadas`);
  const atual = achado.tipo === "arquivo" ? readFileSync(caminho, "utf8") : null;
  try {
    const m = mesclarTeclas(atual, TECLAS);
    return { caminho, atual, ...m };
  } catch (e) {
    throw new ErroDeInstalacao(`${caminho} não pôde ser lido (${(e as Error).message}); nada foi gravado`);
  }
}

export function instalar(o: Opcoes): Resumo {
  const casa = resolve(o.casa);
  const raizDaFonte = resolve(o.fonte ?? FONTE);
  const fonte = lerFonte(raizDaFonte);
  // O layout do mod é gerado (base + blocos dos plugins) e gravado depois dos plugins, por `gravarLayout`.
  fonte.delete(LAYOUT_DO_MOD);
  const teclas = o.teclas ? prepararTeclas(casa) : undefined;
  const { registro, ilegivel } = lerRegistro(casa);
  // Registro que não dá para ler vai ser reescrito: a cópia fica ao lado, com a lista do que era nosso.
  if (ilegivel) renameSync(join(casa, REGISTRO), `${join(casa, REGISTRO)}.ilegivel-${dataParaBackup()}`);
  const antes = registro?.arquivos ?? {};
  const depois: Record<string, string> = {};
  if (antes[LAYOUT_DO_MOD]) depois[LAYOUT_DO_MOD] = antes[LAYOUT_DO_MOD];
  // A casa já tinha o mod (antes dos plugins, ou não): a migração só vale para ela.
  const jaTinhaOMod = Object.keys(antes).length > 0 || ilegivel;
  const { migrar, adotar } = migracao(casa, raizDaFonte, antes, jaTinhaOMod);
  const adotados = new Set(Object.values(adotar).flatMap((a) => Object.keys(a)));
  // O que o registro dos plugins já tem como dele (o editor, os de terceiros) não é do núcleo, mesmo que o registro do
  // núcleo ainda o liste (uma queda entre as gravações dos dois registros).
  const dosPlugins = new Set(Object.keys(lerRegistroDosPlugins(casa).registro.arquivos));
  const r = { instalados: [], atualizados: [], preservados: [], removidos: [] } as unknown as Resumo;
  // O índice antes do núcleo: o `lib/registro.js` novo o importa (a casa de antes dos plugins não o tem).
  mkdirSync(casa, { recursive: true });
  const indiceNovo = garantirIndice(casa);

  for (const [rel, conteudo] of [...fonte].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const hash = sha(conteudo);
    const caminho = join(casa, rel);
    const achado = olhar(caminho);
    if (achado.tipo === "nada") {
      escreverAtomico(caminho, conteudo);
      depois[rel] = hash;
      r.instalados.push(rel);
    } else if (achado.tipo === "arquivo" && achado.hash === hash) {
      depois[rel] = hash; // já é o que instalaríamos: adota sem escrever
    } else if (achado.tipo === "arquivo" && antes[rel] === achado.hash) {
      escreverAtomico(caminho, conteudo); // nosso e intacto
      depois[rel] = hash;
      r.atualizados.push(rel);
    } else if (o.forcar && achado.tipo === "arquivo") {
      guardarAntiga(caminho);
      escreverAtomico(caminho, conteudo);
      depois[rel] = hash;
      r.atualizados.push(rel);
    } else {
      // Editado, alheio, ou link/pasta no lugar do arquivo. O registro guarda o hash antigo, se havia: segue "editado".
      if (antes[rel]) depois[rel] = antes[rel];
      r.preservados.push(rel);
    }
  }

  // O que instalamos antes e saiu da fonte: sai da casa só se ainda é o que instalamos. O que um plugin adota (o editor
  // que era do núcleo) fica: passa ao registro dos plugins.
  for (const [rel, hash] of Object.entries(antes)) {
    if (fonte.has(rel) || rel === LAYOUT_DO_MOD || ehDosPlugins(rel, []) || adotados.has(rel) || dosPlugins.has(rel)) continue;
    const fim = removerSeIntacto(casa, rel, hash);
    if (fim === "removido") r.removidos.push(rel);
    else if (fim === "ficou") r.preservados.push(rel); // editado: fica, mas deixa de ser acompanhado
  }

  // O Node que rodou o instalador: o herdr-app aberto pelo menu não herda o PATH do nvm, e o mod roda scripts em Node.
  escreverAtomico(join(casa, ARQUIVO_DO_NODE), `${o.node ?? process.execPath}\n`);
  // As pastas de dados que o mod grava: o mod não cria pasta (o writeTextFile grava arquivo), e a vigia precisa delas.
  for (const p of PASTAS_DE_DADOS) mkdirSync(join(casa, DADOS, p), { recursive: true });
  // Os plugins: os já instalados seguem a fonte, a migração traz os que a casa usa, o índice e o layout no fim.
  const layoutExistia = olhar(join(casa, LAYOUT_DO_MOD)).tipo !== "nada";
  r.plugins = sincronizarPlugins({ casa, raiz: raizDaFonte, forcar: o.forcar, migrar, adotar, indiceNovo, nucleo: depois, listaPermitida: o.listaPermitida });
  if (r.plugins.layout === "gravado") (layoutExistia ? r.atualizados : r.instalados).push(LAYOUT_DO_MOD);
  else if (r.plugins.layout === "preservado") r.preservados.push(LAYOUT_DO_MOD);
  delete r.plugins.layout; // no resumo do núcleo, o layout vai nas listas dele
  for (const lista of [r.instalados, r.atualizados, r.preservados]) lista.sort();
  gravarRegistro(casa, { versao: 1, arquivos: depois });
  if (teclas) {
    // Só grava se mudou: rodar de novo não toca no arquivo do usuário.
    if (teclas.adicionadas.length || teclas.atual === null) escreverAtomico(teclas.caminho, teclas.texto);
    r.teclas = { adicionadas: teclas.adicionadas, conflitos: teclas.conflitos };
  }
  return r;
}

/**
 * A casa tem dados reais em alguma das `pastas` de `data/jsmd-herdr-mod/` (para `migrarComDados` no manifesto)?
 * Em `epicos`, conta apenas arquivo `.md` (ignora pastas vazias, travas `.lock` e temporários); nas demais pastas,
 * qualquer arquivo comum não oculto e fora de trava/temporário.
 */
function temDadosNaCasa(casa: string, pastas: string[]): boolean {
  for (const pasta of pastas) {
    const dir = join(casa, DADOS, pasta);
    if (!existsSync(dir)) continue;
    try {
      const entradas = readdirSync(dir, { recursive: true, withFileTypes: true });
      const soMd = pasta === "epicos";
      if (entradas.some((d) => d.isFile() && !d.name.startsWith(".") && (soMd ? d.name.endsWith(".md") : !d.name.endsWith(".lock") && !d.name.includes(".tmp-")))) {
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
}

/**
 * Os plugins que a reinstalação do núcleo traz numa casa que já tinha o mod: os da configuração (a primeira vez depois
 * dos plugins, MP-a), os que substituem arquivos que o núcleo tinha (condicionados a `migrarComDados`, quando o manifesto
 * o declara) e os plugins de pasta própria que eram do núcleo (o editor): estes são adotados, com os arquivos onde estão.
 */
function migracao(casa: string, raiz: string, antes: Record<string, string>, jaTinhaOMod: boolean) {
  const migrar = new Set<string>();
  const adotar: Record<string, Record<string, string>> = {};
  if (!jaTinhaOMod) return { migrar: [], adotar };
  const { registro: reg, existe } = lerRegistroDosPlugins(casa);
  const cat = pluginsDaFonte(raiz);
  if (!existe) for (const id of pluginsUsados(casa, [...cat.values()].map((e) => e.manifesto))) migrar.add(id);
  for (const [id, e] of cat) {
    if (reg.plugins[id]) continue;
    if (e.manifesto.substitui?.some((f) => antes[f])) {
      if (!e.manifesto.migrarComDados || temDadosNaCasa(casa, e.manifesto.migrarComDados)) migrar.add(id);
    }
    const mod = e.manifesto.forma === "plugin" ? e.manifesto.mod : null;
    const doNucleo = mod ? Object.fromEntries(Object.entries(antes).filter(([rel]) => rel.startsWith(`mods/${mod}/`))) : {};
    if (Object.keys(doNucleo).length) {
      adotar[id] = doNucleo;
      migrar.add(id);
    }
  }
  return { migrar: [...migrar].sort(), adotar };
}

// --- plugins ------------------------------------------------------------------------------------------------------
//
// Três formas (D81, D82, D84; MP-b): o embutido (`mod/jsmd-herdr/plugins/<id>/`, entra pelo índice de imports), o mod à
// parte nosso (`mod/<nome>/plugin.json` com `forma: "plugin"`, como o editor: os arquivos vão para `mods/<nome>/`) e o de
// terceiros (só da `LISTA_PERMITIDA`, com repositório público, commit e hash fixos; o único que usa `git` e rede). Um
// plugin com tela traz no `plugin.json` o bloco do layout (`layout.janelas`/`layout.centro`, `layout.link_handlers`) e a
// tecla (`teclas`): o layout instalado é gerado (`montarLayout`) e a tecla vai à seção do keys.json, se a pessoa a tem.
// Ordem de gravação (pesquisa 6.13.2 e 6.15): ao instalar, arquivos, teclas, layout e o índice por último; ao remover,
// layout, teclas e o índice primeiro, depois os arquivos.

/** O que é do registro dos plugins, e não do núcleo: `mods/jsmd-herdr/plugins/**` e as pastas dos plugins de pasta própria dele. */
const PREFIXO_DOS_PLUGINS = `mods/${MODS[0]}/${PASTA_DOS_PLUGINS}/`;
const CAMINHO_DO_INDICE = `mods/${MODS[0]}/${INDICE}`;
/** O layout do mod: gerado do `layouts/jsmd-herdr-mod.json` da fonte mais os blocos dos plugins instalados. */
const LAYOUT_DO_MOD = "layouts/jsmd-herdr-mod.json";
const SECAO_DAS_TECLAS = "layout:jsmd-herdr-mod";
/** O dono do índice no registro: fora do formato de id de plugin, para nenhum plugin (nem um chamado `indice`) o tomar. */
const DONO_DO_INDICE = ":indice";
/** Mods que nenhum plugin de fora pode tomar. */
const MODS_RESERVADOS = new Set(["jsmd-herdr", "jsmd-herdr-editor", "toast", "pane"]);

/** Uma fonte de plugin: a cópia local (os nossos, D84) ou o repositório fixado (terceiros). */
export type Origem =
  | { tipo: "local"; caminho: string; commit: string | null; alterada: boolean }
  | { tipo: "terceiro"; repositorio: string; commit: string; hash: string };
type Forma = "embutido" | "plugin" | "terceiro";
/** Um botão do plugin de pasta própria nas ferramentas do topo: abre e fecha a coluna do `lado` dele (ajustes de 2026-12-05). */
type BotaoDoPlugin = { coluna: string; icone: string; dica: string };
type ItemDoPlugin = { nome: string; forma: Forma; origem: Origem; instaladoEm: string; mod?: string; layout?: any; teclas?: Record<string, string>; botoes?: BotaoDoPlugin[] };
/** O registro dos plugins: a fonte do mod, os plugins instalados, cada arquivo com dono e hash, e a forma do layout gerado. */
export type RegistroDosPlugins = {
  versao: 1;
  origem: Origem | null;
  plugins: Record<string, ItemDoPlugin>;
  arquivos: Record<string, { dono: string; hash: string }>;
  layout?: { canonico: string };
};
/** O `plugin.json` de um plugin (ou a entrada da lista permitida, para um de terceiros). */
export type Manifesto = {
  id: string; nome: string; descricao: string; forma: Forma; provedores: string[]; programas: string[]; delegate: boolean;
  mod?: string; layout?: any; teclas?: Record<string, string>; substitui?: string[]; migrarComDados?: string[]; botoes?: BotaoDoPlugin[];
  /** O que não segue o contrato (bloco de layout de outro mod, tecla de outro mod): instalar recusa com estes motivos. */
  recusas?: string[];
};
/**
 * Um programa de fora que o plugin precisa (o CLI do skillshare): o catálogo diz se falta, sem impedir a instalação.
 * `config`: o arquivo de configuração que o programa exige (só conferido com o programa achado, por `stat`, sem rodar
 * nada): `variavel` (que aponta o arquivo direto) ou `$XDG_CONFIG_HOME/<arquivo>`, senão `~/.config/<arquivo>`.
 */
export type Requisito = { programa: string; dica?: string; pastas?: string[]; config?: { variavel?: string; arquivo: string; dica: string } };
/**
 * Um plugin de terceiros: só da lista permitida, com o commit, o hash de cada arquivo e o da subpasta fixos (D82). O
 * hash da subpasta é o sha256 das linhas `caminho\0sha256\n` dos arquivos, em ordem (`hashDaArvore`): os dois têm de bater.
 */
export type Terceiro = {
  id: string; nome: string; descricao?: string; repositorio: string; commit: string; hash: string; subpasta: string; mod: string;
  /** O sha256 de cada arquivo da subpasta no commit fixado, pelo caminho relativo a ela. */
  arquivos?: Record<string, string>;
  layout?: any; teclas?: Record<string, string>; botoes?: BotaoDoPlugin[];
  requer?: Requisito[];
  /** Arquivo (relativo à casa) que o gerenciador do próprio projeto deixa ao instalar o mod: com ele, é recusa. */
  marcador?: string;
};

/** O hash da subpasta a partir dos hashes por arquivo (o mesmo de `hashDaArvore`). */
export function hashDosArquivos(arquivos: Record<string, string>): string {
  return sha(Object.keys(arquivos).sort().map((rel) => `${rel}\0${arquivos[rel]}\n`).join(""));
}

/**
 * A lista permitida de plugins de terceiros (D82): mora aqui, no instalador, e não se estende por opção de linha de
 * comando nem por arquivo da casa.
 *
 * - **skillshare** (M5, D83): o painel oficial do skillshare (`herdr/skillshare-mod`, licença MIT, `THIRD_PARTY.md`), na
 *   release v0.37.1, a do CLI que o usuário instalou. O encaixe é a coluna `skillshare-panel` da receita deles
 *   (`RECIPE.md`, "Add to the existing window") ao lado do painel, que começa escondida; o botão que a abre é nosso, nas
 *   ferramentas do topo ao lado de Plugins, com o `mark.svg` deles (`botoes`; o bloco `skillshare-toggle` à esquerda da
 *   barra de cima saiu nos ajustes de 2026-12-05). O painel acha o nó pelo id (o nosso botão faz `layout.toggle` nele,
 *   o fechar deles `layout.hide`) e só lê com ele à mostra (pesquisa 6.19).
 *   Para trocar de versão: o commit novo, os hashes (`node instalar.ts` não os calcula; ver o README) e a fixture
 *   `test/fixtures/skillshare-mod`.
 */
export const LISTA_PERMITIDA: readonly Terceiro[] = Object.freeze([
  Object.freeze({
    id: "skillshare",
    nome: "Painel do skillshare",
    descricao: "O painel oficial do skillshare: skills, agentes, MCPs, plugins e hooks entre as IAs. Um botão nas ferramentas da barra de cima, ao lado de Plugins, abre a coluna ao lado do painel. Precisa do CLI skillshare.",
    repositorio: "https://github.com/runkids/skillshare",
    commit: "abd93af287c95e0ef39d7352bc5bcb645b72d435", // v0.37.1, 2026-12-04
    subpasta: "herdr/skillshare-mod/mods/skillshare",
    mod: "skillshare",
    // o `skillshare plugin add --target herdr-app` deixa este marcador na casa (model.js, PANEL_UPDATE)
    marcador: ".skillshare-skillshare.json",
    hash: "b55f26e68db72be0a9d06b6cf3b290742422c6e314958bdc946700f1be6e0ab7",
    arquivos: {
      "channel.js": "50089c5eabe1b4b02d52d803b73a8863a1bb6c1d28f97b16b28b0142b65adf30",
      "icons/alert.svg": "6a4fb3ca0908ff4e743c7fc93a4c83fda904ef4fea8f1f6db9a5f87320f04015",
      "icons/both.svg": "d2e16c1e7b944b74a9ca550187f7f5f1a5fc2862c94e0ca4746917eed49cc7e3",
      "icons/check.svg": "4a45e6843f7e523b1168c1a4482d7613f390dcbdb4c890ce2f443e1b191aa119",
      "icons/chevron-down.svg": "d31a4e3a0d93fea7d41ce1dd0dcd77615d0c51e369021aa9feca38d62a7dc164",
      "icons/chevron-right.svg": "a8f5527dac775780f648cf6fb23953dd24d56c331e5596985770aab4f9b7279e",
      "icons/close.svg": "da6d3d64d9f8228777362dab04a1afe3d7206c1bcdb96829fe2b1bbcd7f48ebf",
      "icons/external.svg": "0adf9cba3a825c13efdcd6c4eafad2860b08b97192f61085044dc9eb71bd4761",
      "icons/folder.svg": "abc492fedf0a2f6c58468065cc009ef5ea14ead1920bd4e11ac4924a2d71c979",
      "icons/git.svg": "28dd09d8ab835c2c134b38afac55ec8111dd5cf3d80f7a04d29c53adac929c4e",
      "icons/omp-color.svg": "35900c176c8a1a6478e1a8628982e140744a0980d2ac6a2a77db6eb8732bb138",
      "icons/plus.svg": "bce17bc91b519ed053dfde50cc0e2975289acd18959ed2b8c6b62d057e0a8d0c",
      "icons/ring.svg": "9cfee72b7ebd881a00e67ff522c4f568ea10da1b893b6424b199607e1b02beeb",
      "icons/search.svg": "108f0cb97170e8acaa0d58d46680128fb0a3117f91410492bfb8739de85a8d05",
      "icons/shield.svg": "25022c4bb38f6babffe9085c355625026a777ab7ffd100f2b83ffa36faa24467",
      "icons/sync.svg": "63237db742a0852773fb0a91afc110b60a2e1d394bac8cb157a3dcf618c9a745",
      "icons/trash.svg": "6340dca13106990f394007c0219e3c913b5b1250c69d03fb07c0da09faa58373",
      "icons/universal-color.svg": "ea629a8a799afb4db9b2c72bb7f7cf0b9d0849d78127305191bc0794b7ba86da",
      "jobs.js": "5c45c85c367c445cb9a84ebc1b9e821e0451f07f05aa70e89a31ea110a967089",
      "loader.js": "55306dc91efb4c43d2a392b1f6927019e42cfe4f9f0d282818d018a897b4b02e",
      "main.js": "5d8eca6adc8e9c2353ede8ca5e9811263a4c3bfe0f8cc8bf3a4887f428ad5312",
      "mark.svg": "a5f96fd590d65bd9f101fbebc9a4845372361d972afbe6601a647ce1227968d9",
      "mod.json": "cbeda5656b22d1ae5b749e0877d709443b599b0250515d8de7bf5681fa2ccfa8",
      "model.js": "f3e84d68a6e889b6348307a8cb48fd687b86fc05e1cee14abb2089e1bf598a02",
      "operations.js": "743e807f5162ee7294d42c9fc5deb5b4dbc4f6f9b72a9f5fb77ed8d754e60d98",
      "version.js": "b23d89c2b3060eb9d1caaa56263689697aee9681a8642eeede3bc18f4b420ad3",
    },
    layout: {
      lado: [{ id: "skillshare-panel", type: "column", hidden: true, children: [{ id: "skillshare", type: "block", content: { mod: "skillshare" } }], size: { px: 400 }, min: 380, max: 720 }],
    },
    botoes: [{ coluna: "skillshare-panel", icone: "mark.svg", dica: "Painel do skillshare: skills, MCPs, plugins e hooks entre as IAs (abre ou fecha a coluna)" }],
    requer: [{
      programa: "skillshare",
      dica: "o painel roda o CLI skillshare; sem ele, abre e só mostra \"skillshare: not found\". Instale o CLI (github.com/runkids/skillshare) e reabra o painel",
      // onde o próprio painel procura, além do PATH (RECIPE.md, "Modules and dependencies")
      pastas: ["~/.local/bin", "~/go/bin", "/opt/homebrew/bin", "/usr/local/bin"],
      // sem configuração o painel só diz "config not found: run 'skillshare init' first" (internal/config/config.go:
      // ConfigPath e BaseDir: SKILLSHARE_CONFIG, senão $XDG_CONFIG_HOME/skillshare, senão ~/.config/skillshare)
      config: { variavel: "SKILLSHARE_CONFIG", arquivo: "skillshare/config.yaml", dica: "rode `skillshare init` num terminal" },
    }],
  }),
]);

type Entrada = { manifesto: Manifesto; arquivos: Map<string, Buffer> | null; terceiro?: Terceiro };

/** Erro de plano velho: a fonte ou a casa mudou entre o plano mostrado e a confirmação (refaça o plano). */
export class ErroDoPlano extends ErroDeInstalacao {}

/** A cópia local de onde se instala: o caminho e o commit (`git`), e se tem mudança fora do commit. Sem git: commit null. */
/**
 * O ambiente do `git` que o instalador roda: sem as variáveis que apontariam o git para outro repositório ou outra
 * configuração de quem chama (um `GIT_DIR` herdado faria o `init` da busca mexer nele), e sem perguntar senha.
 */
export function ambienteDoGit(origem: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(origem)) if (!/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|NAMESPACE|COMMON_DIR|PREFIX)$/.test(k)) env[k] = v;
  env.GIT_TERMINAL_PROMPT = "0";
  return env;
}

export function origemDe(raiz: string): Origem & { tipo: "local" } {
  const git = (args: string[]) => execFileSync("git", ["-C", raiz, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000, env: ambienteDoGit() }).trim();
  try {
    const commit = git(["rev-parse", "HEAD"]);
    let alterada = false;
    try {
      alterada = git(["status", "--porcelain", "--", "mod", "layouts"]) !== "";
    } catch {
      alterada = false;
    }
    return { tipo: "local", caminho: raiz, commit: /^[0-9a-f]{40}$/.test(commit) ? commit : null, alterada };
  } catch {
    return { tipo: "local", caminho: raiz, commit: null, alterada: false };
  }
}

const listaDeTextos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && RE_ID.test(x)) : []);
const semSaltos = (rel: string) => !rel.startsWith("/") && !rel.split("/").some((s) => s === ".." || s === "." || s === "");
const ehObjeto = (v: unknown): v is Record<string, any> => v !== null && typeof v === "object" && !Array.isArray(v);

/** O layout base da fonte (o objeto e os bytes), ou null. */
function layoutBase(raiz: string): { texto: Buffer; objeto: any } | null {
  try {
    const texto = readFileSync(join(raiz, LAYOUT_DO_MOD));
    return { texto, objeto: JSON.parse(texto.toString("utf8")) };
  } catch {
    return null;
  }
}

/** Os motivos de recusa do bloco de layout e das teclas de um plugin (vazio: serve). */
function recusasDe(m: { layout?: any; teclas?: unknown; botoes?: unknown; forma: Forma; mod?: string }, base: any): string[] {
  const mod = m.forma === "embutido" ? MODS[0] : (m.mod ?? "");
  return [...validarLayoutDoPlugin(m.layout, { mod, ids: base ? idsDoLayout(base) : [] }), ...validarTeclasDoPlugin(m), ...validarBotoesDoPlugin(m)];
}

function manifestoDe(m: any, id: string, forma: Forma, base: any): Manifesto {
  const x: Manifesto = {
    id, nome: typeof m.nome === "string" ? m.nome : id, descricao: typeof m.descricao === "string" ? m.descricao : "", forma,
    provedores: listaDeTextos(m.provedores), programas: listaDeTextos(m.programas), delegate: m.delegate === true,
    ...(forma !== "embutido" ? { mod: m.mod } : {}),
    ...(m.layout !== undefined ? { layout: m.layout } : {}),
    ...(m.teclas !== undefined ? { teclas: m.teclas } : {}),
    ...(m.botoes !== undefined ? { botoes: m.botoes } : {}),
    ...(Array.isArray(m.substitui) ? { substitui: m.substitui.filter((s: unknown) => typeof s === "string" && s.startsWith(`mods/${MODS[0]}/`) && semSaltos(s)) } : {}),
    ...(m.migrarComDados !== undefined ? { migrarComDados: Array.isArray(m.migrarComDados) ? m.migrarComDados.filter((s: unknown): s is string => typeof s === "string" && semSaltos(s)) : [] } : {}),
  };
  const recusas = recusasDe(x, base);
  if (recusas.length) x.recusas = recusas;
  return x;
}

function arquivosDaPasta(dir: string, prefixo: string): Map<string, Buffer> {
  const arquivos = new Map<string, Buffer>();
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }))
    if (f.isFile()) arquivos.set(`${prefixo}${join(f.parentPath, f.name).slice(dir.length + 1)}`, readFileSync(join(f.parentPath, f.name)));
  return new Map([...arquivos].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Os plugins nossos que a fonte oferece: os embutidos (`mod/jsmd-herdr/plugins/<id>/plugin.json`) e os plugins de pasta própria
 * (`mod/<nome>/plugin.json` com `forma: "plugin"` e `mod` igual ao nome da pasta), com os arquivos de cada um.
 */
export function pluginsDaFonte(raiz: string): Map<string, Entrada> {
  const achados = new Map<string, Entrada>();
  const base = layoutBase(raiz)?.objeto ?? null;
  const pasta = join(raiz, "mod", MODS[0], PASTA_DOS_PLUGINS);
  if (existsSync(pasta))
    for (const d of readdirSync(pasta, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!d.isDirectory() || !RE_ID.test(d.name)) continue;
      const dir = join(pasta, d.name);
      let m: any;
      try {
        m = JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8"));
      } catch {
        continue; // sem manifesto legível não é plugin
      }
      if (m?.id !== d.name || m.forma !== "embutido" || !existsSync(join(dir, "plugin.js"))) continue;
      achados.set(d.name, { manifesto: manifestoDe(m, d.name, "embutido", base), arquivos: arquivosDaPasta(dir, `${PREFIXO_DOS_PLUGINS}${d.name}/`) });
    }
  const mods = join(raiz, "mod");
  if (existsSync(mods))
    for (const d of readdirSync(mods, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!d.isDirectory() || d.name === MODS[0] || !RE_ID.test(d.name)) continue;
      let m: any;
      try {
        m = JSON.parse(readFileSync(join(mods, d.name, "plugin.json"), "utf8"));
      } catch {
        continue;
      }
      if (m?.forma !== "plugin" || m.mod !== d.name || typeof m.id !== "string" || !RE_ID.test(m.id) || achados.has(m.id)) continue;
      achados.set(m.id, { manifesto: manifestoDe(m, m.id, "plugin", base), arquivos: arquivosDaPasta(join(mods, d.name), `mods/${d.name}/`) });
    }
  return new Map([...achados].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** O que está torto numa entrada da lista permitida (vazio: serve). */
function tortoDoTerceiro(t: any): string[] {
  const e: string[] = [];
  if (!ehObjeto(t) || typeof t.id !== "string" || !RE_ID.test(t.id)) return ["id"];
  if (typeof t.repositorio !== "string" || !/^(https:\/\/|file:\/\/|\/)/.test(t.repositorio)) e.push("repositorio (https)");
  if (typeof t.commit !== "string" || !/^[0-9a-f]{40}$/.test(t.commit)) e.push("commit (40 hex)");
  if (typeof t.hash !== "string" || !/^[0-9a-f]{64}$/.test(t.hash)) e.push("hash (sha256)");
  if (typeof t.subpasta !== "string" || !semSaltos(t.subpasta)) e.push("subpasta");
  if (typeof t.mod !== "string" || !RE_ID.test(t.mod) || MODS_RESERVADOS.has(t.mod)) e.push("mod");
  if (t.arquivos !== undefined) {
    const a = t.arquivos;
    if (!ehObjeto(a) || !Object.keys(a).length || Object.entries(a).some(([rel, h]) => !semSaltos(rel) || typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h))) e.push("arquivos (caminho → sha256)");
    else if (hashDosArquivos(a as Record<string, string>) !== t.hash) e.push("arquivos (os hashes por arquivo não somam o hash da subpasta)");
  }
  if (t.marcador !== undefined && (typeof t.marcador !== "string" || !semSaltos(t.marcador))) e.push("marcador");
  if (t.requer !== undefined && (!Array.isArray(t.requer) || t.requer.some((r: any) => !ehObjeto(r) || typeof r.programa !== "string" || !/^[A-Za-z0-9._-]{1,40}$/.test(r.programa))))
    e.push("requer");
  else if (Array.isArray(t.requer) && t.requer.some((r: any) => r.config !== undefined && (!ehObjeto(r.config) || typeof r.config.arquivo !== "string" || !semSaltos(r.config.arquivo)
    || typeof r.config.dica !== "string" || (r.config.variavel !== undefined && (typeof r.config.variavel !== "string" || !/^[A-Z][A-Z0-9_]{0,40}$/.test(r.config.variavel))))))
    e.push("requer.config");
  return e;
}

/** Os plugins nossos da fonte e os de terceiros da lista permitida (os destes sem arquivos: só se buscam ao planejar). */
function catalogo(raiz: string, lista: readonly Terceiro[]): Map<string, Entrada> {
  const c = pluginsDaFonte(raiz);
  const base = layoutBase(raiz)?.objeto ?? null;
  for (const t of lista) {
    if (!ehObjeto(t) || typeof t.id !== "string" || c.has(t.id)) continue;
    const torto = tortoDoTerceiro(t);
    const m = manifestoDe({ ...t, provedores: [], programas: [] }, t.id, "terceiro", base);
    if (torto.length) m.recusas = [...(m.recusas ?? []), `entrada da lista permitida malformada: ${torto.join(", ")}`];
    c.set(t.id, { manifesto: m, arquivos: null, terceiro: t });
  }
  return c;
}

/** O hash de uma árvore de arquivos (caminho relativo → conteúdo): sha256 das linhas `caminho\0sha256\n`, em ordem. */
export function hashDaArvore(arquivos: Map<string, Buffer>): string {
  return hashDosArquivos(Object.fromEntries([...arquivos].map(([rel, c]) => [rel, sha(c)])));
}

/**
 * Busca um plugin de terceiros no commit fixado, numa pasta descartável, e confere o hash da subpasta. Recusa (sem
 * gravar nada na casa) se falta o `git`, se o commit não existe no repositório, se há link simbólico ou se o hash
 * difere do fixado.
 */
function buscarTerceiro(t: Terceiro, git = "git"): Map<string, Buffer> {
  const tmp = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-terc-"));
  const rodar = (args: string[], opcoes: { buffer?: boolean } = {}) => {
    const r = spawnSync(git, ["-C", tmp, ...args], { stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, maxBuffer: 64 * 1024 * 1024, env: ambienteDoGit(), ...(opcoes.buffer ? {} : { encoding: "utf8" }) });
    if ((r.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") throw new ErroDeInstalacao(`sem git: instale o git para buscar plugins de terceiros (${t.id}); nada foi gravado`);
    return r;
  };
  try {
    if (rodar(["init", "-q"]).status !== 0) throw new ErroDeInstalacao(`não consegui preparar a busca de ${t.id} com o git; nada foi gravado`);
    if (rodar(["fetch", "-q", "--depth", "1", t.repositorio, t.commit]).status !== 0 && rodar(["fetch", "-q", t.repositorio]).status !== 0)
      throw new ErroDeInstalacao(`não consegui buscar ${t.repositorio} (rede ou repositório fora do ar?); nada foi gravado`);
    if (rodar(["cat-file", "-e", `${t.commit}^{commit}`]).status !== 0)
      throw new ErroDeInstalacao(`o commit fixado ${t.commit} não existe em ${t.repositorio}; nada foi gravado`);
    const ls = rodar(["ls-tree", "-r", "-z", t.commit, "--", t.subpasta]);
    const arquivos = new Map<string, Buffer>();
    for (const linha of String(ls.stdout).split("\0").filter(Boolean)) {
      const [meta, caminho] = linha.split("\t");
      const [modo, tipo, objeto] = meta.split(" ");
      if (tipo !== "blob") continue;
      if (modo === "120000") throw new ErroDeInstalacao(`${t.id}: link simbólico no pacote (${caminho}); nada foi gravado`);
      const rel = caminho.slice(t.subpasta.length + 1);
      if (!semSaltos(rel)) throw new ErroDeInstalacao(`${t.id}: caminho estranho no pacote (${caminho}); nada foi gravado`);
      arquivos.set(rel, rodar(["cat-file", "blob", objeto], { buffer: true }).stdout as unknown as Buffer);
    }
    if (!arquivos.size) throw new ErroDeInstalacao(`${t.id}: a subpasta ${t.subpasta} está vazia no commit fixado; nada foi gravado`);
    if (t.arquivos) {
      const esperados = t.arquivos;
      const diferentes = [...arquivos].filter(([rel, c]) => esperados[rel] !== undefined && esperados[rel] !== sha(c)).map(([rel]) => rel);
      const aMais = [...arquivos.keys()].filter((rel) => esperados[rel] === undefined);
      const faltam = Object.keys(esperados).filter((rel) => !arquivos.has(rel));
      const partes = [diferentes.length && `diferente do fixado: ${diferentes.join(", ")}`, aMais.length && `a mais: ${aMais.join(", ")}`, faltam.length && `faltando: ${faltam.join(", ")}`].filter(Boolean);
      if (partes.length) throw new ErroDeInstalacao(`${t.id}: o commit não tem os arquivos fixados (${partes.join("; ")}); nada foi gravado`);
    }
    const hash = hashDaArvore(arquivos);
    if (hash !== t.hash) throw new ErroDeInstalacao(`${t.id}: hash diferente do fixado (esperado ${t.hash.slice(0, 12)}, veio ${hash.slice(0, 12)}); nada foi gravado`);
    return new Map([...arquivos].map(([rel, c]) => [`mods/${t.mod}/${rel}`, c]));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const REGISTRO_VAZIO = (): RegistroDosPlugins => ({ versao: 1, origem: null, plugins: {}, arquivos: {} });

/**
 * A forma gravada no registro. `"mod"` é o nome antigo de `"plugin"` (até 2026-12-06, quando "mod à parte" virou plugin
 * de pasta própria): a casa instalada antes passa ao nome novo na próxima gravação do registro.
 */
export function formaDoRegistro(forma: unknown): Forma {
  if (forma === "plugin" || forma === "mod") return "plugin";
  return forma === "terceiro" ? "terceiro" : "embutido";
}

/** Os plugins de pasta própria do registro (o editor, os de terceiros). */
const modsDoRegistro = (reg: { plugins: Record<string, ItemDoPlugin> }) =>
  [...new Set(Object.values(reg.plugins).filter((p) => p.forma !== "embutido" && typeof p.mod === "string" && RE_ID.test(p.mod) && p.mod !== MODS[0]).map((p) => p.mod!))].sort();
const ehDosPlugins = (rel: string, mods: string[]) => rel.startsWith(PREFIXO_DOS_PLUGINS) || mods.some((m) => rel.startsWith(`mods/${m}/`));

/** O registro dos plugins, tolerante (o que não reconhece, ignora); `existe: false` se nunca foi gravado. */
export function lerRegistroDosPlugins(casa: string): { registro: RegistroDosPlugins; existe: boolean; ilegivel: boolean } {
  let bruto: string;
  try {
    bruto = readFileSync(join(casa, REGISTRO_DOS_PLUGINS), "utf8");
  } catch {
    return { registro: REGISTRO_VAZIO(), existe: false, ilegivel: false };
  }
  try {
    const r = JSON.parse(bruto);
    if (r?.versao !== 1) throw new Error("versão");
    const reg = REGISTRO_VAZIO();
    if (r.origem && (typeof r.origem.caminho === "string" || typeof r.origem.repositorio === "string")) reg.origem = r.origem;
    for (const [id, v] of Object.entries(r.plugins ?? {})) {
      if (!RE_ID.test(id) || !ehObjeto(v)) continue;
      const item = { ...(v as ItemDoPlugin), forma: formaDoRegistro((v as any).forma) };
      if (item.forma !== "embutido" && (typeof item.mod !== "string" || !RE_ID.test(item.mod) || item.mod === MODS[0])) continue;
      reg.plugins[id] = item;
    }
    const mods = modsDoRegistro(reg);
    for (const [k, v] of Object.entries(r.arquivos ?? {})) {
      const x = v as any;
      if (ehDosPlugins(k, mods) && semSaltos(k) && typeof x?.dono === "string" && /^[0-9a-f]{64}$/.test(x?.hash ?? ""))
        // O índice é sempre do índice (o registro antigo o dava ao dono "indice", que um plugin poderia ter).
        reg.arquivos[k] = { dono: k === CAMINHO_DO_INDICE ? DONO_DO_INDICE : x.dono, hash: x.hash };
    }
    if (typeof r.layout?.canonico === "string") reg.layout = { canonico: r.layout.canonico };
    return { registro: reg, existe: true, ilegivel: false };
  } catch {
    return { registro: REGISTRO_VAZIO(), existe: true, ilegivel: true };
  }
}

function gravarRegistroDosPlugins(casa: string, r: RegistroDosPlugins): void {
  const ordenar = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  const texto = JSON.stringify({ versao: 1, origem: r.origem, plugins: ordenar(r.plugins), arquivos: ordenar(r.arquivos), ...(r.layout ? { layout: r.layout } : {}) }, null, 2) + "\n";
  const atual = join(casa, REGISTRO_DOS_PLUGINS);
  if (existsSync(atual) && readFileSync(atual, "utf8") === texto) return;
  escreverAtomico(atual, texto);
}

/** O que acontece com um arquivo de plugin se for gravado: novo, igual, nosso e intacto (substitui), ou editado/alheio. */
function marcaDaGravacao(casa: string, reg: RegistroDosPlugins, rel: string, hash: string, forcar?: boolean): "+" | "=" | "~" | "⚠" {
  const achado = olhar(join(casa, rel));
  if (achado.tipo === "nada") return "+";
  if (achado.tipo === "arquivo" && achado.hash === hash) return "=";
  if (achado.tipo === "arquivo" && (reg.arquivos[rel]?.hash === achado.hash || forcar)) return "~";
  return "⚠";
}

/** Grava um arquivo do registro dos plugins com as regras do núcleo (nosso e intacto, editado, alheio). */
function gravarDoPlugin(casa: string, reg: RegistroDosPlugins, rel: string, conteudo: Buffer | string, dono: string, forcar: boolean | undefined): "instalado" | "atualizado" | "igual" | "preservado" {
  const hash = sha(conteudo);
  const caminho = join(casa, rel);
  const achado = olhar(caminho);
  const antes = reg.arquivos[rel];
  if (achado.tipo === "nada") {
    escreverAtomico(caminho, conteudo);
    reg.arquivos[rel] = { dono, hash };
    return "instalado";
  }
  if (achado.tipo === "arquivo" && achado.hash === hash) {
    reg.arquivos[rel] = { dono, hash };
    return "igual";
  }
  if ((achado.tipo === "arquivo" && antes?.hash === achado.hash) || (forcar && achado.tipo === "arquivo")) {
    if (antes?.hash !== achado.hash) guardarAntiga(caminho);
    escreverAtomico(caminho, conteudo);
    reg.arquivos[rel] = { dono, hash };
    return "atualizado";
  }
  return "preservado"; // editado ou alheio: fica, e o registro guarda o hash antigo (se havia)
}

/** O `plugin.js` do plugin embutido está na casa, como arquivo comum. */
const temPluginJs = (casa: string, id: string) => olhar(join(casa, `${PREFIXO_DOS_PLUGINS}${id}/plugin.js`)).tipo === "arquivo";

/** O texto do índice para o registro: os embutidos cujo `plugin.js` está na casa, e os plugins de pasta própria. */
function indiceDo(casa: string, reg: RegistroDosPlugins): { texto: string; fora: string[] } {
  const embutidos = Object.keys(reg.plugins).filter((id) => reg.plugins[id].forma === "embutido").sort();
  const fora = embutidos.filter((id) => !temPluginJs(casa, id));
  return { texto: gerarIndice(embutidos.filter((id) => !fora.includes(id)), modsDoRegistro(reg), botoesDoRegistro(reg)), fora };
}

/**
 * Regrava o índice com os plugins do registro cujo `plugin.js` está na casa: um import de arquivo que falta derruba a
 * recarga do mod (pesquisa 6.13.2). Os que ficaram fora vão em `resumo.foraDoIndice`.
 */
function regravarIndice(casa: string, reg: RegistroDosPlugins, forcar: boolean | undefined, resumo: ResumoDosPlugins): void {
  const { texto, fora } = indiceDo(casa, reg);
  const r = gravarDoPlugin(casa, reg, CAMINHO_DO_INDICE, texto, DONO_DO_INDICE, forcar);
  resumo.indice = r === "igual" ? "igual" : r === "preservado" ? "preservado" : "gravado";
  if (fora.length) resumo.foraDoIndice = fora;
}

/** Os donos de arquivo que não são plugin do registro nem o índice: sobras de uma remoção que caiu no meio. */
const orfaos = (reg: RegistroDosPlugins) => [...new Set(Object.values(reg.arquivos).map((a) => a.dono))].filter((d) => d !== DONO_DO_INDICE && !reg.plugins[d]);

/**
 * Antes do núcleo: numa casa sem o índice (a de antes dos plugins), grava o índice com o que o registro já tem, para o
 * `lib/registro.js` novo nunca chegar antes do arquivo que ele importa. Devolve a entrada dele para o registro.
 */
function garantirIndice(casa: string): { dono: string; hash: string } | null {
  if (olhar(join(casa, CAMINHO_DO_INDICE)).tipo !== "nada") return null;
  const { registro: reg } = lerRegistroDosPlugins(casa);
  const { texto } = indiceDo(casa, reg);
  escreverAtomico(join(casa, CAMINHO_DO_INDICE), texto);
  return { dono: DONO_DO_INDICE, hash: sha(texto) };
}

/** O que o herdr-app grava sozinho na pasta de um mod com vista (os tipos para o editor): não é da pessoa. */
const GERADOS_PELO_HERDR = new Set(["gpui-kit.d.ts", "herdr.d.ts", "jsconfig.json"]);

/**
 * Depois de tirar os arquivos de um plugin: a pasta dele que só tem o que o herdr-app gerou (pesquisa 6.15) sai
 * inteira; com qualquer outro arquivo, fica como está.
 */
function limparPastaDoPlugin(casa: string, pasta: string): void {
  const dir = join(casa, pasta);
  if (!existsSync(dir)) return;
  const resto = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory());
  if (resto.some((d) => !d.isFile() || !GERADOS_PELO_HERDR.has(d.name))) return;
  rmSync(dir, { recursive: true, force: true });
  podarVazias(casa, `${pasta}/.`);
}

/** Tira do registro e da casa os arquivos do `dono` que não estão em `ficam` (só os intactos saem). */
function soltarArquivos(casa: string, reg: RegistroDosPlugins, dono: string, ficam: Set<string>, resumo: { removidos: string[]; preservados: string[] }): void {
  const pastas = new Set<string>();
  for (const [rel, a] of Object.entries(reg.arquivos)) {
    if (a.dono !== dono || ficam.has(rel)) continue;
    const fim = removerSeIntacto(casa, rel, a.hash);
    if (fim === "removido") resumo.removidos.push(rel);
    else if (fim === "ficou") resumo.preservados.push(rel);
    delete reg.arquivos[rel];
    if (!ficam.size) pastas.add(rel.startsWith(PREFIXO_DOS_PLUGINS) ? rel.split("/").slice(0, 4).join("/") : rel.split("/").slice(0, 2).join("/"));
  }
  for (const p of pastas) limparPastaDoPlugin(casa, p);
}

/** O item do registro de um plugin do catálogo, com a origem dele. */
function itemDe(e: Entrada, origemLocal: Origem, antes: ItemDoPlugin | undefined): ItemDoPlugin {
  const m = e.manifesto;
  const origem: Origem = e.terceiro ? { tipo: "terceiro", repositorio: e.terceiro.repositorio, commit: e.terceiro.commit, hash: e.terceiro.hash } : origemLocal;
  return {
    nome: m.nome, forma: m.forma, origem, instaladoEm: antes?.instaladoEm ?? new Date().toISOString(),
    ...(m.mod ? { mod: m.mod } : {}), ...(m.layout !== undefined ? { layout: m.layout } : {}), ...(m.teclas ? { teclas: m.teclas } : {}),
    ...(m.botoes ? { botoes: m.botoes } : {}),
  };
}

/** Os ids das colunas do `lado` de um layout de plugin, em ordem. */
const colunasDoLadoDe = (layout: any) => [].concat(layout?.lado ?? []).map((c: any) => c?.id).filter((x: unknown) => typeof x === "string").sort();

/**
 * O encaixe dos de terceiros instalados segue a entrada da lista permitida quando o id e as colunas do `lado` batem,
 * seja qual for o commit: os arquivos não mudam (seguem o commit instalado até o Atualizar…), só o que o instalador
 * escreve por eles (o `layout` e os `botoes`). Assim a casa da M5 (o botão deles no `topo-linha`, que o `montarLayout`
 * já não desenha) passa ao botão nosso nas ferramentas na próxima reinstalação do núcleo ou operação de plugin, mesmo
 * com a lista já num commit mais novo.
 */
function alinharTerceiros(reg: RegistroDosPlugins, cat: Map<string, Entrada>): void {
  for (const [id, p] of Object.entries(reg.plugins)) {
    const e = cat.get(id);
    if (p.forma !== "terceiro" || !e?.terceiro || e.manifesto.recusas?.length || e.terceiro.mod !== p.mod) continue;
    const lado = colunasDoLadoDe(e.manifesto.layout);
    if (!lado.length || lado.join("\0") !== colunasDoLadoDe(p.layout).join("\0")) continue;
    const m = e.manifesto;
    const novo: ItemDoPlugin = { ...p };
    delete novo.layout;
    delete novo.botoes;
    if (m.layout !== undefined) novo.layout = m.layout;
    if (m.botoes) novo.botoes = m.botoes;
    reg.plugins[id] = novo;
  }
}

/**
 * Com o layout editado à mão (preservado), o que ele ainda tem de um plugin de pasta própria com botão nosso fora da área de
 * trabalho: o encaixe antigo (o `skillshare-toggle` da M5). Um aviso por bloco; o topo, enquanto isso, não desenha o
 * nosso botão para a mesma coluna (seriam dois).
 */
function avisosDoEncaixeAntigo(casa: string, reg: RegistroDosPlugins): string[] {
  let l: any;
  try {
    l = JSON.parse(readFileSync(join(casa, LAYOUT_DO_MOD), "utf8"));
  } catch {
    return [];
  }
  const mods = new Set(Object.values(reg.plugins).filter((p) => p.forma !== "embutido" && p.botoes?.length && p.mod).map((p) => p.mod!));
  const achados: string[] = [];
  const andar = (n: any, naArea: boolean) => {
    if (!ehObjeto(n)) return;
    const dentro = naArea || n.id === "work-body";
    if (!dentro && mods.has(n.content?.mod) && typeof n.id === "string") achados.push(`o layout ${LAYOUT_DO_MOD} foi editado à mão e ainda tem o bloco ${n.id} (o botão antigo do mod ${n.content.mod}): o nosso botão nas ferramentas fica escondido enquanto ele estiver lá; tire-o à mão ou reinstale com --forcar`);
    for (const f of Array.isArray(n.children) ? n.children : []) andar(f, dentro);
  };
  andar(l, false);
  return achados;
}

/** Os botões dos plugins de pasta própria do registro, com o ícone já no caminho da casa (para o índice). */
const botoesDoRegistro = (reg: { plugins: Record<string, ItemDoPlugin> }) =>
  Object.keys(reg.plugins).sort().flatMap((id) => {
    const p = reg.plugins[id];
    if (p.forma === "embutido" || typeof p.mod !== "string" || !Array.isArray(p.botoes)) return [];
    return p.botoes.map((b) => ({ mod: p.mod!, coluna: b.coluna, icone: `mods/${p.mod}/${b.icone}`, dica: b.dica }));
  });

/**
 * A ordem em que os arquivos de um plugin são gravados: cada arquivo salvo recarrega o mod, então o que importa os
 * outros vai por último. No embutido, o `plugin.js` (o índice pode já importá-lo); no plugin de pasta própria, o `main.js` e, por
 * fim, o `version.js` (a receita do skillshare: a cópia que lê a versão nova já tem todos os arquivos novos).
 */
export function ordemDeGravacao(rels: string[], id: string, mod?: string): string[] {
  const peso = (rel: string) =>
    rel.endsWith(`/${id}/plugin.js`) && rel.startsWith(PREFIXO_DOS_PLUGINS) ? 1
      : mod && rel === `mods/${mod}/version.js` ? 2
        : mod && rel === `mods/${mod}/main.js` ? 1
          : 0;
  return [...rels].sort((a, b) => peso(a) - peso(b) || (a < b ? -1 : 1));
}

/** Copia os plugins `ids` (arquivos primeiro; o índice fica para quem chama, por último). */
function copiarPlugins(casa: string, reg: RegistroDosPlugins, ids: string[], arquivosDe: (id: string) => Map<string, Buffer>, cat: Map<string, Entrada>, origem: Origem, forcar: boolean | undefined, resumo: ResumoDosPlugins): void {
  for (const id of ids) {
    const arquivos = arquivosDe(id);
    const mod = cat.get(id)?.manifesto.forma !== "embutido" ? cat.get(id)?.manifesto.mod : undefined;
    for (const rel of ordemDeGravacao([...arquivos.keys()], id, mod)) {
      const fim = gravarDoPlugin(casa, reg, rel, arquivos.get(rel)!, id, forcar);
      if (fim === "instalado") resumo.instalados.push(rel);
      else if (fim === "atualizado") resumo.atualizados.push(rel);
      else if (fim === "preservado") resumo.preservados.push(rel);
    }
    // O que saiu da fonte do plugin sai da casa (se intacto).
    soltarArquivos(casa, reg, id, new Set(arquivos.keys()), resumo);
    reg.plugins[id] = itemDe(cat.get(id)!, origem, reg.plugins[id]);
  }
}

// --- layout e teclas ----------------------------------------------------------------------------------------------

/** O layout que os plugins do registro pedem: o texto e quem o diz. Sem base na fonte, null. */
function layoutPara(casa: string, raiz: string, reg: RegistroDosPlugins, cat: Map<string, Entrada>): string | null {
  const base = layoutBase(raiz);
  if (!base) return null;
  const plugins = Object.keys(reg.plugins).sort().map((id) => ({ id, layout: reg.plugins[id].layout }));
  const linksDosPlugins = [...new Set([
    ...[...cat.values()].flatMap((e) => (Array.isArray(e.manifesto.layout?.link_handlers) ? e.manifesto.layout.link_handlers : [])),
    ...Object.values(reg.plugins).flatMap((p) => (Array.isArray(p.layout?.link_handlers) ? p.layout.link_handlers : [])),
  ])];
  let linksAtuais: string[] = [];
  try {
    const atual = JSON.parse(readFileSync(join(casa, LAYOUT_DO_MOD), "utf8"));
    // O que o herdr-app pôs com o nome antigo do editor vira o nome novo (sem repetir).
    if (Array.isArray(atual?.link_handlers)) linksAtuais = [...new Set(atual.link_handlers.map((l: unknown) => (typeof l === "string" ? nomeNovo(l) : l)))] as string[];
  } catch {
    linksAtuais = [];
  }
  const novo = montarLayout(base.objeto, plugins, { linksAtuais, linksDosPlugins });
  // Igual ao base (sem plugin com tela): os bytes da fonte, como antes da MP-b.
  return igual(novo, base.objeto) ? base.texto.toString("utf8") : JSON.stringify(novo, null, 2) + "\n";
}

/**
 * O layout na casa ainda é nosso? O mesmo hash que gravamos (no registro do núcleo) ou a mesma forma canônica (o herdr
 * regrava o arquivo e acrescenta `link_handlers` sozinho, pesquisa 6.15).
 */
function layoutEhNosso(casa: string, hashDoNucleo: string | undefined, reg: RegistroDosPlugins): "nada" | "nosso" | "outro" {
  const achado = olhar(join(casa, LAYOUT_DO_MOD));
  if (achado.tipo === "nada") return "nada";
  if (achado.tipo !== "arquivo") return "outro";
  if (achado.hash === hashDoNucleo) return "nosso";
  const canonico = canonicoDoLayout(readFileSync(join(casa, LAYOUT_DO_MOD), "utf8"));
  return canonico !== null && canonico === reg.layout?.canonico ? "nosso" : "outro";
}

function marcaDoLayout(casa: string, texto: string | null, hashDoNucleo: string | undefined, reg: RegistroDosPlugins, forcar?: boolean): "=" | "~" | "+" | "⚠" {
  if (texto === null) return "=";
  const achado = olhar(join(casa, LAYOUT_DO_MOD));
  if (achado.tipo === "arquivo" && achado.hash === sha(texto)) return "=";
  const dono = layoutEhNosso(casa, hashDoNucleo, reg);
  return dono === "nada" ? "+" : dono === "nosso" || (forcar && achado.tipo === "arquivo") ? "~" : "⚠";
}

/**
 * Grava o layout gerado, com as regras do núcleo: nosso (hash ou forma canônica) é regravado; editado fica (com
 * `forcar`, a cópia vai para `.antes-<data>`). Atualiza o hash no registro do núcleo (`nucleo`) e a forma canônica no
 * dos plugins.
 */
function gravarLayout(casa: string, raiz: string, reg: RegistroDosPlugins, cat: Map<string, Entrada>, nucleo: Record<string, string>, forcar?: boolean): "gravado" | "igual" | "preservado" | "sem-base" {
  const texto = layoutPara(casa, raiz, reg, cat);
  if (texto === null) return "sem-base";
  const marca = marcaDoLayout(casa, texto, nucleo[LAYOUT_DO_MOD], reg, forcar);
  if (marca === "⚠") return "preservado";
  if (marca !== "=") {
    if (forcar && layoutEhNosso(casa, nucleo[LAYOUT_DO_MOD], reg) === "outro") guardarAntiga(join(casa, LAYOUT_DO_MOD));
    escreverAtomico(join(casa, LAYOUT_DO_MOD), texto);
  }
  nucleo[LAYOUT_DO_MOD] = sha(texto);
  reg.layout = { canonico: canonicoDoLayout(texto)! };
  return marca === "=" ? "igual" : "gravado";
}

/** Grava só o layout numa operação de plugin: o hash dele mora no registro do núcleo (`instalado.json`). */
function gravarLayoutDaCasa(casa: string, raiz: string, reg: RegistroDosPlugins, cat: Map<string, Entrada>, forcar?: boolean) {
  const nucleo = lerRegistro(casa).registro;
  if (!nucleo) return "sem-base" as const;
  const r = gravarLayout(casa, raiz, reg, cat, nucleo.arquivos, forcar);
  gravarRegistro(casa, nucleo);
  return r;
}

/** A seção das teclas do mod no keys.json da casa, se a pessoa a tem (só então os plugins mexem nela), e o texto lido. */
function lerTeclasDaCasa(casa: string): { raiz: any; secao: Record<string, unknown>; texto: string } | null {
  try {
    const texto = readFileSync(join(casa, TECLAS_ARQUIVO), "utf8");
    const raiz = JSON.parse(texto);
    return ehObjeto(raiz) && ehObjeto(raiz[SECAO_DAS_TECLAS]) ? { raiz, secao: raiz[SECAO_DAS_TECLAS], texto } : null;
  } catch {
    return null;
  }
}

/**
 * Regrava um JSON no jeito do texto de onde veio: a mesma indentação (numa linha só, se era) e o mesmo fim de linha;
 * assim instalar e remover a tecla de um plugin devolve o keys.json byte a byte (critério 4 do B5).
 */
export function noMesmoFormato(original: string, objeto: unknown): string {
  const corpo = original.replace(/\s+$/, "");
  const recuo = corpo.includes("\n") ? (corpo.match(/\n([ \t]+)\S/)?.[1] ?? "  ") : "";
  const fim = original.slice(corpo.length);
  return (recuo ? JSON.stringify(objeto, null, recuo) : JSON.stringify(objeto)) + fim;
}

type MarcaDeTecla = { tecla: string; comando: string; marca: "+" | "−" | "=" | "⚠" };

/** O que acontece com as teclas dos plugins `ids` (instalar: acrescenta o que falta; remover: tira o que ainda é deles). */
function planoDasTeclas(casa: string, acao: "instalar" | "remover", teclasDe: (id: string) => Record<string, string> | undefined, ids: string[]): MarcaDeTecla[] {
  const k = lerTeclasDaCasa(casa);
  if (!k) return [];
  const marcas: MarcaDeTecla[] = [];
  for (const id of ids)
    for (const [tecla, comando] of Object.entries(teclasDe(id) ?? {})) {
      const atual = k.secao[tecla];
      if (acao === "instalar") marcas.push({ tecla, comando, marca: atual === undefined ? "+" : atual === comando ? "=" : "⚠" });
      else if (atual === comando) marcas.push({ tecla, comando, marca: "−" });
    }
  return marcas;
}

function aplicarTeclas(casa: string, marcas: MarcaDeTecla[]): { adicionadas: string[]; removidas: string[] } {
  const k = lerTeclasDaCasa(casa);
  const r = { adicionadas: [] as string[], removidas: [] as string[] };
  if (!k) return r;
  for (const m of marcas) {
    if (m.marca === "+" && k.secao[m.tecla] === undefined) (k.secao[m.tecla] = m.comando, r.adicionadas.push(m.tecla));
    if (m.marca === "−" && k.secao[m.tecla] === m.comando) (delete k.secao[m.tecla], r.removidas.push(m.tecla));
  }
  if (r.adicionadas.length || r.removidas.length) escreverAtomico(join(casa, TECLAS_ARQUIVO), noMesmoFormato(k.texto, k.raiz));
  return r;
}

// --- conferência no herdr-app ---------------------------------------------------------------------------------------

/**
 * O herdr-app que confere o plugin: o dado (`--herdr-app`), o de `JSMD_HERDR_HERDR_APP` (os testes), o processo pai (o
 * mod roda o instalador por `exec`, e o pai é o próprio herdr-app: pesquisa 6.15), o do PATH ou o de `~/.local/bin`.
 */
function acharHerdrApp(dado?: string): string | null {
  const existe = (c: string) => {
    try {
      return statSync(c).isFile();
    } catch {
      return false;
    }
  };
  if (dado) return existe(dado) ? dado : null;
  if (process.env.JSMD_HERDR_HERDR_APP) return existe(process.env.JSMD_HERDR_HERDR_APP) ? process.env.JSMD_HERDR_HERDR_APP : null;
  try {
    const pai = readlinkSync(`/proc/${process.ppid}/exe`).replace(/ \(deleted\)$/, "");
    if (/^herdr-app/.test(pai.split("/").pop() ?? "") && existe(pai)) return pai;
  } catch {
    // sem /proc (macOS) ou outro pai: segue
  }
  for (const d of (process.env.PATH ?? "").split(":").filter(Boolean)) if (existe(join(d, "herdr-app"))) return join(d, "herdr-app");
  const local = join(homedir(), ".local", "bin", "herdr-app");
  return existe(local) ? local : null;
}

/**
 * Antes de gravar o índice com um plugin embutido novo (E1 seção 8): uma casa descartável com o mod da casa, os
 * arquivos novos e o índice que vai ser gravado, e o `herdr-app check` dela. Falhou: nada é instalado.
 */
function conferirNoHerdr(casa: string, novos: Map<string, Buffer>, indice: string, herdrApp?: string): void {
  const bin = acharHerdrApp(herdrApp);
  if (!bin) throw new ErroDeInstalacao("não achei o herdr-app para conferir o plugin antes de instalar (use --herdr-app <caminho>); nada foi gravado");
  const tmp = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-conf-"));
  try {
    const mod = join(tmp, "mods", MODS[0]);
    cpSync(join(casa, "mods", MODS[0]), mod, { recursive: true });
    for (const [rel, c] of novos) if (rel.startsWith(`mods/${MODS[0]}/`)) {
      mkdirSync(dirname(join(tmp, rel)), { recursive: true });
      writeFileSync(join(tmp, rel), c);
    }
    writeFileSync(join(tmp, CAMINHO_DO_INDICE), indice);
    rodarCheck(bin, tmp, mod, "o herdr-app check do mod com o plugin falhou");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function rodarCheck(bin: string, casa: string, pasta: string, falhou: string): void {
  const r = spawnSync(bin, ["check", pasta], { encoding: "utf8", env: { ...process.env, HERDR_APP_HOME: casa }, timeout: 60_000 });
  const saida = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  if (r.status !== 0 || !/check passed/.test(saida))
    throw new ErroDeInstalacao(`${falhou}; nada foi gravado:\n${saida.split("\n").slice(0, 12).join("\n") || r.error?.message || `saiu com ${r.status}`}`);
}

/**
 * O mod de terceiros, antes de gravar (M5): numa casa descartável só com ele, o `herdr-app check` da pasta dele. Pega o
 * mod que o herdr-app desta máquina não carrega (uma versão nova da plataforma, por exemplo) antes de ele entrar no layout.
 */
function conferirModDeFora(mod: string, arquivos: Map<string, Buffer>, herdrApp?: string): void {
  const bin = acharHerdrApp(herdrApp);
  if (!bin) throw new ErroDeInstalacao("não achei o herdr-app para conferir o mod antes de instalar (use --herdr-app <caminho>); nada foi gravado");
  const tmp = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-conf-"));
  try {
    for (const [rel, c] of arquivos) {
      mkdirSync(dirname(join(tmp, rel)), { recursive: true });
      writeFileSync(join(tmp, rel), c);
    }
    rodarCheck(bin, tmp, join(tmp, "mods", mod), `o herdr-app check do mod ${mod} falhou`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// --- plano, instalar e remover ------------------------------------------------------------------------------------

export type OpcoesDosPlugins = {
  casa: string; nomes: string[]; fonte?: string; forcar?: boolean;
  /** A lista permitida de terceiros (o padrão é a do instalador; os testes passam a deles). */
  listaPermitida?: readonly Terceiro[];
  /** O `git` (para os de terceiros). */
  git?: string;
  /** O herdr-app que confere o plugin embutido novo. */
  herdrApp?: string;
  /** A assinatura do plano mostrado: se o plano de agora não bate, recusa (`ErroDoPlano`). */
  plano?: string;
  /** Instalar sem regravar o layout e o índice (o mod grava o resultado no `shared` e depois chama `regravarPlugins`). */
  semIndice?: boolean;
};

type Marca = "+" | "~" | "=" | "⚠" | "−";
/** O plano que a vista mostra antes do clique que confirma (D82). */
export type Plano = {
  acao: "instalar" | "remover";
  ids: string[];
  plugins: { id: string; nome: string; forma: Forma; mod?: string; origem: Origem | null }[];
  arquivos: { caminho: string; marca: Marca; hash: string }[];
  layout: { caminho: string; marca: "=" | "~" | "+" | "⚠"; blocos: string[] };
  indice: { caminho: string; marca: "=" | "~" | "⚠" } | null;
  teclas: MarcaDeTecla[];
  avisos: string[];
  assinatura: string;
};

/** Os ids dos nós que o bloco de layout de um plugin põe (as colunas do `lado` e os blocos dentro delas também). */
function idsDosBlocos(layout: any): string[] {
  const ids: string[] = [];
  const andar = (n: any) => {
    if (!ehObjeto(n)) return;
    if (typeof n.id === "string") ids.push(n.id);
    for (const f of Array.isArray(n.children) ? n.children : []) andar(f);
  };
  for (const [k, v] of Object.entries(ehObjeto(layout) ? layout : {})) if (k !== "link_handlers" && Array.isArray(v)) v.forEach(andar);
  return ids;
}

/** O que o layout da casa ainda cita de cada plugin: um bloco do mod dele ou um id que ele pôs. */
function layoutCita(casa: string, plugins: { mod?: string; blocos: string[] }[]): string[] {
  let l: any;
  try {
    l = JSON.parse(readFileSync(join(casa, LAYOUT_DO_MOD), "utf8"));
  } catch {
    return [];
  }
  const achados = new Set<string>();
  const andar = (n: any) => {
    if (!ehObjeto(n)) return;
    for (const p of plugins) {
      if (p.mod && n.content?.mod === p.mod) achados.add(`o mod ${p.mod}`);
      if (typeof n.id === "string" && p.blocos.includes(n.id)) achados.add(n.id);
    }
    for (const f of Array.isArray(n.children) ? n.children : []) andar(f);
  };
  andar(l);
  return [...achados].sort();
}

/**
 * O plugin de terceiros já está na casa por outro meio (o gerenciador do próprio projeto, uma cópia à mão)? O marcador
 * da entrada (`marcador`), ou um arquivo na pasta do mod que o registro não diz ser deste plugin (os tipos
 * que o herdr grava sozinho não contam). Recusa: instalar por cima adotaria ou misturaria arquivos de outra origem.
 */
function recusarSeDeFora(casa: string, reg: RegistroDosPlugins, id: string, t: Terceiro): void {
  if (t.marcador && olhar(join(casa, t.marcador)).tipo !== "nada")
    throw new ErroDeInstalacao(`${id}: já instalado por outro meio (o marcador ${t.marcador}, do gerenciador do próprio projeto, está na casa); nada foi gravado. Remova-o por lá, ou use --forcar`);
  const pasta = join(casa, "mods", t.mod);
  if (!existsSync(pasta)) return;
  const alheios = readdirSync(pasta, { recursive: true, withFileTypes: true })
    .filter((d) => !d.isDirectory() && !GERADOS_PELO_HERDR.has(d.name))
    .map((d) => `mods/${t.mod}/${join(d.parentPath, d.name).slice(pasta.length + 1)}`)
    .filter((rel) => reg.arquivos[rel]?.dono !== id);
  if (alheios.length)
    throw new ErroDeInstalacao(`${id}: já instalado por outro meio (mods/${t.mod}/ tem arquivos que não são deste plugin: ${alheios.slice(0, 5).join(", ")}${alheios.length > 5 ? ", …" : ""}); nada foi gravado. Use --forcar para instalar por cima`);
}

const blocosDe = (layout: any): string[] =>
  ehObjeto(layout) ? Object.entries(layout).flatMap(([k, v]) => (Array.isArray(v) ? v.map((b: any) => `${k}: ${typeof b === "string" ? b : b?.id}`) : [])) : [];

/**
 * A fonte de uma operação de plugin: a dada; sem ela, a cópia local gravada no registro (D84), se ainda existe; senão,
 * esta cópia. Assim remover sem `--fonte` gera o layout a partir da mesma base que instalou.
 */
function fonteDaCasa(casa: string, fonte: string | undefined): string {
  if (fonte) return resolve(fonte);
  const o = lerRegistroDosPlugins(casa).registro.origem;
  return o?.tipo === "local" && existsSync(join(o.caminho, "mod", MODS[0])) ? resolve(o.caminho) : resolve(FONTE);
}

/** Calcula o plano (só leitura) e o que a aplicação precisa: os arquivos de cada plugin e o registro do jeito que fica. */
function calcular(o: OpcoesDosPlugins & { acao: "instalar" | "remover" }) {
  const casa = resolve(o.casa);
  const raiz = fonteDaCasa(casa, o.fonte);
  const cat = catalogo(raiz, o.listaPermitida ?? LISTA_PERMITIDA);
  const { registro: reg, existe, ilegivel } = lerRegistroDosPlugins(casa);
  const nucleo = lerRegistro(casa).registro;
  const ids = [...new Set(o.nomes)].sort();
  const origem = origemDe(raiz);
  const arquivosPorId = new Map<string, Map<string, Buffer>>();
  const arquivos: Plano["arquivos"] = [];
  const avisos: string[] = [];
  const depois: RegistroDosPlugins = JSON.parse(JSON.stringify(reg));
  if (o.acao === "instalar") {
    if (!nucleo?.arquivos[`mods/${MODS[0]}/lib/registro.js`]) {
      if (!existsSync(join(casa, REGISTRO))) throw new ErroDeInstalacao(`o jsmd-herdr não está instalado em ${casa}: instale o mod antes dos plugins`);
      // O núcleo de antes dos plugins não lê o índice, e gravar o registro aqui pularia a migração da reinstalação.
      throw new ErroDeInstalacao(`o jsmd-herdr em ${casa} é de antes dos plugins: reinstale o mod antes (node instalar.ts --casa ${casa}); nada foi gravado`);
    }
    const faltam = ids.filter((n) => !cat.has(n));
    if (faltam.length)
      throw new ErroDeInstalacao(`plugin que a fonte não tem nem está na lista permitida: ${faltam.join(", ")} (há: ${[...cat.keys()].join(", ") || "nenhum"}); nada foi gravado`);
    for (const id of ids) {
      const e = cat.get(id)!;
      if (e.manifesto.recusas?.length) throw new ErroDeInstalacao(`plugin ${id} recusado: ${e.manifesto.recusas.join("; ")}; nada foi gravado`);
      const doMod = e.manifesto.mod;
      const deOutro = doMod && Object.entries(reg.plugins).find(([pid, p]) => pid !== id && p.mod === doMod);
      if (deOutro) throw new ErroDeInstalacao(`o mod ${doMod} já é do plugin ${deOutro[0]}; nada foi gravado`);
      if (e.terceiro && !o.forcar) recusarSeDeFora(casa, reg, id, e.terceiro);
      const lista = e.terceiro ? buscarTerceiro(e.terceiro, o.git) : e.arquivos!;
      arquivosPorId.set(id, lista);
      for (const [rel, c] of lista) {
        let marca = marcaDaGravacao(casa, reg, rel, sha(c), o.forcar);
        // De terceiros, o fixo é a garantia (D82): nada de fora do registro é adotado como "=", e arquivo dele mudado na
        // casa não "fica": é recusa (com forcar, regrava).
        if (e.terceiro && marca === "=" && reg.arquivos[rel]?.dono !== id) marca = "~";
        if (e.terceiro && marca === "⚠")
          throw new ErroDeInstalacao(`${id}: ${rel} foi mudado na casa (o "Update panel" dele, ou à mão) e não é o fixado; nada foi gravado (use --forcar para regravá-lo do commit fixado)`);
        arquivos.push({ caminho: rel, marca, hash: sha(c) });
      }
      // o que o plugin tinha e saiu da fonte dele
      for (const [rel, a] of Object.entries(reg.arquivos)) {
        if (a.dono !== id || lista.has(rel)) continue;
        const x = olhar(join(casa, rel));
        if (x.tipo !== "nada") arquivos.push({ caminho: rel, marca: x.tipo === "arquivo" && x.hash === a.hash ? "−" : "⚠", hash: a.hash });
      }
      depois.plugins[id] = itemDe(e, origem, reg.plugins[id]);
    }
  } else {
    if (!existe || ilegivel) throw new ErroDeInstalacao(`sem registro de plugins legível em ${casa}: nada foi removido`);
    // Vale também o dono de arquivos que o registro já não lista como plugin (uma remoção que caiu no meio).
    const faltam = ids.filter((n) => !reg.plugins[n] && !orfaos(reg).includes(n));
    if (faltam.length) throw new ErroDeInstalacao(`plugin que não está instalado: ${faltam.join(", ")}; nada foi removido`);
    for (const [rel, a] of Object.entries(reg.arquivos).sort(([x], [y]) => (x < y ? -1 : 1))) {
      if (!ids.includes(a.dono)) continue;
      const achado = olhar(join(casa, rel));
      if (achado.tipo === "nada") continue;
      arquivos.push({ caminho: rel, marca: achado.tipo === "arquivo" && achado.hash === a.hash ? "−" : "⚠", hash: a.hash });
    }
    for (const id of ids) delete depois.plugins[id];
  }
  arquivos.sort((a, b) => (a.caminho < b.caminho ? -1 : 1));
  alinharTerceiros(depois, cat);
  // O layout e o índice do jeito que ficam (o índice só conta os embutidos que terão o `plugin.js` na casa).
  const textoDoLayout = layoutPara(casa, raiz, depois, cat);
  const layout = { caminho: LAYOUT_DO_MOD, marca: marcaDoLayout(casa, textoDoLayout, nucleo?.arquivos[LAYOUT_DO_MOD], reg, o.forcar), blocos: ids.flatMap((id) => blocosDe((o.acao === "instalar" ? depois : reg).plugins[id]?.layout)) };
  if (layout.marca === "⚠" && o.acao === "remover" && !o.forcar) {
    // Como a trava do índice: tirar os arquivos com o layout editado ainda citando o plugin deixa um bloco com o erro
    // vermelho do herdr (pesquisa 6.15.1).
    const citados = layoutCita(casa, ids.map((id) => ({ mod: reg.plugins[id]?.forma !== "embutido" ? reg.plugins[id]?.mod : undefined, blocos: idsDosBlocos(reg.plugins[id]?.layout) })));
    if (citados.length)
      throw new ErroDeInstalacao(`${LAYOUT_DO_MOD} foi editado à mão e ainda cita ${citados.join(", ")}: nada foi removido (tire o encaixe do layout, ou use --forcar para regravá-lo)`);
  }
  if (layout.marca === "⚠" && layout.blocos.length) avisos.push(`${LAYOUT_DO_MOD} foi editado à mão: o encaixe (${layout.blocos.join(", ")}) não muda sem --forcar`);
  const embutidos = Object.keys(depois.plugins).filter((id) => depois.plugins[id].forma === "embutido" && (temPluginJs(casa, id) || arquivosPorId.get(id)?.has(`${PREFIXO_DOS_PLUGINS}${id}/plugin.js`))).sort();
  const textoDoIndice = gerarIndice(embutidos, modsDoRegistro(depois), botoesDoRegistro(depois));
  const atualDoIndice = olhar(join(casa, CAMINHO_DO_INDICE));
  const indice = {
    caminho: CAMINHO_DO_INDICE,
    marca: (atualDoIndice.tipo === "arquivo" && atualDoIndice.hash === sha(textoDoIndice) ? "=" : atualDoIndice.tipo === "nada" || (atualDoIndice.tipo === "arquivo" && atualDoIndice.hash === reg.arquivos[CAMINHO_DO_INDICE]?.hash) || o.forcar ? "~" : "⚠") as "=" | "~" | "⚠",
  };
  if (indice.marca === "⚠") avisos.push(`${CAMINHO_DO_INDICE} foi editado à mão: fica como está (use --forcar)`);
  const teclasDe = (id: string) => (o.acao === "instalar" ? depois : reg).plugins[id]?.teclas;
  const teclas = planoDasTeclas(casa, o.acao, teclasDe, ids);
  for (const t of teclas) if (t.marca === "⚠") avisos.push(`a tecla ${t.tecla} já faz outra coisa no seu keys.json: fica a sua`);
  const plugins = ids.map((id) => {
    const item = (o.acao === "instalar" ? depois : reg).plugins[id];
    const e = cat.get(id);
    return { id, nome: item?.nome ?? e?.manifesto.nome ?? id, forma: (item?.forma ?? e?.manifesto.forma ?? "embutido") as Forma, ...(item?.mod ? { mod: item.mod } : {}), origem: item?.origem ?? null };
  });
  const assinatura = sha(JSON.stringify({
    acao: o.acao, ids, arquivos: arquivos.map((a) => [a.caminho, a.marca, a.hash]), layout: [layout.marca, textoDoLayout === null ? null : sha(textoDoLayout)],
    indice: [indice.marca, sha(textoDoIndice)], teclas, origem: plugins.map((p) => p.origem),
  }));
  const plano: Plano = { acao: o.acao, ids, plugins, arquivos: arquivos.map((a) => ({ ...a, hash: a.hash.slice(0, 8) })), layout, indice, teclas, avisos, assinatura };
  return { casa, raiz, cat, reg, origem, arquivosPorId, plano, textoDoIndice, ilegivel };
}

/** O plano (só leitura, D82): os arquivos de cada plugin com a marca do que muda, o layout, o índice, as teclas. */
export function planejarPlugins(o: OpcoesDosPlugins & { acao: "instalar" | "remover" }): Plano {
  return calcular(o).plano;
}

const conferirPlano = (plano: Plano, assinatura: string | undefined) => {
  if (assinatura !== undefined && plano.assinatura !== assinatura)
    throw new ErroDoPlano("a cópia local ou a casa mudou desde o plano mostrado: nada foi gravado; refaça o plano e confira de novo");
};

/**
 * Instala (ou atualiza) os plugins `nomes` numa casa que já tem o mod. Recusa o que o catálogo não tem antes de gravar
 * qualquer coisa; com `plano`, só aplica se o plano de agora é o mostrado. O embutido novo passa antes pelo
 * `herdr-app check` numa casa isolada. Arquivos, teclas, layout e o índice por último (`semIndice`: sem os dois últimos).
 */
export function instalarPlugins(o: OpcoesDosPlugins): ResumoDosPlugins {
  const c = calcular({ ...o, acao: "instalar" });
  conferirPlano(c.plano, o.plano);
  const { casa, raiz, cat, reg, origem } = c;
  const embutidosNovos = c.plano.ids.filter((id) => cat.get(id)!.manifesto.forma === "embutido");
  if (embutidosNovos.length) {
    const novos = new Map(embutidosNovos.flatMap((id) => [...c.arquivosPorId.get(id)!]));
    conferirNoHerdr(casa, novos, c.textoDoIndice, o.herdrApp);
  }
  for (const id of c.plano.ids) {
    const t = cat.get(id)!.terceiro;
    if (t) conferirModDeFora(t.mod, c.arquivosPorId.get(id)!, o.herdrApp);
  }
  if (c.ilegivel) renameSync(join(casa, REGISTRO_DOS_PLUGINS), `${join(casa, REGISTRO_DOS_PLUGINS)}.ilegivel-${dataParaBackup()}`);
  reg.origem ??= origem;
  const resumo: ResumoDosPlugins = { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "adiado" };
  copiarPlugins(casa, reg, c.plano.ids, (id) => c.arquivosPorId.get(id)!, cat, origem, o.forcar, resumo);
  gravarRegistroDosPlugins(casa, reg);
  const teclas = aplicarTeclas(casa, c.plano.teclas);
  if (teclas.adicionadas.length) resumo.teclas = teclas;
  if (o.semIndice) {
    resumo.layout = "adiado";
    return resumo;
  }
  const g = regravar(casa, raiz, reg, cat, o.forcar);
  return { ...resumo, ...g };
}

function regravar(casa: string, raiz: string, reg: RegistroDosPlugins, cat: Map<string, Entrada>, forcar?: boolean) {
  const resumo: ResumoDosPlugins = { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "igual" };
  alinharTerceiros(reg, cat);
  const layout = gravarLayoutDaCasa(casa, raiz, reg, cat, forcar);
  regravarIndice(casa, reg, forcar, resumo);
  gravarRegistroDosPlugins(casa, reg);
  // O layout só vai ao resumo quando mudou ou ficou (editado): "igual" e "sem base" não dizem nada a quem lê.
  const avisos = layout === "preservado" ? avisosDoEncaixeAntigo(casa, reg) : [];
  return {
    ...(layout === "gravado" || layout === "preservado" ? { layout } : {}), indice: resumo.indice, ...(resumo.foraDoIndice ? { foraDoIndice: resumo.foraDoIndice } : {}),
    ...(avisos.length ? { avisos } : {}),
  };
}

/** A segunda fase da instalação pela vista: o layout gerado e o índice, do que o registro diz que está instalado. */
export function regravarPlugins({ casa: casaDada, fonte, forcar, listaPermitida }: { casa: string; fonte?: string; forcar?: boolean; listaPermitida?: readonly Terceiro[] }): ResumoDosPlugins {
  const casa = resolve(casaDada);
  const raiz = fonteDaCasa(casa, fonte);
  const { registro: reg, existe, ilegivel } = lerRegistroDosPlugins(casa);
  if (!existe || ilegivel) throw new ErroDeInstalacao(`sem registro de plugins legível em ${casa}: nada foi gravado`);
  const g = regravar(casa, raiz, reg, catalogo(raiz, listaPermitida ?? LISTA_PERMITIDA), forcar);
  return { instalados: [], atualizados: [], preservados: [], removidos: [], ...g };
}

/** Remove os plugins `nomes`: layout, teclas e o índice primeiro (sem eles), depois os arquivos intactos de cada um. */
export function removerPlugins(o: Omit<OpcoesDosPlugins, "semIndice" | "herdrApp">): ResumoDosPlugins {
  const c = calcular({ ...o, acao: "remover" });
  conferirPlano(c.plano, o.plano);
  const { casa, raiz, cat, reg } = c;
  const nomes = c.plano.ids;
  // Índice editado à mão, ou que o registro não reconhece (registro refeito), e que ainda importa um dos que saem: tirar
  // os arquivos derrubaria a recarga do mod (pesquisa 6.13.2). Sem `forcar`, nada sai.
  const indice = olhar(join(casa, CAMINHO_DO_INDICE));
  if (!o.forcar && indice.tipo === "arquivo" && indice.hash !== reg.arquivos[CAMINHO_DO_INDICE]?.hash) {
    const texto = readFileSync(join(casa, CAMINHO_DO_INDICE), "utf8");
    const citados = nomes.filter((n) => texto.includes(`./${n}/plugin.js`));
    if (citados.length)
      throw new ErroDeInstalacao(`o índice dos plugins (${CAMINHO_DO_INDICE}) foi editado ou não é do registro e ainda importa ${citados.join(", ")}: nada foi removido (use --forcar para regravá-lo)`);
  }
  const resumo: ResumoDosPlugins = { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "igual" };
  for (const n of nomes) delete reg.plugins[n];
  alinharTerceiros(reg, cat);
  const layout = gravarLayoutDaCasa(casa, raiz, reg, cat, o.forcar);
  if (layout === "gravado" || layout === "preservado") resumo.layout = layout;
  const teclas = aplicarTeclas(casa, c.plano.teclas);
  if (teclas.removidas.length) resumo.teclas = teclas;
  regravarIndice(casa, reg, o.forcar, resumo);
  gravarRegistroDosPlugins(casa, reg); // o índice novo já está no registro antes de os arquivos saírem
  for (const n of nomes) soltarArquivos(casa, reg, n, new Set(), resumo);
  gravarRegistroDosPlugins(casa, reg);
  return resumo;
}

/** Instalado e a cópia de onde veio: igual, com atualização (a fonte mudou) ou alterado na casa (hash fora do registro). */
function estadoDe(casa: string, reg: RegistroDosPlugins, id: string, e: Entrada | undefined): "atualizado" | "atualizacao" | "alterado" | null {
  const item = reg.plugins[id];
  if (!item) return null;
  const meus = Object.entries(reg.arquivos).filter(([, a]) => a.dono === id);
  if (meus.some(([rel, a]) => { const x = olhar(join(casa, rel)); return x.tipo !== "arquivo" || x.hash !== a.hash; })) return "alterado";
  if (!e) return "atualizado";
  if (e.terceiro) return item.origem.tipo === "terceiro" && item.origem.commit === e.terceiro.commit ? "atualizado" : "atualizacao";
  const fonte = e.arquivos!;
  if (fonte.size !== meus.length || [...fonte].some(([rel, c]) => reg.arquivos[rel]?.hash !== sha(c))) return "atualizacao";
  return "atualizado";
}

/**
 * No registro, mas fora do que a casa usa: o embutido que o índice não importa, o plugin de pasta própria fora do `MODS` do índice,
 * ou um bloco do layout dele que o layout da casa não tem (uma instalação que caiu entre as fases).
 */
function pendenteDe(casa: string, reg: RegistroDosPlugins, id: string): boolean {
  const item = reg.plugins[id];
  if (!item) return false;
  let indice = "";
  try {
    indice = readFileSync(join(casa, CAMINHO_DO_INDICE), "utf8");
  } catch {
    indice = "";
  }
  if (item.forma === "embutido" && !indice.includes(`"./${id}/plugin.js"`)) return true;
  if (item.forma !== "embutido" && !new RegExp(`export const MODS = \\[[^\\]]*"${item.mod}"`).test(indice)) return true;
  const blocos = Object.entries(ehObjeto(item.layout) ? item.layout : {}).flatMap(([k, v]) => (k === "link_handlers" || !Array.isArray(v) ? [] : v.map((b: any) => b?.id)));
  if (!blocos.length) return false;
  let ids: string[] = [];
  try {
    ids = idsDoLayout(JSON.parse(readFileSync(join(casa, LAYOUT_DO_MOD), "utf8")));
  } catch {
    ids = [];
  }
  return blocos.some((b) => !ids.includes(b));
}

const temGit = () => {
  const r = spawnSync("git", ["--version"], { stdio: "ignore", timeout: 10_000, env: ambienteDoGit() });
  return !r.error && r.status === 0;
};

/** Um programa está no PATH ou numa das `pastas` (`~/` é o HOME)? */
function programaAchado(programa: string, pastas: string[], env: { PATH?: string; HOME?: string }): boolean {
  const casaDoUsuario = env.HOME ?? homedir();
  const dirs = [...(env.PATH ?? "").split(":").filter(Boolean), ...pastas.map((p) => (p.startsWith("~/") ? join(casaDoUsuario, p.slice(2)) : p))];
  return dirs.some((d) => {
    try {
      const st = statSync(join(d, programa));
      return st.isFile() && (st.mode & 0o111) !== 0;
    } catch {
      return false;
    }
  });
}

/** O arquivo de configuração do requisito existe (só `stat`)? Sem `config`, sim. */
function configAchada(c: Requisito["config"], env: Record<string, string | undefined>): boolean {
  if (!c) return true;
  const direto = c.variavel ? env[c.variavel] : undefined;
  const base = env.XDG_CONFIG_HOME || join(env.HOME ?? homedir(), ".config");
  try {
    return statSync(direto || join(base, c.arquivo)).isFile();
  } catch {
    return false;
  }
}

/** O que o catálogo oferece e o que a casa tem instalado, com o estado de cada um (para a vista do gerenciador). */
export function listarPlugins({ casa: casaDada, fonte: fonteDada, listaPermitida, env = process.env }: { casa: string; fonte?: string; listaPermitida?: readonly Terceiro[]; env?: Record<string, string | undefined> }) {
  const casa = resolve(casaDada);
  const raiz = resolve(fonteDada ?? FONTE);
  const { registro: reg } = lerRegistroDosPlugins(casa);
  const cat = catalogo(raiz, listaPermitida ?? LISTA_PERMITIDA);
  return {
    casa,
    origem: origemDe(raiz),
    instalada: reg.origem,
    ambiente: { git: temGit() },
    disponiveis: [...cat.values()].map(({ manifesto, arquivos, terceiro }) => ({
      ...manifesto,
      // os de terceiros: a lista fixada na entrada (sem rede); a busca de verdade só no plano
      arquivos: arquivos ? [...arquivos.keys()].sort() : terceiro?.arquivos ? Object.keys(terceiro.arquivos).sort().map((rel) => `mods/${terceiro.mod}/${rel}`) : [],
      nArquivos: arquivos ? arquivos.size : terceiro?.arquivos && !reg.plugins[manifesto.id] ? Object.keys(terceiro.arquivos).length : Object.values(reg.arquivos).filter((a) => a.dono === manifesto.id).length,
      ...(terceiro?.requer ? {
        faltam: terceiro.requer.filter((r) => !programaAchado(r.programa, r.pastas ?? [], env)).map((r) => r.programa),
        semConfig: terceiro.requer.filter((r) => r.config && programaAchado(r.programa, r.pastas ?? [], env) && !configAchada(r.config, env)).map((r) => r.programa),
        requer: terceiro.requer,
      } : {}),
      instalado: Boolean(reg.plugins[manifesto.id]),
      pendente: pendenteDe(casa, reg, manifesto.id),
      estado: estadoDe(casa, reg, manifesto.id, cat.get(manifesto.id)),
      ...(terceiro ? { terceiro: { repositorio: terceiro.repositorio, commit: terceiro.commit, hash: terceiro.hash } } : {}),
    })),
    instalados: Object.entries(reg.plugins).map(([id, p]) => ({ id, ...p, arquivos: Object.keys(reg.arquivos).filter((k) => reg.arquivos[k].dono === id).sort(), estado: estadoDe(casa, reg, id, cat.get(id)) })),
  };
}

/** Na reinstalação do núcleo: os plugins já instalados seguem a fonte, a migração traz os usados, e o índice se regrava. */
function sincronizarPlugins({ casa, raiz, forcar, migrar, adotar, indiceNovo, nucleo, listaPermitida }: {
  casa: string; raiz: string; forcar?: boolean; migrar: string[]; adotar: Record<string, Record<string, string>>;
  indiceNovo: { dono: string; hash: string } | null; nucleo: Record<string, string>; listaPermitida?: readonly Terceiro[];
}): ResumoDosPlugins {
  const { registro: reg, ilegivel } = lerRegistroDosPlugins(casa);
  if (indiceNovo && !ilegivel) reg.arquivos[CAMINHO_DO_INDICE] ??= indiceNovo;
  if (ilegivel) renameSync(join(casa, REGISTRO_DOS_PLUGINS), `${join(casa, REGISTRO_DOS_PLUGINS)}.ilegivel-${dataParaBackup()}`);
  // O catálogo inteiro: os de terceiros só alinham o encaixe (alinharTerceiros), os arquivos deles ficam no commit fixado.
  const cat = catalogo(raiz, listaPermitida ?? LISTA_PERMITIDA);
  const origem = origemDe(raiz);
  reg.origem = origem;
  const resumo: ResumoDosPlugins = { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "igual" };
  // O plugin de pasta própria que era do núcleo (o editor antes da MP-b): os arquivos passam ao plugin com o hash que tinham.
  for (const [id, arquivos] of Object.entries(adotar)) for (const [rel, hash] of Object.entries(arquivos)) reg.arquivos[rel] ??= { dono: id, hash };
  // Os instalados que a fonte ainda tem seguem a fonte (os de terceiros ficam no commit fixado); os que ela não tem
  // mais ficam como estão.
  const daFonte = (id: string) => Boolean(cat.get(id)?.arquivos) && !cat.get(id)?.terceiro;
  const seguir = [...new Set([...Object.keys(reg.plugins).filter((id) => daFonte(id) && reg.plugins[id].forma !== "terceiro"), ...migrar.filter(daFonte)])].sort();
  alinharTerceiros(reg, cat);
  copiarPlugins(casa, reg, seguir, (id) => cat.get(id)!.arquivos!, cat, origem, forcar, resumo);
  regravarIndice(casa, reg, forcar, resumo);
  if (indiceNovo && resumo.indice === "igual") resumo.indice = "gravado"; // gravado agora há pouco, antes do núcleo
  resumo.layout = gravarLayout(casa, raiz, reg, cat, nucleo, forcar);
  if (resumo.layout === "preservado") {
    const avisos = avisosDoEncaixeAntigo(casa, reg);
    if (avisos.length) resumo.avisos = avisos;
  }
  gravarRegistroDosPlugins(casa, reg);
  // Sobras de uma remoção que caiu no meio (o índice já não as importa): saem as intactas.
  for (const d of orfaos(reg)) soltarArquivos(casa, reg, d, new Set(), resumo);
  gravarRegistroDosPlugins(casa, reg);
  const migrados = migrar.filter(daFonte);
  if (migrados.length) resumo.migrados = migrados;
  return resumo;
}

/**
 * Os plugins que a casa usa hoje, pela configuração das contas e pela equipe (no `shared.json` dela). Na configuração
 * das contas, todo provedor aparecia por padrão: sem configuração, ou com o provedor sem `visivel: false`, ele é usado.
 * As esperas vêm quando algum dos escolhidos passa pelo `delegate.sh`.
 */
export function pluginsUsados(casa: string, disponiveis: Manifesto[]): string[] {
  let shared: any = null;
  try {
    shared = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
  } catch {
    shared = null; // sem `shared.json` legível: tudo aparecia por padrão
  }
  // A casa que ainda não subiu o mod com o nome novo tem as chaves com o antigo (o mod as leva na primeira subida).
  const contas = shared?.["jsmd-herdr.contas.config"] ?? shared?.["agentshift.contas.config"];
  const itens = contas && typeof contas === "object" && contas.itens && typeof contas.itens === "object" ? contas.itens : {};
  const visivel = (id: string) => itens[id]?.visivel !== false;
  const programas = new Set<string>();
  const pastas = (shared?.["jsmd-herdr.equipe"] ?? shared?.["agentshift.equipe"])?.pastas;
  if (pastas && typeof pastas === "object")
    for (const p of Object.values(pastas) as any[]) {
      for (const x of Array.isArray(p?.provedores) ? p.provedores : []) if (typeof x === "string") programas.add(x);
      for (const m of [p?.gestor, ...(Array.isArray(p?.trabalhadores) ? p.trabalhadores : [])]) if (typeof m?.programa === "string") programas.add(m.programa);
    }
  const usados = disponiveis.filter((m) => m.provedores.some(visivel) || m.programas.some((x) => programas.has(x)));
  const esperas = usados.some((m) => m.delegate) ? disponiveis.filter((m) => m.id === "esperas") : [];
  return [...new Set([...usados, ...esperas].map((m) => m.id))].sort();
}

/** Desinstalar o mod: o índice primeiro, depois os arquivos intactos de cada plugin (e dos plugins de pasta própria), e o registro. */
function desinstalarPlugins(casa: string, ficaram: Set<string>, removidos: string[]): void {
  const { registro: reg, existe, ilegivel } = lerRegistroDosPlugins(casa);
  if (!existe) return;
  if (ilegivel) {
    ficaram.add(REGISTRO_DOS_PLUGINS);
    return;
  }
  const indice = reg.arquivos[CAMINHO_DO_INDICE];
  const ordem = [...(indice ? [[CAMINHO_DO_INDICE, indice] as const] : []), ...Object.entries(reg.arquivos).filter(([k]) => k !== CAMINHO_DO_INDICE)];
  const pastas = new Set<string>();
  for (const [rel, a] of ordem) {
    const fim = removerSeIntacto(casa, rel, a.hash);
    if (fim === "removido") removidos.push(rel);
    else if (fim === "ficou") ficaram.add(rel);
    if (rel !== CAMINHO_DO_INDICE) pastas.add(rel.startsWith(PREFIXO_DOS_PLUGINS) ? rel.split("/").slice(0, 4).join("/") : rel.split("/").slice(0, 2).join("/"));
  }
  for (const p of pastas) limparPastaDoPlugin(casa, p);
  rmSync(join(casa, REGISTRO_DOS_PLUGINS), { force: true });
}

/** Tira só os arquivos do registro que não foram editados, as pastas que ficarem vazias e o registro. */
export function desinstalar({ casa: casaDada }: { casa: string }): ResumoDaRemocao {
  const casa = resolve(casaDada);
  const { registro, ilegivel } = lerRegistro(casa);
  const removidos: string[] = [];
  const ficaram = new Set<string>();
  // Os plugins saem antes do núcleo (o índice primeiro: o mod nunca importa um plugin que já saiu).
  // Registro do núcleo ilegível: não se sabe o que é nosso, e nada sai (nem os plugins).
  if (!ilegivel) desinstalarPlugins(casa, ficaram, removidos);
  for (const [rel, hash] of Object.entries(registro?.arquivos ?? {})) {
    const fim = removerSeIntacto(casa, rel, hash);
    if (fim === "removido") removidos.push(rel);
    else if (fim === "ficou") ficaram.add(rel);
  }
  rmSync(join(casa, ARQUIVO_DO_NODE), { force: true });
  // As pastas de dados só saem vazias: épicos, relatos e a Entrada são da pessoa e ficam.
  for (const p of PASTAS_DE_DADOS) podarVazias(casa, `${DADOS}/${p}/.`);
  podarVazias(casa, ARQUIVO_DO_NODE);
  // Registro ilegível: não se sabe o que é nosso, e ele fica para o usuário olhar.
  if (!ilegivel) {
    rmSync(join(casa, REGISTRO), { force: true });
    podarVazias(casa, REGISTRO);
  } else ficaram.add(REGISTRO);
  // O que sobrou nas pastas dos mods (estranho ou editado) também "ficou".
  for (const mod of MODS) {
    const pastaDoMod = join(casa, "mods", mod);
    if (existsSync(pastaDoMod))
      for (const d of readdirSync(pastaDoMod, { recursive: true, withFileTypes: true }))
        if (!d.isDirectory()) ficaram.add(`mods/${mod}/${join(d.parentPath, d.name).slice(pastaDoMod.length + 1)}`);
  }
  return { removidos: removidos.sort(), ficaram: [...ficaram].sort() };
}

const USO = `Uso: node instalar.ts --casa <pasta> [--desinstalar] [--forcar] [--teclas] [--casa-do-usuario]
  --casa <pasta>   casa do herdr-app onde instalar (obrigatória; nada vai para ~/.config sem ela)
  --casa-do-usuario  confirma que <pasta> é a casa de verdade (~/.config/herdr-app); sem isto, ela é recusada
  --desinstalar    tira só o que o instalador pôs e não foi editado
  --forcar         sobrescreve o que foi editado ou não é nosso, guardando a versão antiga em <arquivo>.antes-<data>
  --teclas         junta as teclas do jsmd-herdr à seção layout:jsmd-herdr-mod de <casa>/keys.json (nunca troca uma tecla sua)
  --fonte <pasta>  raiz com mod/jsmd-herdr e layouts (o padrão: este repositório; para testes)
  --plugins a,b    instala ou atualiza esses plugins (desta cópia, ou de terceiros da lista permitida; a casa já precisa ter o mod)
  --remover-plugins a,b  remove esses plugins (layout e índice primeiro; arquivo editado fica)
  --listar-plugins       mostra em JSON o catálogo, o que a casa tem instalado e o estado de cada um
  --planejar             com --plugins ou --remover-plugins: só mostra o plano (JSON, nada é gravado)
  --plano <assinatura>   com --plugins ou --remover-plugins: aplica só se o plano de agora é o mostrado (senão sai com 3)
  --sem-indice           com --plugins: grava os arquivos e o registro, e deixa o layout e o índice para --regravar-plugins
  --regravar-plugins     grava o layout gerado e o índice a partir do registro dos plugins
  --herdr-app <caminho>  o herdr-app que confere o plugin embutido novo (o padrão: o pai, o do PATH ou ~/.local/bin)
  --json                 resultado e erro em JSON na última linha (para o gerenciador)`;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function mostrarPlugins(p: ResumoDosPlugins, casa: string): void {
  const n = p.instalados.length + p.atualizados.length + p.removidos.length + p.preservados.length;
  if (p.migrados?.length) console.log(`migração: plugins dos provedores que a casa usa: ${p.migrados.join(", ")}`);
  if (n) {
    console.log(`plugins em ${casa}: ${plural(p.instalados.length, "instalado", "instalados")}, ${plural(p.atualizados.length, "atualizado", "atualizados")}, ` +
      `${plural(p.preservados.length, "preservado", "preservados")}, ${plural(p.removidos.length, "removido", "removidos")}.`);
    for (const [rotulo, lista] of [["instalado", p.instalados], ["atualizado", p.atualizados], ["removido", p.removidos], ["preservado", p.preservados]] as const) for (const f of lista) console.log(`  ${rotulo}: ${f}`);
  }
  if (p.foraDoIndice?.length) console.log(`fora do índice (o plugin.js não está na casa): ${p.foraDoIndice.join(", ")}; reinstale com --plugins ou remova com --remover-plugins`);
  if (p.indice === "preservado") console.log(`o índice dos plugins (${CAMINHO_DO_INDICE}) foi editado e ficou como está: use --forcar para regravá-lo`);
  if (p.layout === "preservado") console.log(`o layout (${LAYOUT_DO_MOD}) foi editado e ficou como está: o encaixe dos plugins não mudou (use --forcar)`);
  for (const a of p.avisos ?? []) console.log(`aviso: ${a}`);
}

function principal(argv: string[], saida: { json: boolean }): void {
  let casa: string | undefined;
  let fonte: string | undefined;
  let desinstalando = false;
  let forcar = false;
  let comTeclas = false;
  let naDoUsuario = false;
  let plugins: string[] | undefined;
  let removerP: string[] | undefined;
  let listarP = false;
  let planejar = false;
  let plano: string | undefined;
  let semIndice = false;
  let regravarP = false;
  let herdrApp: string | undefined;
  const nomes = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
  const valor = (i: number) => {
    const v = argv[i];
    if (!v || v.startsWith("--")) throw new ErroDeInstalacao(`${argv[i - 1]} precisa de um valor\n${USO}`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--casa") casa = valor(++i);
    else if (argv[i] === "--fonte") fonte = valor(++i);
    else if (argv[i] === "--desinstalar") desinstalando = true;
    else if (argv[i] === "--forcar") forcar = true;
    else if (argv[i] === "--teclas") comTeclas = true;
    else if (argv[i] === "--casa-do-usuario") naDoUsuario = true;
    else if (argv[i] === "--plugins") plugins = nomes(valor(++i));
    else if (argv[i] === "--remover-plugins") removerP = nomes(valor(++i));
    else if (argv[i] === "--listar-plugins") listarP = true;
    else if (argv[i] === "--planejar") planejar = true;
    else if (argv[i] === "--plano") plano = valor(++i);
    else if (argv[i] === "--sem-indice") semIndice = true;
    else if (argv[i] === "--regravar-plugins") regravarP = true;
    else if (argv[i] === "--herdr-app") herdrApp = valor(++i);
    else if (argv[i] === "--json") saida.json = true;
    else throw new ErroDeInstalacao(`opção desconhecida: ${argv[i]}\n${USO}`);
  }
  if (!casa) throw new ErroDeInstalacao(`falta --casa: informe a pasta da casa do herdr-app\n${USO}`);
  // A casa de verdade só com a opção escrita por extenso: um teste ou um agente com o caminho errado não instala lá.
  if (resolve(casa) === join(homedir(), ".config", "herdr-app") && !naDoUsuario)
    throw new ErroDeInstalacao(`${resolve(casa)} é a casa de verdade do herdr-app; para mexer nela, repita com --casa-do-usuario`);
  if ([plugins, removerP, listarP || undefined, desinstalando || undefined, regravarP || undefined].filter(Boolean).length > 1)
    throw new ErroDeInstalacao(`use uma de --plugins, --remover-plugins, --listar-plugins, --regravar-plugins e --desinstalar por vez\n${USO}`);
  if ((planejar || plano !== undefined) && !plugins && !removerP) throw new ErroDeInstalacao(`--planejar e --plano vão com --plugins ou --remover-plugins\n${USO}`);
  const mostrar = (dado: unknown) => console.log(JSON.stringify(dado, null, saida.json ? undefined : 2));
  // Antes de tudo (todos os modos leem os registros): a casa com o nome antigo passa ao novo.
  const migrado = migrarNomeAntigo(casa);
  if (migrado.length && !saida.json) for (const m of migrado) console.log(`nome novo: ${m}`);
  if (listarP) return mostrar(listarPlugins({ casa, fonte }));
  if (regravarP) {
    const r = regravarPlugins({ casa, fonte, forcar });
    return saida.json ? mostrar({ ok: true, resumo: r }) : mostrarPlugins(r, casa);
  }
  if (plugins || removerP) {
    if (planejar) return mostrar(planejarPlugins({ casa, fonte, forcar, herdrApp, acao: plugins ? "instalar" : "remover", nomes: plugins ?? removerP! }));
    const r = plugins
      ? instalarPlugins({ casa, nomes: plugins, fonte, forcar, plano, semIndice, herdrApp })
      : removerPlugins({ casa, nomes: removerP!, fonte, forcar, plano });
    return saida.json ? mostrar({ ok: true, resumo: r }) : mostrarPlugins(r, casa);
  }
  if (desinstalando) {
    const d = desinstalar({ casa });
    console.log(`desinstalado de ${casa}: ${plural(d.removidos.length, "removido", "removidos")}.`);
    for (const f of d.removidos) console.log(`  removido: ${f}`);
    if (d.ficaram.length) {
      console.log(`${plural(d.ficaram.length, "arquivo ficou", "arquivos ficaram")} (editados ou que não são do instalador):`);
      for (const f of d.ficaram) console.log(`  ficou: ${f}`);
    }
    return;
  }
  const r = instalar({ casa, fonte, forcar, teclas: comTeclas });
  console.log(
    `instalado em ${casa}: ${plural(r.instalados.length, "instalado", "instalados")}, ${plural(r.atualizados.length, "atualizado", "atualizados")}, ` +
      `${plural(r.preservados.length, "preservado", "preservados")}, ${plural(r.removidos.length, "removido", "removidos")}.`,
  );
  for (const [rotulo, lista] of [["instalado", r.instalados], ["atualizado", r.atualizados], ["removido", r.removidos]] as const) for (const f of lista) console.log(`  ${rotulo}: ${f}`);
  if (r.preservados.length) {
    for (const f of r.preservados) console.log(`  preservado: ${f}`);
    console.log("Os preservados foram editados ou não são do instalador; para sobrescrevê-los (guardando a cópia antiga), use --forcar.");
  }
  mostrarPlugins(r.plugins, casa);
  if (r.teclas) {
    console.log(`teclas em ${join(casa, TECLAS_ARQUIVO)}: ${plural(r.teclas.adicionadas.length, "acrescentada", "acrescentadas")}, ${plural(r.teclas.conflitos.length, "conflito", "conflitos")}.`);
    for (const t of r.teclas.adicionadas) console.log(`  acrescentada: ${t}`);
    const mostra = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
    for (const c of r.teclas.conflitos) console.log(`  ${c.tecla}: ${mostra(c.atual)} → ${mostra(c.nosso)}, mantida a sua`);
  }
}

if (import.meta.main) {
  // Com --json, o erro também sai em JSON (a última linha do stdout), para o gerenciador mostrar o motivo.
  const saida = { json: process.argv.includes("--json") };
  try {
    principal(process.argv.slice(2), saida);
  } catch (e) {
    const codigo = e instanceof ErroDoPlano ? 3 : e instanceof ErroDeInstalacao ? 2 : 1;
    if (saida.json) console.log(JSON.stringify({ ok: false, codigo: ["erro", "", "recusa", "plano"][codigo] ?? "erro", erro: (e as Error).message }));
    else console.error(`instalar: ${(e as Error).message}`);
    process.exit(codigo);
  }
}
