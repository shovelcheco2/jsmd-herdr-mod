// Calço do `gpui-base` (H2a): os atalhos de layout viram `div` gravados pelo calço do gpui-kit.
import { div, filhoValido, novo } from "gpui-kit";
import { tratador } from "./cx.js";

export const h_flex = () => div().flex().flex_row();
export const v_flex = () => div().flex().flex_col();
export const ScrollHandle = { new: () => ({ scroll_to_item() {} }) };

/** Texto guardado (o `InputState` do gpui-base): `digitar` faz o que o teclado faria (troca o valor e avisa "change"). */
export const InputState = {
  new: (opcoes = {}) => {
    const tratadores = {};
    const s = {
      placeholder: opcoes.placeholder,
      valor: opcoes.value ?? "",
      value: () => s.valor,
      set_value: (v) => ((s.valor = String(v)), undefined),
      replace: (v) => ((s.valor = String(v)), undefined),
      set_selected_range() {},
      on: (ev, f) => ((tratadores[ev] = tratador(f)), true),
      focus() {},
      release: () => true,
      digitar(texto, cx) {
        s.valor = texto;
        tratadores.change?.({}, cx);
      },
    };
    return s;
  },
};
/** A moldura do texto: um `div` que lembra o estado (`el.estado`). */
export const Input = {
  new: (estado) => {
    const el = div();
    el.estado = estado;
    return el;
  },
};

/** Estado do editor de código (`EditorState` do gpui-base). */
export const EditorState = {
  new: (opcoes = {}) => {
    const tratadores = {};
    let selecao = { start: 0, end: 0 };
    const s = {
      opcoes: { ...opcoes },
      valor: opcoes.value ?? "",
      liberado: false,
      focado: false,
      softWrap: Boolean(opcoes.soft_wrap),
      tabSize: opcoes.tab_size ?? 2,
      hardTabs: Boolean(opcoes.hard_tabs),
      value: () => s.valor,
      set_value: (v) => ((s.valor = String(v)), undefined),
      selected_range: () => ({ ...selecao }),
      set_selected_range: (r) => ((selecao = { start: r.start, end: r.end }), undefined),
      replace: (texto) => {
        const t = String(texto);
        s.valor = s.valor.slice(0, selecao.start) + t + s.valor.slice(selecao.end);
        const fim = selecao.start + t.length;
        selecao = { start: fim, end: fim };
        tratadores.change?.({}, undefined);
      },
      on: (ev, f) => ((tratadores[ev] = tratador(f)), true),
      set_tab_size: (n, hard = false) => {
        s.tabSize = n;
        s.hardTabs = Boolean(hard);
      },
      set_soft_wrap: (w) => {
        s.softWrap = Boolean(w);
      },
      focus: () => ((s.focado = true), undefined),
      blur: () => ((s.focado = false), undefined),
      release: () => ((s.liberado = true), true),
      digitar(texto, cx) {
        s.valor = texto;
        tratadores.change?.({}, cx);
      },
    };
    return s;
  },
};

export const Editor = {
  new: (estado) => {
    const el = div();
    el.estado = estado;
    return el;
  },
};

export const TextView = {
  markdown: (id, texto) => div().id(id).child(texto),
};

/** Lista virtual: os testes observam a primeira janela de linhas. */
export const v_virtual_list = (id, count, _height, _key, render) => div().id(id).children(render({ start: 0, end: Math.min(count, 100) }));
export const Scrollbar = { vertical: (id) => div().id(`scrollbar-${id}`) };

/** Texto de várias linhas (o `TextareaState` do gpui-base): o mesmo jeito do `InputState`, mais as linhas. */
export const TextareaState = {
  new: (opcoes = {}) => {
    const s = InputState.new(opcoes);
    s.linhas = opcoes.rows ?? 1;
    s.set_rows = (n) => ((s.linhas = n), undefined);
    s.set_auto_grow = () => undefined;
    s.set_soft_wrap = () => undefined;
    s.blur = () => undefined;
    return s;
  },
};
export const Textarea = {
  new: (estado) => {
    const el = div();
    el.estado = estado;
    return el;
  },
};

// Como na janela, o HoverCard mostra o gatilho e guarda o cartão; aqui os dois ficam como filhos para os testes acharem.
export const HoverCard = {
  new: (id) => {
    const el = novo("hover_card", id);
    el.elId = id;
    el.trigger = (c) => (el.filhos.push(filhoValido(c)), el);
    el.content = (c) => (el.filhos.push(filhoValido(c)), el);
    return el;
  },
};
