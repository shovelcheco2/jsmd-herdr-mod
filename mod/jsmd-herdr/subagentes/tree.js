// Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
export const rank = { blocked: 4, error: 4, done: 3, working: 2, idle: 1 };
export const state = value => value === 'error' ? 'blocked' : value ?? null;
export function modelLabel(value) {
  if (!value) return '';
  return value.replace(/^claude-/, '').replace(/-(\d)(?:-(\d))?(?=-|$)/, (_, a, b) => ` ${a}${b ? `.${b}` : ''}`)
    .replace(/-\d{8}$/, '').replace(/^gpt[- ]/i, 'GPT-').replace(/-(sol|astra|terra|luna)$/i, ' $1').replace(/\b(opus|sonnet|haiku|sol|astra|terra|luna)\b/gi, s => s[0].toUpperCase() + s.slice(1));
}
export const metadataLabel = node => [modelLabel(node.model), node.effort].filter(Boolean).join(' · ');
export const countNodes = nodes => nodes.reduce((sum, node) => sum + 1 + countNodes(node.children), 0);
export const urgency = node => Math.max(rank[node.status] ?? 0, ...node.children.map(urgency));
export function assemble(agentList, terminalList, discovered = {}) {
  const byAddress = new Map(terminalList.filter(t => t.state === 'live' && !t.address.includes('/')).map(t => [t.address, t]));
  return agentList.map(({ address }) => {
    const terminal = byAddress.get(address);
    const meta = discovered[address] ?? {};
    const node = { address, children: [] };
    const extras = new Map((meta.children ?? []).map(child => [child.id, child]));
    const records = terminal?.records ?? {};
    const internal = new Map();
    for (const [id, record] of Object.entries(records)) {
      const info = extras.get(id) ?? {};
      internal.set(id, { ...info, id: `${address}:${id}`, recordId: id, address, kind: info.kind ?? 'agent',
        title: info.title || record.title || id, status: state(record.state), children: [] });
    }
    // Codex children have no OSC record; discovery supplies their explicit lifecycle.
    for (const [id, info] of extras) {
      if (!internal.has(id) && info.source === 'codex') internal.set(id, { ...info, id: `${address}:${id}`, recordId: id, address, children: [] });
    }
    for (const child of internal.values()) {
      let cursor = child.parentId;
      const seen = new Set([child.recordId]);
      let cyclic = false;
      while (cursor && internal.has(cursor)) {
        if (seen.has(cursor)) { cyclic = true; break; }
        seen.add(cursor); cursor = internal.get(cursor).parentId;
      }
      const parent = !cyclic && child.parentId ? internal.get(child.parentId) : null;
      (parent ? parent.children : node.children).push(child);
    }
    return node;
  });
}

export function ativos(nodes) {
  return nodes.flatMap(node => {
    const children = ativos(node.children);
    return node.status === 'working' || children.length ? [{ ...node, children }] : [];
  });
}

export const estados = nodes => nodes.flatMap(node => [node.status, ...estados(node.children)]);
