import { rpcAllowed, PREVIEW_READ_RPCS } from '../../src/config/preview';

test('private preview: only read-only RPCs go out; normal builds send everything', () => {
  for (const w of ['lb_submit', 'lb_profile', 'lb_claim_name', 'lb_wealth_seed', 'lb_run_start', 'lb_run_submit', 'lb_match_credit', 'lb_challenge_claim', 'lb_save_publish', 'road_log', 'pl_checkin', 'push_subscribe', 'showdown_register', 'showdown_create', 'showdown_answer']) {
    expect(rpcAllowed(w, true)).toBe(false);
    expect(rpcAllowed(w, false)).toBe(true);
  }
  for (const r of ['lb_board', 'lb_wealth_board', 'lb_percentile', 'lb_check_name', 'lb_whoami']) expect(rpcAllowed(r, true)).toBe(true);
  expect([...PREVIEW_READ_RPCS].some((f) => /submit|profile|claim|seed|credit|publish|log|checkin|register|create|answer/.test(f))).toBe(false);
});
