// A janela do sistema e o layout do herdr, lidos num lugar só. Puro: a vista passa o `window()` e o `layout()` que leu.
// Dois sentidos de "janela" moram aqui e não se confundem: a janela do sistema (`janelaAtiva`) e as janelas do painel
// da direita (`JANELAS`, os filhos do `stack` `janelas` do layout).

/** A janela do sistema está ativa e visível. Sem janela (no `init` e no `herdr-app check`), conta como não. */
export const janelaAtiva = (janela) => Boolean(janela) && janela.active !== false && janela.visible !== false;

/** O nó de id `id` na árvore do layout (ao vivo), ou null. */
export function noDoLayout(arvore, id) {
  if (!arvore || typeof arvore !== "object") return null;
  if (arvore.id === id) return arvore;
  for (const f of Array.isArray(arvore.children) ? arvore.children : []) {
    const achado = noDoLayout(f, id);
    if (achado) return achado;
  }
  return null;
}

/** O filho que o `stack` de id `idDoStack` mostra agora, ou null (sem layout, sem o stack). */
export function filhoAtivo(arvore, idDoStack) {
  const a = noDoLayout(arvore, idDoStack)?.active;
  return typeof a === "string" ? a : null;
}

/**
 * As colunas do lado (o encaixe `lado` de um plugin de pasta própria com painel próprio): os filhos da área de trabalho
 * (`work-body`) fora do `centro` e do `painel`. Só elas a ação `topo.lado:<id>` mostra e esconde.
 */
export function colunasDoLado(arvore) {
  const filhos = noDoLayout(arvore, "work-body")?.children;
  return (Array.isArray(filhos) ? filhos : []).filter((f) => f && typeof f.id === "string" && f.id !== "centro" && f.id !== "painel").map((f) => f.id);
}

/**
 * Os mods que têm algum bloco fora da área de trabalho (`work-body`): o botão antigo de um plugin de pasta própria que ficou num
 * layout editado à mão. O topo não desenha um segundo botão para a mesma coluna.
 */
export function modsForaDaArea(arvore) {
  const mods = new Set();
  const andar = (n) => {
    if (!n || typeof n !== "object" || n.id === "work-body") return;
    if (typeof n.content?.mod === "string") mods.add(n.content.mod);
    for (const f of Array.isArray(n.children) ? n.children : []) andar(f);
  };
  andar(arvore);
  return mods;
}

/** O nó `id` está à mostra: existe e não foi escondido (`layout.hide`/`layout.toggle`). */
export const visivel = (arvore, id) => {
  const no = noDoLayout(arvore, id);
  return Boolean(no) && !no.hidden;
};

/**
 * As janelas do núcleo no painel da direita, na ordem padrão da faixa (`posicao`; usuário, 2026-12-06: Arquivos, Git,
 * Worktrees, Branches, Portas, Épicos, Tickets e Agentes): id (o filho do stack), nome para pessoa, ícone (um arquivo
 * de `icones/`, que não serve para mais nada no mod) e a tecla (fixa: a 6 é a de Portas, que virou plugin na MP-b, e as
 * outras não mudam com a ordem nem com o nome, para quem já as usa). O id `contas` é a janela Agentes e o `entrada`, a
 * Tickets (os nomes mudaram em 2026-12-06; o id fica, com o layout e as teclas). Um plugin com tela soma as dele
 * (`lib/plugins.js`, `janelas`); `todasAsJanelas` junta as duas listas. O usuário reordena arrastando (`ordenarJanelas`).
 */
export const JANELAS = [
  { id: "arquivos", nome: "Arquivos", icone: "doc", tecla: "ctrl-alt-4", posicao: 10 },
  { id: "git", nome: "Git", icone: "file-text", tecla: "ctrl-alt-1", posicao: 20 },
  { id: "worktrees", nome: "Worktrees", icone: "copy", tecla: "ctrl-alt-3", posicao: 30 },
  { id: "branches", nome: "Branches", icone: "branch", tecla: "ctrl-alt-2", posicao: 40 },
  { id: "entrada", nome: "Tickets", icone: "bandeja", tecla: "ctrl-alt-7", posicao: 70 },
  { id: "contas", nome: "Agentes", icone: "sliders", tecla: "ctrl-alt-5", posicao: 80 },
];

/** Onde mora a ordem que o usuário escolheu arrastando as abas: `{ v: 1, ordem: [id], desligadas?: [id] }` (as janelas que o usuário desligou). */
export const CHAVE_DA_ORDEM = "jsmd-herdr.ordemJanelas";

/** A ordem gravada, tolerante: só ids de texto, sem repetir; o que não tem a forma vira lista vazia (a ordem padrão). */
export function lerOrdemDasJanelas(valor) {
  if (!valor || typeof valor !== "object" || valor.v !== 1 || !Array.isArray(valor.ordem)) return [];
  return [...new Set(valor.ordem.filter((id) => typeof id === "string" && id))];
}

/** As janelas que não se desligam: Arquivos e Git (usuário, 2026-12-06). */
export const SEMPRE_LIGADAS = ["arquivos", "git"];

/** As janelas desligadas (`desligadas` do mesmo valor da ordem), tolerante; Arquivos e Git nunca entram. */
export function lerDesligadas(valor) {
  if (!valor || typeof valor !== "object" || valor.v !== 1 || !Array.isArray(valor.desligadas)) return [];
  return [...new Set(valor.desligadas.filter((id) => typeof id === "string" && id && !SEMPRE_LIGADAS.includes(id)))];
}

/** `lista` sem as desligadas. */
export const janelasLigadas = (lista, desligadas) => lista.filter((j) => SEMPRE_LIGADAS.includes(j.id) || !desligadas.includes(j.id));

/**
 * O valor gravado em `CHAVE_DA_ORDEM` com `mudanca` (`ordem` e/ou `desligadas`) sobre o `atual`: um campo não pisa no outro.
 * Sem desligadas, fica a forma antiga `{ v: 1, ordem }`.
 */
export function valorDasJanelas(atual, mudanca) {
  const ordem = mudanca.ordem ?? lerOrdemDasJanelas(atual);
  const desligadas = (mudanca.desligadas ? lerDesligadas({ v: 1, desligadas: mudanca.desligadas }) : lerDesligadas(atual));
  return desligadas.length ? { v: 1, ordem, desligadas } : { v: 1, ordem };
}

/** `lista` na ordem salva: as que ela cita primeiro, nessa ordem; as outras (janela nova, plugin novo) no fim, na padrão. */
export function ordenarJanelas(lista, ordem) {
  const pos = new Map(ordem.map((id, i) => [id, i]));
  const citadas = lista.filter((j) => pos.has(j.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id));
  return [...citadas, ...lista.filter((j) => !pos.has(j.id))];
}

/** As janelas do núcleo e as dos plugins instalados (`extras`, do registro), pela posição. */
export function todasAsJanelas(extras = []) {
  const todas = [...JANELAS, ...(Array.isArray(extras) ? extras : []).filter((j) => !JANELAS.some((n) => n.id === j.id))];
  return todas.map((j, i) => ({ j, i })).sort((a, b) => a.j.posicao - b.j.posicao || a.i - b.i).map((x) => x.j);
}

/** As janelas que o `stack` `janelas` do layout tem (sem layout, todas): bloco que o layout não tem não vira aba. */
export function janelasDoLayout(arvore, lista) {
  const filhos = noDoLayout(arvore, "janelas")?.children;
  if (!Array.isArray(filhos)) return lista;
  const ids = new Set(filhos.map((f) => f?.id));
  return lista.filter((j) => ids.has(j.id));
}
