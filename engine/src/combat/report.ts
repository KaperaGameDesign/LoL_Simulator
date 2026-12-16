// Scenario result -> readable Markdown report. Times with 0.001 s precision.

import type { MarginalValue, Scenario, ScenarioResult } from './scenario.ts';

const n = (v: number, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString();
const s = (v: number) => v.toFixed(3);
const pct = (v: number) => `${n(v * 100)}%`;

export function scenarioMarkdown(sc: Scenario, r: ScenarioResult, names: { items: string[]; runes: string[] }): string {
  const L: string[] = [];
  const specs = sc.targets ?? r.targets.filter(t => !t.secondary).map(() => sc.target ?? {});
  const many = r.targets.length > 1;
  L.push(`# ${sc.name}`, '');
  const ranks = Object.entries(sc.ranks ?? {}).map(([k, v]) => `${k}${v}`).join(' ');
  L.push(`- **Champion:** ${sc.champion} lvl ${sc.level}${ranks ? `, ranks ${ranks}` : ''}`);
  L.push(`- **Items:** ${names.items.join(', ') || '—'}`);
  L.push(`- **Runes:** ${names.runes.join(', ') || '—'}`);
  const mode = sc.priority ? `naive sustained, priority ${sc.priority.join(' > ')}, ${sc.seconds ?? 30} s`
    : sc.burst !== undefined ? `naive burst, combo "${sc.burst}"` : 'custom input (timeline)';
  L.push(`- **Mode:** ${mode}`);
  L.push(`- **Game data** ${r.dataVersion}`);
  const movement = r.movement;
  L.push(`- **Movement** ${movement.mode}${movement.mode === 'kite' ? ' (' + movement.reactionMs + ' ms after windup)' : ''}, distance ${n(movement.initial)} → ${n(movement.distance)}, walked ${n(movement.walked)} units`);
  L.push(`- **Counted damage** ${sc.primaryOnly ? 'primary target' : 'all combo targets'}${r.secondTarget ? ', excluding the extra item-only dummy' : ''}`);
  specs.forEach((t, i) => {
    const name = many ? ` (${r.targets[i].name})` : '';
    L.push(`- **Target${name}:** ${t.hp ?? 1000} HP, ${t.armor ?? 0}${t.bonusArmor ? ` + ${t.bonusArmor}` : ''} armor, ${t.mr ?? 0}${t.bonusMr ? ` + ${t.bonusMr}` : ''} MR`);
  });
  L.push(`- **Stats at the end** ${Object.entries(r.stats).map(([k, v]) => `${k} ${n(v, v < 5 ? 3 : 1)}`).join(', ')}`);
  L.push('');

  if (r.pendingStart) L.push('Waiting for a playable action after Combat Start.', '');
  L.push('## Summary', '');
  const resource = r.energy ?? r.mana;
  L.push(`| Total damage | Duration | DPS | Target HP left | Killed at | ${r.energy ? 'Energy' : 'Mana'} spent / start |`, '|---|---|---|---|---|---|');
  L.push(`| **${n(r.totalDamage)}** | ${s(r.duration)} s | ${n(r.dps)} | ${n(r.targetHp.left)} / ${r.targetHp.max} | ${r.killedAt === null ? '—' : `${s(r.killedAt)} s`} | ${n(resource.spent, 0)} / ${n(resource.start, 0)} |`);
  if (many) {
    L.push('', `**All targets** ${n(r.targetDamage.all)} damage including item effects.`);
    L.push('', '| Target | Measured damage | Damage including setup | HP left |', '|---|---|---|---|');
    for (const [i, t] of r.targets.entries()) L.push(`| ${t.name} | ${n(r.targetDamage.breakdown[i].damage)} | ${n(t.damage)} | ${n(t.left)} / ${t.max} |`);
  }
  L.push('');

  L.push('## Damage by source', '');
  const marginal = new Map((r.marginal ?? []).map((m) => [m.key, m]));
  const lost = (m: MarginalValue) => `${pct(m.share)} (${n(m.delta)} ${m.metric === 'dps' ? 'DPS' : 'damage'})`;
  L.push(`| Source | Direct damage | Share |${r.marginal ? ' Lost without it |' : ''}`, `|---|---|---|${r.marginal ? '---|' : ''}`);
  for (const b of r.bySource) {
    const m = marginal.get(b.key);
    L.push(`| ${b.label} | ${n(b.damage)} | ${pct(b.share)} |${r.marginal ? ` ${m ? lost(m) : ''} |` : ''}`);
  }
  for (const m of r.marginal ?? []) {
    if (!r.bySource.some((b) => b.key === m.key)) L.push(`| ${m.label} | 0 | 0% | ${lost(m)} |`);
  }
  if (r.marginal) L.push('', '*Direct:* damage dealt by the source itself (its own hits, procs and amplifiers). *Lost without it:* the same fight without the item or rune, stats included: the share of DPS (sustained) or of total damage (burst, custom) that goes away.');
  L.push('');

  L.push('## Timeline', '');
  L.push('| t (s) | Event | Type | Raw | Damage | Target HP |', '|---|---|---|---|---|---|');
  // a proc that deals its damage at once is shown by its damage row only
  const dealtNow = new Set(r.log.filter((e) => e.damage).map((e) => `${e.t}|${e.damage!.label}`));
  for (const e of r.log) {
    if (e.kind === 'proc' && dealtNow.has(`${e.t}|${e.text}`)) continue;
    const d = e.damage;
    if (d) L.push(`| ${s(e.t)} | ${d.label}${many ? ` → ${r.targets[d.target].name}` : ''} | ${d.type} | ${n(d.raw)} | **${n(d.final)}** | ${n(d.hpAfter)} |`);
    else L.push(`| ${s(e.t)} | ${e.kind === 'note' ? `*${e.text}*` : e.text} | | | | |`);
  }
  L.push('');

  if (r.warnings.length || r.notModeled.length) {
    L.push('## Notes', '');
    for (const w of r.warnings) L.push(`- ⚠️ ${w}`);
    for (const w of r.notModeled) L.push(`- Not modeled: ${w}`);
    L.push('');
  }
  return L.join('\n');
}
