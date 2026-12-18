// Calço do `gpui-kit` para testar mods no Vitest (H2a). Ideia do cockpit (quaresc/cockpit, testes com os módulos do
// herdr trocados), sem código copiado. Cada elemento grava a árvore: estilos chamados, filhos, id e tratadores. O teste
// lê com `textos`, `achar` e `clicar`. Não desenha nada nem confere nomes de método: isso é do `herdr-app check`, que
// roda nos mesmos mods com o gpui-kit de verdade.
// Os nomes de acessibilidade que o gpui-kit aceita (quickjs/mod.rs, `unknown element method`): o resto quebra o
// render na janela e o `herdr-app check` não pega (ele não desenha todo papel do mod).
import { tratador } from "./cx.js";

const ARIA = new Set(["aria_selected", "aria_active_descendant", "aria_level"]);
// Os papéis do tipo `Role` do gpui-kit.d.ts (~/.config/herdr-app); um papel fora da lista também quebra o render.
const PAPEIS = new Set(["abbr", "alert", "alert_dialog", "application", "article", "audio", "banner", "blockquote", "button", "canvas", "caption", "caret", "cell", "check_box", "code", "color_well", "column_header", "combo_box", "comment", "complementary", "content_deletion", "content_info", "content_insertion", "date_input", "date_time_input", "default_button", "definition", "description_list", "details", "dialog", "disclosure_triangle", "doc_abstract", "doc_acknowledgements", "doc_afterword", "doc_appendix", "doc_back_link", "doc_biblio_entry", "doc_biblio_ref", "doc_bibliography", "doc_chapter", "doc_colophon", "doc_conclusion", "doc_cover", "doc_credit", "doc_credits", "doc_dedication", "doc_endnote", "doc_endnotes", "doc_epigraph", "doc_epilogue", "doc_errata", "doc_example", "doc_footnote", "doc_foreword", "doc_gloss_ref", "doc_glossary", "doc_index", "doc_introduction", "doc_note_ref", "doc_notice", "doc_page_break", "doc_page_footer", "doc_page_header", "doc_page_list", "doc_part", "doc_preface", "doc_prologue", "doc_pullquote", "doc_qna", "doc_subtitle", "doc_tip", "doc_toc", "document", "editable_combo_box", "email_input", "embedded_object", "emphasis", "feed", "figure", "figure_caption", "footer", "form", "graphics_document", "graphics_object", "graphics_symbol", "grid", "grid_cell", "group", "header", "heading", "iframe", "iframe_presentational", "image", "ime_candidate", "keyboard", "label", "layout_table", "layout_table_cell", "layout_table_row", "legend", "line_break", "link", "list", "list_box", "list_box_option", "list_grid", "list_item", "list_marker", "log", "main", "mark", "marquee", "math", "menu", "menu_bar", "menu_item", "menu_item_check_box", "menu_item_radio", "menu_list_option", "menu_list_popup", "meter", "month_input", "multiline_text_input", "navigation", "note", "number_input", "pane", "paragraph", "password_input", "pdf_actionable_highlight", "pdf_root", "phone_number_input", "plugin_object", "progress_indicator", "radio_button", "radio_group", "region", "root_web_area", "row", "row_group", "row_header", "ruby", "ruby_annotation", "scroll_bar", "scroll_view", "search", "search_input", "section", "section_footer", "section_header", "slider", "spin_button", "splitter", "status", "strong", "suggestion", "svg_root", "switch", "tab", "tab_list", "tab_panel", "table", "term", "terminal", "text_input", "text_run", "time", "time_input", "timer", "title_bar", "toolbar", "tooltip", "tree", "tree_grid", "tree_item", "unknown", "url_input", "video", "web_view", "week_input", "window"]);
const TRATADORES = new Set(["on_click", "on_mouse_down", "on_mouse_up", "on_mouse_move", "on_key_down", "on_key_up", "on_modifiers_changed", "on_scroll_wheel", "on_hover", "on_size_change", "on_drop", "on_change"]);

export class Elemento {
  constructor(tipo, arg) {
    this.tipo = tipo;
    this.arg = arg;
    this.filhos = [];
    this.estilos = [];
    this.tratadores = {};
    this.elId = undefined;
  }
}

function filhoValido(c) {
  if (typeof c === "string" || (c && typeof c === "object" && c[ELEMENTO])) return c;
  throw new TypeError(`child(value) expects an element, a string, or an entity from cx.new(Class, props) (recebeu ${c === null ? "null" : typeof c}). Correção: filho condicional com .when(cond, (el) => el.child(...)); número vira String(n)`);
}
const ELEMENTO = Symbol("elemento");

function novo(tipo, arg) {
  const el = new Elemento(tipo, arg);
  el[ELEMENTO] = true;
  const p = new Proxy(el, {
    get(alvo, nome) {
      if (nome in alvo) return alvo[nome];
      if (typeof nome !== "string" || nome === "then") return undefined;
      // Como o herdr-app (medido na M1): filho tem de ser elemento ou texto; null, false ou número derrubam a vista.
      if (nome === "child") return (c) => (alvo.filhos.push(filhoValido(c)), p);
      if (nome === "children") return (cs) => (alvo.filhos.push(...[...(cs ?? [])].map(filhoValido)), p);
      if (nome === "when") return (cond, f, senao) => (cond ? f(p) : senao ? senao(p) : p);
      if (nome === "id") return (id) => ((alvo.elId = id), p);
      if (nome === "hover") return (f) => (alvo.estilos.push(["hover", f]), p);
      if (nome.startsWith("aria_") && !ARIA.has(nome)) throw new TypeError(`unknown element method \`${nome}\``);
      if (nome === "role") return (r) => {
        if (!PAPEIS.has(r)) throw new TypeError(`unknown role \`${r}\``);
        alvo.estilos.push(["role", r]);
        return p;
      };
      if (TRATADORES.has(nome))
        return (...args) => {
          // O tratador recebe um `cx` que só vale durante a chamada (como na janela): ver cx.js.
          const fn = tratador(args.at(-1));
          const chave = nome === "on_mouse_down" && typeof args[0] === "string" ? `on_mouse_down_${args[0]}` : nome;
          alvo.tratadores[chave] = fn;
          alvo.tratadores[nome] = fn;
          alvo.estilos.push([nome, ...args.slice(0, -1)]);
          return p;
        };
      // Os outros `on_*` (on_item_click, on_action, on_confirm...) também recebem o `cx` da chamada.
      if (nome.startsWith("on_")) return (...args) => (alvo.estilos.push([nome, ...args.map((a) => (typeof a === "function" ? tratador(a) : a))]), p);
      return (...args) => (alvo.estilos.push([nome, ...args]), p);
    },
  });
  return p;
}

export const div = () => novo("div");
export { filhoValido, novo };
export const svg = (caminho) => novo("svg", caminho);
export const image = (caminho) => novo("image", caminho);
export const list = (...a) => novo("list", a);
export const uniform_list = (...a) => novo("uniform_list", a);

export class View {}

// --- para os testes ---

const elementos = (el) => (el instanceof Elemento ? [el, ...el.filhos.flatMap(elementos)] : []);

/** Todo texto da árvore, na ordem. */
export function textos(el) {
  if (el == null) return [];
  if (typeof el === "string" || typeof el === "number") return [String(el)];
  if (!(el instanceof Elemento)) return [];
  return el.filhos.flatMap(textos);
}

export const texto = (el) => textos(el).join(" ");

export function achar(el, id) {
  const r = elementos(el).find((e) => e.elId === id);
  if (!r) throw new Error(`nenhum elemento com id ${id}`);
  return r;
}

/** Último valor passado a um estilo (`bg`, `text_color`...) num elemento; undefined se não chamou. */
export function estilo(el, nome) {
  const e = [...el.estilos].reverse().find(([n]) => n === nome);
  return e ? (e.length > 2 ? e.slice(1) : e[1]) : undefined;
}

/** Os elementos cujo texto direto contém `t`. */
export function comTexto(el, t) {
  return elementos(el).filter((e) => e.filhos.some((f) => typeof f === "string" && f.includes(t)));
}

export function clicar(el, id, cx, evento = {}) {
  const alvo = achar(el, id);
  if (!alvo.tratadores.on_click) throw new Error(`${id} não tem on_click`);
  return alvo.tratadores.on_click(evento, cx);
}

export function clicarDireito(el, id, cx, evento = {}) {
  const alvo = achar(el, id);
  const fn = alvo.tratadores.on_mouse_down_right ?? alvo.tratadores.on_mouse_down;
  if (!fn) throw new Error(`${id} não tem clique direito`);
  return fn(evento, cx);
}

/** Aperta o botão do mouse sobre o elemento (`on_mouse_down` do botão dado). */
export function apertar(el, id, cx, botao = "left", evento = {}) {
  const alvo = achar(el, id);
  const fn = alvo.tratadores[`on_mouse_down_${botao}`];
  if (!fn) throw new Error(`${id} não tem on_mouse_down(${botao})`);
  return fn({ button: botao, ...evento }, cx);
}

/** O ponteiro passa pelo elemento (`on_mouse_move`). */
export function passar(el, id, cx, evento = {}) {
  const alvo = achar(el, id);
  if (!alvo.tratadores.on_mouse_move) throw new Error(`${id} não tem on_mouse_move`);
  return alvo.tratadores.on_mouse_move(evento, cx);
}

/** Solta o botão esquerdo sobre o elemento (`on_mouse_up`). */
export function soltar(el, id, cx, evento = {}) {
  const alvo = achar(el, id);
  if (!alvo.tratadores.on_mouse_up) throw new Error(`${id} não tem on_mouse_up`);
  return alvo.tratadores.on_mouse_up({ button: "left", ...evento }, cx);
}

/** O ponteiro sai do elemento (`on_hover(false)`). */
export function sair(el, id, cx) {
  const alvo = achar(el, id);
  if (!alvo.tratadores.on_hover) throw new Error(`${id} não tem on_hover`);
  return alvo.tratadores.on_hover(false, cx);
}

/** O ponteiro entra no elemento (`on_hover(true)`). */
export function entrar(el, id, cx) {
  const alvo = achar(el, id);
  if (!alvo.tratadores.on_hover) throw new Error(`${id} não tem on_hover`);
  return alvo.tratadores.on_hover(true, cx);
}

/** Todo elemento da árvore, na ordem (para o teste andar a árvore inteira). */
export const todos = (el) => elementos(el);
