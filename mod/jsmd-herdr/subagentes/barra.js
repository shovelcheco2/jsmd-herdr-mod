// Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
import { criarPeriodico } from '../lib/periodico.js';
import { div, svg } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { window, checking, exec, appHome, run, panes, spaces } from 'herdr';
import { metadataLabel, urgency } from './tree.js';

const ICONS = 'mods/workspace-chrome/';
function mark(t, status) {
  const slot = h_flex().w(14).h(18).flex_none().items_center().justify_center();
  if (status === 'working') return slot.tooltip('Trabalhando').child(svg(ICONS + 'spinner.svg').size(12).text_color(t.working).spin(900));
  const dot = div().size(6).rounded_full();
  return slot.tooltip(status === 'blocked' ? 'Aguardando' : status === 'done' ? 'Concluído' : status === 'idle' ? 'Ocioso' : 'Sem estado')
    .child(status === 'idle' ? dot.border(1.3).border_color(t.idle ?? t.dim) : dot.bg(t[status] ?? t.dim));
}
function app(t) {
  return t.report?.app || t.status?.app || t.program?.key;
}

export function session(t) {
  const args = argv => (argv ?? []).filter((a, i) => {
    const flags = ['--resume', 'resume', '--model', '-m', '--effort'];
    return flags.includes(a) || flags.includes(argv[i - 1]) || /^(--resume|--model|--effort|CLAUDE_CONFIG_DIR)=/.test(a);
  });
  const fg = t.foreground ?? {};
  const records = Object.fromEntries(Object.entries(t.records ?? {}).map(([id, r]) => [id, { state: r.state, title: r.title }]));
  return { address: t.address, title: t.title?.replace(/^[\u2800-\u28ff]\s*/, ''), cwd: t.cwd, status: { app: app(t) },
    argv: args(t.argv), foreground: { pid: fg.pid, cwd: fg.cwd, argv: args(fg.argv) }, records };
}

export class Subagentes {
  constructor() {
    this.folds = {};
    this.leitura = criarPeriodico({ intervaloMs: 5000, ler: async () => {
      const snapshot = this.snapshot;
      const result = await exec('python3', ['-B', appHome() + '/mods/jsmd-herdr/subagentes/discover.py', JSON.stringify(snapshot)], { timeout: 12000 });
      if (result.code !== 0) throw new Error('Não foi possível consultar as sessões locais.');
      return { snapshot, data: JSON.parse(result.stdout) };
    } });
  }
  metadata(terms, cx) {
    if (checking()) return {};
    this.snapshot = terms.filter(t => t.state === 'live' && !t.address.includes('/') &&
      ((app(t) === 'codex' && ['working', 'blocked'].includes(t.status?.state ?? t.status)) || Object.keys(t.records ?? {}).length)).map(session);
    if (!this.snapshot.length) return {};
    if (!this.armada) { this.leitura.armar(cx); this.armada = true; }
    this.leitura.noRender(cx, window()?.visible);
    const value = this.leitura.valor;
    if (!value || this.leitura.erro) return {};
    const current = new Map(this.snapshot.map(t => [t.address, t]));
    return Object.fromEntries(value.snapshot.filter(t => {
      const now = current.get(t.address);
      return now && now.foreground?.pid === t.foreground?.pid && now.title === t.title;
    }).map(t => [t.address, value.data[t.address] ?? {}]));
  }
  toggle(id, cx) {
    this.folds[id] = !this.folds[id];
    cx.notify();
  }
  row(node, depth, recuo, t, space) {
    const hasChildren = node.children.length > 0;
    const folded = this.folds[node.id] && !node.children.some(child => urgency(child) === 4);
    const meta = metadataLabel(node) || (node.kind === 'shell' ? 'Shell' : '');
    const label = node.title || node.address;
    const name = label + ' · ' + node.recordId.slice(-8);
    const reader = () => {
      const owner = spaces().find(item => item.id === space);
      const tab = owner?.tabs.find(item => item.name === name);
      const pane = tab && panes().find(p => p.tab === tab.id && p.mod === 'jsmd-herdr');
      return { pane, active: pane && owner.active && tab.active };
    };
    const on = reader().active;
    const focus = cx => {
      const { pane } = reader();
      if (pane) {
        run('pane.focus', { pane: pane.pane });
        return;
      }
      run('tab.new', { space, name, mod: 'jsmd-herdr',
        props: { helper: true, address: node.address, recordId: node.recordId, source: node.source ?? 'claude',
          title: label, model: node.model, effort: node.effort } });
      cx.timer.after(1000, () => {
        const created = reader().pane;
        if (created && !created.name) run('pane.rename', { pane: created.pane, name: label });
      });
    };
    const altura = meta ? 35 : 26;
    const row = h_flex().id(`agent-tree-${node.id}`).h(altura).pl(recuo + 2).pr(4).gap(6).rounded(6).flex_none().items_center().cursor_pointer()
      .when(Boolean(on), el => el.bg(t.selected)).hover(s => s.bg(t.hover)).on_click((_e, cx) => { focus(cx); cx.notify(); })
      .tooltip([label, meta, node.agent?.space_name, node.address, 'Acompanhar saída'].filter(Boolean).join(' · '));
    if (depth) row.child(h_flex().w(Math.min(depth, 4) * 16 - 8).h(altura).flex_none().justify_end()
      .child(div().w(8).h(Math.ceil(altura / 2)).border_l(1).border_b(1).border_color(t.border)));
    if (hasChildren) row.child(h_flex().id(`fold-${node.id}`).w(12).h(24).flex_none().items_center().justify_center().text_color(t.dim)
      .when(hasChildren, el => el.tooltip(folded ? 'Expandir' : 'Recolher').hover(s => s.text_color(t.foreground))
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(node.id, cx); })
        .child(svg(ICONS + `chevron-${folded ? 'right' : 'down'}.svg`).size(12))));
    if (!hasChildren) row.child(svg(ICONS + (node.kind === 'shell' ? 'terminal.svg' : 'layers.svg')).size(12).flex_none().text_color(t.dim));
    row.child(v_flex().flex_1().min_w(0).justify_center().line_height(1.2)
      .child(div().w_full().truncate().text_size(12).font_medium().text_color(on ? t.accent : node.status === 'idle' ? t.muted : t.foreground).child(label))
      .when(Boolean(meta), el => el.child(div().w_full().truncate().text_size(11).text_color(t.muted).child(metadataLabel({ model: node.model }) || meta))));
    row.child(mark(t, node.status));
    return [row, ...(folded ? [] : node.children.flatMap(child => this.row(child, depth + 1, recuo, t, space)))];
  }
}
