// Adaptação de Agents View para o jsmd-herdr. Apache-2.0, ver licencas/agents-view-NOTICE.
// Reading a bounded live tail must never replace the document under the reader.
export const followState = () => ({ following: true, revision: 0, pending: null });
export function pauseFollow(state) {
  state.following = false;
  state.revision += 1;
}
export function receiveOutput(state, current, next) {
  if (JSON.stringify(current) === JSON.stringify(next)) { state.pending = null; return false; }
  if (!state.following) { state.pending = next; return false; }
  state.pending = null;
  return true;
}
export function resumeFollow(state) {
  const pending = state.pending;
  state.following = true;
  state.revision += 1;
  state.pending = null;
  return pending;
}
export const canJump = (state, revision) => state.following && state.revision === revision;
