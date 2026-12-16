// Plugins embutidos (D81, plano 4.2): o contrato e o registro do que eles trazem. Puro: recebe a lista que o índice
// (`plugins/indice.js`, gerado pelo instalador) importa e devolve o que o núcleo usa. Sem plugin nenhum, o registro só
// tem o Claude, que é do núcleo (D79).
//
// O contrato: `plugins/<id>/plugin.js` exporta por padrão um objeto
//   {
//     id,                 // o nome da pasta: a-z, 0-9 e "-", até 24
//     nome,               // para pessoa
//     provedores?: [{     // linhas da vista Contas
//       id, nome,
//       programa?,        // ícone da tabela de programas do herdr-app ("icons/codex.svg")
//       icone?,           // sem ícone no herdr-app: um SVG na pasta do plugin ("deepseek.svg"); vira o `programa`
//       fundo?,           // true: ícone escuro (preto, roxo) que pede fundo claro no tema escuro
//       cor?,             // cor nomeada do tema ("ansi4")
//       agente?,          // o nome no `delegate.sh` (as esperas do plugin "esperas")
//       posicao?,         // ordem padrão na vista (menor vem antes; o Claude é 0)
//       leitura?,         // ordem de leitura (menor lê antes: os baratos primeiro)
//       saldo?,           // a fonte traz dinheiro, não limite (D63)
//       chave?: { arquivo },  // a chave mora num arquivo só dela (nome do padrão em data/jsmd-herdr-mod/)
//       nota?,            // texto ao pé do crachá aberto
//       fonte?(ctx),      // devolve `async () => { leitura?, aviso?, permissao? }`; sem fonte, só quotas manuais
//     }],
//     equipe?: [{ programa, nome, padrao: { modelo, esforco, quandoUsar }, argv(membro) }],
//     confianca?: [{      // diálogo de confiança da pasta lido pela tela, só na subida (D77)
//       programa,         // o processo (`foreground.name`) que o mostra
//       lerDialogo(texto),// `{ teclas, opcao }` ou null
//       folga?,           // turnos que o programa anda sozinho ao confiar
//       orientacoes?,     // o parágrafo das orientações do gestor
//     }],
//     esperas?: { fonte(ctx) },  // só o plugin das esperas do `delegate.sh`
//     vistas?: { [nome]: Classe },  // vistas do plugin com tela (MP-b, Q1): `main.js` roteia `props().view` para elas
//     janelas?: [{ id, nome, icone, vista, tecla?, posicao? }],  // abas do painel da direita, somadas às do núcleo
//     barra?: { iconeDoAgente?(t, agente, ctx), botaoDoCabecalho?(t, ctx) },  // ponto de extensão da barra (M6-p)
//     config?: { secoes?: [{ id, nome, icone, dica, posicao?, criar?(cx), soltar?(estado), render(t, estado, cx, ctx) }] },
//     entrada?: { acoes?: [(t, item, ctx) => any] },  // ações no rodapé de cada cartão da Entrada
//   }
// O bloco de layout do plugin com tela (a pilha `janelas` ou `centro`) e o `link_handlers` vêm do `plugin.json`, que o
// instalador lê para gerar o layout instalado (`montarLayout`): o plugin não toca no layout em tempo de execução.
// O `ctx` da fonte: { rodar({ argv, pasta, segundos, programa }), rodarNode(script, args, segundos, pasta?), lerArquivo(c),
// casa(), casaDoApp(), pastaDeUso(id), pastaDoPlugin(id), arquivoDaChave(idDoProvedor), agentes(), agora() }.
//
// O que não segue o contrato não derruba o núcleo: fica fora e vira uma linha em `erros`.

export const RE_ID = /^[a-z][a-z0-9-]{0,23}$/;
/** Onde os plugins embutidos moram, relativo à pasta do mod. */
export const PASTA_DOS_PLUGINS = "plugins";
export const INDICE = `${PASTA_DOS_PLUGINS}/indice.js`;

/**
 * Os ids de provedor e de programa dos plugins nossos (os do repositório). A configuração das contas e a equipe guardam
 * o que é deles mesmo com o plugin fora (não se perde ao remover e volta ao reinstalar), e um provedor personalizado
 * não toma esses ids. De um plugin de terceiros, só o que está instalado.
 */
export const IDS_DOS_PLUGINS_NOSSOS = Object.freeze(["codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"]);

/** As vistas do núcleo (`main.js`, `VISTAS`): um plugin não toma esses nomes. */
export const VISTAS_DO_NUCLEO = Object.freeze([
  "entrada", "capturar", "topo", "barra", "borda", "espiar", "geral", "aviso", "pasta", "painel", "config", "git",
  "branches", "worktrees", "arquivos", "contas", "novo", "confirmar", "trocar", "desconhecida",
]);

/** As seções do núcleo na área de configurações (`vistas/config.js`, `SECOES`): um plugin não toma esses ids. */
export const SECOES_DO_NUCLEO = Object.freeze([
  "aparencia", "pastas", "teclas", "painel", "editor", "contas", "proprios", "plugins", "herdr",
]);

/** O Claude é do núcleo: a vista Contas e a equipe sempre o têm. */
export const CLAUDE = Object.freeze({ id: "claude", nome: "Claude", programa: "icons/claude.svg", cor: "ansi9", posicao: 0, leitura: 40 });

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const texto = (v, max = 60) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const numero = (v, padrao) => (typeof v === "number" && Number.isFinite(v) ? v : padrao);

/** O caminho na casa do SVG que o plugin traz na pasta dele (só o nome do arquivo, sem pasta), ou null. */
const iconeDoPlugin = (nome, plugin) => (typeof nome === "string" && /^[a-z0-9][a-z0-9._-]{0,40}\.svg$/.test(nome) ? `mods/jsmd-herdr/${PASTA_DOS_PLUGINS}/${plugin}/${nome}` : null);

function provedorDe(p, plugin, erros) {
  if (!ehObjeto(p) || typeof p.id !== "string" || !RE_ID.test(p.id)) {
    erros.push(`${plugin}: provedor sem id válido`);
    return null;
  }
  const nome = texto(p.nome, 40) ?? p.id;
  const fonte = typeof p.fonte === "function" ? p.fonte : null;
  return {
    id: p.id,
    nome,
    plugin,
    leitor: Boolean(fonte),
    agente: texto(p.agente, 24),
    programa: texto(p.programa, 80) ?? iconeDoPlugin(p.icone, plugin),
    cor: texto(p.cor, 24),
    posicao: numero(p.posicao, 100),
    leitura: numero(p.leitura, 100),
    ...(p.saldo === true ? { saldo: true } : {}),
    ...(p.fundo === true ? { fundo: true } : {}),
    ...(ehObjeto(p.chave) && typeof p.chave.arquivo === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(p.chave.arquivo) ? { chave: { arquivo: p.chave.arquivo } } : {}),
    ...(texto(p.nota, 300) ? { nota: texto(p.nota, 300) } : {}),
    fonte,
  };
}

function programaDe(m, plugin, erros) {
  if (!ehObjeto(m) || typeof m.programa !== "string" || !RE_ID.test(m.programa) || typeof m.argv !== "function" || !ehObjeto(m.padrao)) {
    erros.push(`${plugin}: entrada da equipe sem programa, padrão ou argv`);
    return null;
  }
  return {
    programa: m.programa,
    nome: texto(m.nome, 40) ?? m.programa,
    plugin,
    padrao: { programa: m.programa, modelo: String(m.padrao.modelo ?? "auto"), esforco: String(m.padrao.esforco ?? "medium"), quandoUsar: String(m.padrao.quandoUsar ?? "") },
    argv: m.argv,
  };
}

function confiancaDe(c, plugin, erros) {
  if (!ehObjeto(c) || typeof c.programa !== "string" || !c.programa || typeof c.lerDialogo !== "function") {
    erros.push(`${plugin}: confiança sem programa ou lerDialogo`);
    return null;
  }
  return { programa: c.programa, plugin, lerDialogo: c.lerDialogo, folga: Math.max(0, Math.floor(numero(c.folga, 0))), orientacoes: typeof c.orientacoes === "string" ? c.orientacoes : "" };
}

function vistasDe(p, vistas, erros, reservadas) {
  for (const [nome, Classe] of Object.entries(ehObjeto(p.vistas) ? p.vistas : {})) {
    if (!RE_ID.test(nome) || typeof Classe !== "function") erros.push(`${p.id}: vista ${nome} sem classe ou com nome inválido`);
    else if (reservadas.has(nome)) erros.push(`${p.id}: vista ${nome} é do núcleo`);
    else if (vistas[nome]) erros.push(`${p.id}: vista ${nome} repetida`);
    else vistas[nome] = Classe;
  }
}

function janelaDe(j, plugin, vistas, erros) {
  if (!ehObjeto(j) || typeof j.id !== "string" || !RE_ID.test(j.id) || !texto(j.nome, 40) || !texto(j.icone, 40) || typeof j.vista !== "string" || !vistas.has(j.vista)) {
    erros.push(`${plugin}: janela ${j?.id ?? "?"} sem id, nome, ícone ou vista do próprio plugin`);
    return null;
  }
  return {
    id: j.id, nome: texto(j.nome, 40), icone: texto(j.icone, 40), vista: j.vista,
    tecla: typeof j.tecla === "string" && /^[a-z0-9,.-]{1,40}$/.test(j.tecla) ? j.tecla : null,
    posicao: numero(j.posicao, 1000), plugin,
  };
}

function secaoDeConfigDe(s, plugin, erros) {
  if (!ehObjeto(s) || typeof s.id !== "string" || !RE_ID.test(s.id) || !texto(s.nome, 40) || !texto(s.icone, 40) || !texto(s.dica, 200) || typeof s.render !== "function") {
    erros.push(`${plugin}: seção de config ${s?.id ?? "?"} sem id válido, nome, ícone, dica ou render`);
    return null;
  }
  return {
    id: s.id,
    nome: texto(s.nome, 40),
    icone: texto(s.icone, 40),
    dica: texto(s.dica, 200),
    posicao: numero(s.posicao, 1000),
    criar: typeof s.criar === "function" ? s.criar : null,
    soltar: typeof s.soltar === "function" ? s.soltar : null,
    render: s.render,
    plugin,
  };
}

/**
 * O registro: `{ plugins, erros, provedores, equipe, confianca, esperas, vistas, janelas, barra, config, entrada, mods, botoes }`.
 * `opcoes`: `vistasDoNucleo`, `janelasDoNucleo` e `secoesDoNucleo` (nomes que um plugin não toma), `mods` (os plugins de pasta própria instalados,
 * do índice) e `botoes` (os botões deles nas ferramentas do topo, do índice: `{ mod, coluna, icone, dica }`). `provedores` traz o Claude primeiro e os dos plugins pela `posicao`; `equipe` não traz o Claude (é da
 * `lib/equipe.js`). Ids repetidos: vale o primeiro.
 * @param {any} lista
 * @param {{ vistasDoNucleo?: readonly string[], janelasDoNucleo?: string[], secoesDoNucleo?: readonly string[], mods?: string[], botoes?: any[] }} [opcoes]
 */
export function montarRegistro(lista, { vistasDoNucleo = [], janelasDoNucleo = [], secoesDoNucleo = SECOES_DO_NUCLEO, mods = [], botoes = [] } = {}) {
  const erros = [];
  const vistas = {};
  const janelas = [];
  const barra = { iconeDoAgente: [], botaoDoCabecalho: [] };
  const secoesDeConfig = [];
  const entrada = { acoes: [] };
  const reservadas = new Set(vistasDoNucleo);
  const idsDeJanela = new Set(janelasDoNucleo);
  const secoesReservadas = new Set(secoesDoNucleo);
  const idsDeSecao = new Set();
  const plugins = [];
  const provedores = [{ ...CLAUDE, plugin: null, leitor: true, agente: null, fonte: null }];
  const equipe = [];
  const confianca = [];
  let esperas = null;
  const ids = new Set();
  for (const bruto of Array.isArray(lista) ? lista : []) {
    const p = ehObjeto(bruto) && ehObjeto(bruto.default) ? bruto.default : bruto;
    if (!ehObjeto(p) || typeof p.id !== "string" || !RE_ID.test(p.id)) {
      erros.push("um plugin sem id válido ficou fora");
      continue;
    }
    if (ids.has(p.id)) {
      erros.push(`${p.id}: repetido`);
      continue;
    }
    ids.add(p.id);
    plugins.push({ id: p.id, nome: texto(p.nome, 40) ?? p.id });
    for (const x of Array.isArray(p.provedores) ? p.provedores : []) {
      const v = provedorDe(x, p.id, erros);
      if (!v) continue;
      if (provedores.some((o) => o.id === v.id)) erros.push(`${p.id}: provedor ${v.id} repetido`);
      else provedores.push(v);
    }
    for (const x of Array.isArray(p.equipe) ? p.equipe : []) {
      const v = programaDe(x, p.id, erros);
      if (!v) continue;
      if (v.programa === "claude" || equipe.some((o) => o.programa === v.programa)) erros.push(`${p.id}: programa ${v.programa} repetido`);
      else equipe.push(v);
    }
    for (const x of Array.isArray(p.confianca) ? p.confianca : []) {
      const v = confiancaDe(x, p.id, erros);
      if (v && !confianca.some((o) => o.programa === v.programa)) confianca.push(v);
    }
    if (ehObjeto(p.esperas) && typeof p.esperas.fonte === "function" && !esperas) esperas = { plugin: p.id, fonte: p.esperas.fonte };
    const antes = new Set(Object.keys(vistas));
    vistasDe(p, vistas, erros, reservadas);
    const doPlugin = new Set(Object.keys(vistas).filter((n) => !antes.has(n)));
    for (const x of Array.isArray(p.janelas) ? p.janelas : []) {
      const v = janelaDe(x, p.id, doPlugin, erros);
      if (!v) continue;
      if (idsDeJanela.has(v.id)) erros.push(`${p.id}: janela ${v.id} repetida`);
      else (idsDeJanela.add(v.id), janelas.push(v));
    }
    if (ehObjeto(p.barra))
      for (const k of ["iconeDoAgente", "botaoDoCabecalho"]) if (typeof p.barra[k] === "function") barra[k].push({ plugin: p.id, f: p.barra[k] });
    if (p.config !== undefined) {
      if (!ehObjeto(p.config)) erros.push(`${p.id}: config não é um objeto`);
      else if (p.config.secoes !== undefined) {
        if (!Array.isArray(p.config.secoes)) erros.push(`${p.id}: config.secoes não é uma lista`);
        else for (const x of p.config.secoes) {
          const v = secaoDeConfigDe(x, p.id, erros);
          if (!v) continue;
          if (secoesReservadas.has(v.id)) erros.push(`${p.id}: seção de config ${v.id} é do núcleo`);
          else if (idsDeSecao.has(v.id)) erros.push(`${p.id}: seção de config ${v.id} repetida`);
          else (idsDeSecao.add(v.id), secoesDeConfig.push(v));
        }
      }
    }
    if (p.entrada !== undefined) {
      if (!ehObjeto(p.entrada)) erros.push(`${p.id}: entrada não é um objeto`);
      else if (p.entrada.acoes !== undefined) {
        if (!Array.isArray(p.entrada.acoes)) erros.push(`${p.id}: entrada.acoes não é uma lista`);
        else for (const f of p.entrada.acoes) {
          if (typeof f === "function") entrada.acoes.push({ plugin: p.id, f });
          else erros.push(`${p.id}: ação da Entrada não é função`);
        }
      }
    }
  }
  const ordenados = [provedores[0], ...provedores.slice(1).map((x, i) => ({ x, i })).sort((a, b) => a.x.posicao - b.x.posicao || a.i - b.i).map((y) => y.x)];
  const secoesOrdenadas = secoesDeConfig.map((x, i) => ({ x, i })).sort((a, b) => a.x.posicao - b.x.posicao || a.i - b.i).map((y) => y.x);
  const modsValidos = [...new Set((Array.isArray(mods) ? mods : []).filter((m) => typeof m === "string" && RE_ID.test(m) && m !== "jsmd-herdr"))];
  return { plugins, erros, provedores: ordenados, equipe, confianca, esperas, vistas, janelas, barra, config: { secoes: secoesOrdenadas }, entrada, mods: modsValidos, botoes: botoesValidos(botoes, modsValidos) };
}

/** O ícone de um botão: um SVG dentro da pasta do mod, sem `..` nem caminho absoluto. */
const RE_ICONE_DO_MOD = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.svg$/;
const iconeServe = (icone) => typeof icone === "string" && icone.length <= 120 && RE_ICONE_DO_MOD.test(icone) && !icone.split("/").includes("..");

/** Os botões do índice que valem: de um mod instalado, para uma coluna com id válido, com o ícone na pasta dele. */
function botoesValidos(botoes, mods) {
  const vistos = new Set();
  return (Array.isArray(botoes) ? botoes : []).filter((b) => {
    if (!ehObjeto(b) || !mods.includes(b.mod) || typeof b.coluna !== "string" || !RE_BLOCO.test(b.coluna) || vistos.has(b.coluna)) return false;
    if (typeof b.icone !== "string" || !b.icone.startsWith(`mods/${b.mod}/`) || !iconeServe(b.icone.slice(`mods/${b.mod}/`.length))) return false;
    if (!texto(b.dica, 160)) return false;
    vistos.add(b.coluna);
    return true;
  }).map((b) => ({ mod: b.mod, coluna: b.coluna, icone: b.icone, dica: texto(b.dica, 160) }));
}

/**
 * O texto do índice para os plugins `ids` (na ordem dada): um import estático por plugin (D46: sem `import()`
 * dinâmico). Vazio, o núcleo funciona sozinho.
 * `botoes`: os botões dos plugins de pasta própria nas ferramentas do topo (`{ mod, coluna, icone, dica }`, o ícone já com o caminho
 * na casa); sem nenhum, a linha não existe.
 * @param {string[]} ids @param {string[]} [mods] @param {any[]} [botoes]
 */
export function gerarIndice(ids, mods = [], botoes = []) {
  const validos = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && RE_ID.test(id)))];
  const nomeJs = (id) => `p_${id.replace(/-/g, "_")}`;
  return [
    "// Gerado pelo instalador do jsmd-herdr (instalar.ts): não edite. Um import estático por plugin embutido (D81);",
    "// vazio, o núcleo funciona sozinho.",
    ...validos.map((id) => `import ${nomeJs(id)} from "./${id}/plugin.js";`),
    "",
    `export const PLUGINS = [${validos.map(nomeJs).join(", ")}];`,
    "// Os plugins de pasta própria instalados pelo gerenciador (o editor, os de terceiros): o núcleo só lê os nomes.",
    `export const MODS = ${JSON.stringify([...new Set((Array.isArray(mods) ? mods : []).filter((m) => typeof m === "string" && RE_ID.test(m)))].sort())};`,
    ...(Array.isArray(botoes) && botoes.length
      ? ["// Os botões deles nas ferramentas do topo: cada um abre e fecha uma coluna do lado (`jsmd-herdr.topo.lado:<coluna>`).",
        `export const BOTOES = ${JSON.stringify(botoes.map((b) => ({ mod: b.mod, coluna: b.coluna, icone: b.icone, dica: b.dica })))};`]
      : []),
    "",
  ].join("\n");
}

// --- o layout instalado (MP-b) -----------------------------------------------------------------------------------

/** As pilhas do layout base em que um plugin pode pôr bloco: as abas do painel da direita e o centro. */
export const PILHAS = Object.freeze(["janelas", "centro"]);
/**
 * O outro encaixe (M5, para o plugin de pasta própria de terceiros com painel próprio): `lado`, colunas na área de trabalho
 * (`work-body`), depois do painel da direita. O botão que abre e fecha a coluna é nosso, nas ferramentas do topo
 * (`botoes` no manifesto); o encaixe `topo` (o bloco do botão deles à esquerda da barra de cima) saiu nos ajustes de
 * 2026-12-05, e o `montarLayout` ignora o de um registro antigo.
 */
export const ENCAIXES = Object.freeze([...PILHAS, "lado"]);
/** O id do nó da área de trabalho: as colunas do `lado` são os filhos dele fora do `centro` e do `painel`. */
export const AREA_DE_TRABALHO = "work-body";
const RE_BLOCO = /^[a-z][a-z0-9-]{0,40}$/;

const copia = (v) => JSON.parse(JSON.stringify(v));
function idsDe(no, ids = []) {
  if (ehObjeto(no)) {
    if (typeof no.id === "string") ids.push(no.id);
    for (const f of Array.isArray(no.children) ? no.children : []) idsDe(f, ids);
  }
  return ids;
}
function acharNo(no, id) {
  if (!ehObjeto(no)) return null;
  if (no.id === id) return no;
  for (const f of Array.isArray(no.children) ? no.children : []) {
    const a = acharNo(f, id);
    if (a) return a;
  }
  return null;
}

/** Os ids de nó de um layout (para um plugin não repetir um). */
export const idsDoLayout = (layout) => idsDe(layout);

/**
 * O que está errado no `layout` de um `plugin.json` (lista vazia: serve). `mod` é o mod que os blocos podem citar
 * (`jsmd-herdr` para o embutido; o próprio mod para o plugin de pasta própria); `ids` os nós que já existem.
 * @param {any} layout @param {{ mod: string, ids?: string[] }} opcoes @returns {string[]}
 */
export function validarLayoutDoPlugin(layout, { mod, ids = [] }) {
  /** @type {string[]} */
  const erros = [];
  if (layout === undefined || layout === null) return erros;
  if (!ehObjeto(layout)) return ["layout: não é um objeto"];
  const vistos = new Set(ids);
  for (const [chave, valor] of Object.entries(layout)) {
    if (chave === "link_handlers") {
      if (!Array.isArray(valor) || valor.some((m) => m !== mod || mod === "jsmd-herdr")) erros.push(`layout.link_handlers: só o próprio mod (${mod}) pode tratar link`);
      continue;
    }
    if (!ENCAIXES.includes(chave)) {
      erros.push(`layout.${chave}: pilha desconhecida (só ${ENCAIXES.join(", ")})`);
      continue;
    }
    for (const b of Array.isArray(valor) ? valor : [valor]) {
      if (chave === "lado") {
        validarColuna(b, chave, mod, vistos, erros);
        continue;
      }
      validarBloco(b, chave, mod, vistos, erros);
    }
  }
  return erros;
}

/** Um bloco do próprio mod com id novo (e anota o id); false se não serve. */
function validarBloco(b, chave, mod, vistos, erros) {
  const id = ehObjeto(b) ? b.id : null;
  if (!ehObjeto(b) || typeof id !== "string" || !RE_BLOCO.test(id) || b.type !== "block" || !ehObjeto(b.content)) erros.push(`layout.${chave}: bloco ${id ?? "?"} sem id válido ou que não é do tipo block`);
  else if (b.content.mod !== mod) erros.push(`layout.${chave}: o bloco ${id} cita o mod ${b.content.mod}, não o ${mod}`);
  else if (vistos.has(id)) erros.push(`layout.${chave}: o id ${id} já existe no layout`);
  else return (vistos.add(id), true);
  return false;
}

/** Uma coluna (ou linha) do `lado`: só blocos do próprio mod dentro, ids novos. */
function validarColuna(no, chave, mod, vistos, erros) {
  if (ehObjeto(no) && no.type === "block") return validarBloco(no, chave, mod, vistos, erros);
  const id = ehObjeto(no) ? no.id : null;
  if (!ehObjeto(no) || typeof id !== "string" || !RE_BLOCO.test(id) || !["column", "row"].includes(no.type) || !Array.isArray(no.children) || !no.children.length)
    return erros.push(`layout.${chave}: ${id ?? "?"} não é bloco, coluna ou linha com filhos`);
  if (vistos.has(id)) return erros.push(`layout.${chave}: o id ${id} já existe no layout`);
  vistos.add(id);
  for (const f of no.children) validarColuna(f, chave, mod, vistos, erros);
}

/**
 * O que está errado nas `teclas` de um `plugin.json` (lista vazia: serve). Cada tecla chama um comando do próprio mod
 * (`jsmd-herdr.` para o embutido, `<mod>.` para o plugin de pasta própria). O plugin de pasta própria que põe bloco no `centro` (o escritório)
 * pode também ligar uma tecla a `jsmd-herdr.topo.centro:<id>`, a ação do topo que alterna o centro para aquele bloco: um
 * plugin de pasta própria escondido não recebe comando, e quem o mostra é o núcleo. Só para um bloco do próprio plugin.
 * @param {{ forma?: string, mod?: string, layout?: any, teclas?: unknown }} m @returns {string[]}
 */
export function validarTeclasDoPlugin(m) {
  if (m?.teclas === undefined) return [];
  const mod = m.forma === "embutido" ? "jsmd-herdr" : (m.mod ?? "");
  // o bloco do centro pode vir sozinho ou numa lista, como aceita o `validarLayoutDoPlugin`
  const doCentro = m.forma === "embutido" || m.layout?.centro == null ? [] : [].concat(m.layout.centro).map((b) => b?.id).filter((id) => typeof id === "string");
  const serve = (v) => typeof v === "string" && (v.startsWith(`${mod}.`) || doCentro.some((id) => v === `jsmd-herdr.topo.centro:${id}`));
  if (!ehObjeto(m.teclas) || Object.entries(m.teclas).some(([k, v]) => !/^[a-z0-9,.-]{1,40}$/.test(k) || !serve(v)))
    return [`teclas: só comandos do próprio mod (${mod}.…)${doCentro.length ? ` ou jsmd-herdr.topo.centro:${doCentro.join("|")}` : ""}`];
  return [];
}

/**
 * O que está errado nos `botoes` de um `plugin.json` ou da entrada da lista permitida (lista vazia: serve). Só mod à
 * parte: cada botão abre e fecha uma coluna do `lado` do próprio plugin, com um ícone SVG dentro da pasta do mod dele
 * (`mark.svg`) e a dica. O núcleo os desenha nas ferramentas do topo, ao lado de Plugins (ajustes de 2026-12-05).
 * @param {{ forma?: string, mod?: string, layout?: any, botoes?: unknown }} m @returns {string[]}
 */
export function validarBotoesDoPlugin(m) {
  if (m?.botoes === undefined) return [];
  if (m.forma === "embutido") return ["botoes: só plugin de pasta própria (o embutido desenha o que precisa nas vistas dele)"];
  if (!Array.isArray(m.botoes) || m.botoes.length > 4) return ["botoes: uma lista de até 4"];
  const colunas = new Set([].concat(m.layout?.lado ?? []).map((c) => c?.id).filter((id) => typeof id === "string"));
  const erros = [];
  const vistos = new Set();
  for (const b of m.botoes) {
    const coluna = ehObjeto(b) ? b.coluna : null;
    if (!colunas.has(coluna)) erros.push(`botoes: ${coluna ?? "?"} não é coluna do lado deste plugin`);
    else if (vistos.has(coluna)) erros.push(`botoes: ${coluna} repetido`);
    else vistos.add(coluna);
    if (!iconeServe(b?.icone)) erros.push(`botoes: o ícone de ${coluna ?? "?"} tem de ser um SVG dentro da pasta do mod`);
    if (!texto(b?.dica, 160)) erros.push(`botoes: ${coluna ?? "?"} sem dica`);
  }
  return erros;
}

/**
 * O layout instalado: uma cópia do `base` com os blocos de cada plugin (`[{ id, layout }]`, na ordem dada) no fim da
 * pilha dele (`janelas`, `centro`), as colunas do `lado` no fim da área de trabalho e os `link_handlers` deles (o `topo`
 * de um registro antigo fica de fora). `linksAtuais`: os do arquivo na casa (o herdr acrescenta sozinho um mod que
 * trata link, pesquisa 6.15): ficam os de fora, depois dos nossos; os de `linksDosPlugins` que não estão instalados
 * saem. Sem nenhum, a chave não existe.
 * @param {any} base @param {any[]} plugins @param {{ linksAtuais?: string[], linksDosPlugins?: string[] }} [opcoes] @returns {any}
 */
export function montarLayout(base, plugins, { linksAtuais = [], linksDosPlugins = [] } = {}) {
  const l = copia(base);
  const nossos = [];
  for (const p of Array.isArray(plugins) ? plugins : []) {
    const lay = ehObjeto(p?.layout) ? p.layout : {};
    for (const pilha of PILHAS) {
      const no = acharNo(l, pilha);
      if (!no || lay[pilha] == null || typeof lay[pilha] !== "object") continue;
      // um bloco sozinho ou uma lista, como aceita o `validarLayoutDoPlugin`
      no.children = [...(Array.isArray(no.children) ? no.children : []), ...copia([].concat(lay[pilha]))];
    }
    const area = acharNo(l, AREA_DE_TRABALHO);
    if (area && Array.isArray(lay.lado)) area.children = [...(Array.isArray(area.children) ? area.children : []), ...copia(lay.lado)];
    for (const m of Array.isArray(lay.link_handlers) ? lay.link_handlers : []) if (!nossos.includes(m)) nossos.push(m);
  }
  const daBase = Array.isArray(base?.link_handlers) ? base.link_handlers : [];
  const fora = (Array.isArray(linksAtuais) ? linksAtuais : []).filter((m) => typeof m === "string" && !nossos.includes(m) && !linksDosPlugins.includes(m) && !daBase.includes(m));
  const links = [...daBase, ...nossos, ...fora];
  if (links.length) l.link_handlers = links;
  else delete l.link_handlers;
  return l;
}

function ordenado(v) {
  if (Array.isArray(v)) return v.map(ordenado);
  if (!ehObjeto(v)) return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado(v[k])]));
}

/**
 * Uma forma do layout que não muda quando o herdr o regrava ou acrescenta um `link_handlers` (pesquisa 6.15): chaves
 * em ordem, sem espaçamento e sem o `link_handlers` da raiz. Texto que não é JSON: null.
 */
export function canonicoDoLayout(texto) {
  let v;
  try {
    v = JSON.parse(texto);
  } catch {
    return null;
  }
  if (ehObjeto(v)) delete v.link_handlers;
  return JSON.stringify(ordenado(v));
}
