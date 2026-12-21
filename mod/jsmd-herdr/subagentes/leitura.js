// Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
import { session } from './barra.js';
import { div } from 'gpui-kit';
import { h_flex, v_flex, ScrollHandle } from 'gpui-base';
import { terminals, theme, window, exec, appHome, checking, settings } from 'herdr';
import { metadataLabel } from './tree.js';
import { followState, pauseFollow, receiveOutput, resumeFollow, canJump } from './follow.js';

export class HelperDetails {
  init(props, cx) {
    this.props = props;
    this.scroll = ScrollHandle.new();
    this.follow = followState();
    this.jumpPending = false;
    this.output = null;
    this.error = null;
    this.busy = false;
    if (checking()) return;
    this.due = true;
    cx.timer.every(3000, cx => { this.due = true; cx.notify(); });
  }
  refresh(cx) {
    if (checking() || this.busy || !this.due || !window()?.visible) return;
    this.due = false;
    const terminal = terminals().find(t => t.address === this.props.address);
    if (!terminal || terminal.address.includes('/')) {
      this.error = 'Sessão encerrada.';
      cx.notify(); return;
    }
    this.busy = true;
    const input = session(terminal);
    cx.spawn(async cx => {
      try {
        const result = await exec('python3', ['-B', appHome() + '/mods/jsmd-herdr/subagentes/details.py', JSON.stringify(input), this.props.recordId, this.props.source], { timeout: 10000 });
        if (result.code !== 0) throw new Error('Não foi possível ler a saída.');
        const output = JSON.parse(result.stdout);
        if (!output || typeof output !== 'object') throw new Error('Saída inválida.');
        if (!(output.error && this.output?.text) && receiveOutput(this.follow, this.output, output)) {
          this.output = output;
          if (output.text) this.scheduleJump(cx);
        }
        this.error = output.error ?? null;
      } catch (error) { this.error = error instanceof Error ? error.message : 'Não foi possível ler a saída.'; }
      finally { this.busy = false; cx.notify(); }
    });
  }
  scheduleJump(cx) {
    const revision = this.follow.revision;
    cx.timer.after(100, cx => { // varredura: espera única pelo layout do texto
      if (!canJump(this.follow, revision)) return;
      this.jumpPending = true; cx.notify();
    });
  }
  pause(cx) {
    if (!this.follow.following && !this.jumpPending) return;
    pauseFollow(this.follow);
    this.jumpPending = false;
    cx.notify();
  }
  latest(cx) {
    const pending = resumeFollow(this.follow);
    if (pending) this.output = pending;
    this.scheduleJump(cx);
    cx.notify();
  }
  close() {
    this.scroll.release();
  }
  line(item, t, index) {
    const tool = item.kind === 'tool';
    const task = item.label === 'Task';
    const output = item.kind === 'output';
    const error = item.kind === 'error';
    const symbol = task ? '›' : tool ? '●' : output ? '└' : error ? '!' : '•';
    const color = error ? t.ansi1 : tool ? t.ansi2 : task ? t.ansi6 : t.muted;
    const text = tool ? [item.label.replace(/^Tool · /, ''), item.text].filter(Boolean).join('  ') : item.text;
    return h_flex().id('output-' + index).w_full().flex_none().items_start()
      .on_mouse_down('right', (_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(text); })
      .pt(output ? 0 : 10).pl(output ? 16 : 0)
      .child(div().w(20).flex_none().text_color(color).child(symbol))
      .child(div().flex_1().min_w(0).text_color(error ? t.ansi1 : output ? t.muted : t.foreground).child(text));
  }
  render(cx) {
    this.refresh(cx);
    const t = theme();
    const cfg = settings();
    const size = cfg.font_size || 14;
    const terminal = terminals().find(item => item.address === this.props.address);
    const record = terminal?.records?.[this.props.recordId];
    const status = record?.state ?? this.output?.status;
    const blocks = this.output?.blocks ?? [];
    const body = this.output?.text;
    const rows = blocks.length ? blocks.map((item, i) => this.line(item, t, i)) :
      [div().w_full().flex_none().child(body || this.error || (this.output ? 'Aguardando saída…' : 'Carregando…'))];
    if (this.jumpPending) {
      this.scroll.scroll_to_item(rows.length);
      this.jumpPending = false;
    }
    return v_flex().size_full().min_h(0).min_w(0).font_family(cfg.font_family || cfg.font || 'JetBrains Mono')
      .text_size(size).line_height(1.3 * (cfg.terminal_line_height || 1)).text_color(t.foreground)
      .child(v_flex().id('helper-output-scroll').flex_1().min_h(0).w_full().px(14).py(10).overflow_y_scrollbar().track_scroll(this.scroll)
        .on_scroll_wheel((_event, cx) => {
          this.pause(cx);
          cx.timer.after(80, cx => { // varredura: espera única pelo deslocamento da roda
            const s = this.scroll;
            if (!this.follow.following && s.offset().y + s.viewport_size().height >= s.content_size().height - 2) this.latest(cx);
          });
        })
        .children(rows).child(div().h(1).flex_none()))
      .child(h_flex().h(28).px(14).gap(14).flex_none().items_center()
        .child(div().flex_none().text_color(t.ansi3).child(metadataLabel(this.props) || 'Subagente'))
        .child(div().flex_1().min_w(0).truncate().child(this.props.title))
        .when(Boolean(status), el => el.child(div().text_color(t[status] ?? t.muted).child(({working:'Em andamento',done:'Concluído',idle:'Ocioso',blocked:'Aguardando'})[status] || '')))
        .when(!this.follow.following, el => el.child(div().id('latest').cursor_pointer().text_color(t.accent)
          .on_click((_e, cx) => this.latest(cx)).child(this.follow.pending ? '↓ Nova saída' : '↓ Ir ao fim')))
        .child(div().text_color(t.muted).tooltip(this.error || 'Clique com o botão direito em uma mensagem para copiar').child(this.error ? 'Leitura indisponível' : 'Somente leitura')));
  }
}
