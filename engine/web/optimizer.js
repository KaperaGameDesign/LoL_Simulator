import { presets } from '/src/target-presets.ts';
import { data, itemIds, poolControls, regularRows, runeIds, shardRows, sourceIcon, sourceName, styleOf } from './model.js';
import { openPicker } from './picker.js';
import { esc } from './tooltip.js';
import { ROWS, PCT } from './sheet.js';
import { finalists, overallScore, compare, matchesBuild, poolInputs, searchPlan } from './search.js';

const count = n => Math.round(n).toLocaleString('en-US');
const toggle = (set, id) => set.has(id) ? set.delete(id) : set.add(id);
const icon = key => `<img src="${sourceIcon(key)}" alt="${esc(sourceName(key))}" title="${esc(sourceName(key))}">`;
const capacity = Math.max(1, navigator.hardwareConcurrency || 4);
const runePool = cfg => new Set(Object.values(cfg.rows).flatMap(row => [...row]));
function resetOverrides(cfg, kind) {
  for (const key of Object.keys(cfg.overrides)) if (key.startsWith(kind + ':')) delete cfg.overrides[key];
}

const limit = 100000, pageSize = 25;
const columns = ROWS.map(([key]) => [key, PCT.has(key) ? 100 : 1]);
function statLabel(i) {
  const [key, label] = ROWS[i];
  return label.replace('…', 'Haste') + (PCT.has(key) && !label.includes('%') ? ' %' : '');
}

export function optimizer(root, apply, setOption) {
  let state, index = 0, signature, plan, job, top = [];
  let saved = [], filtered = [], bounds = [], page = 0, valid = 0;
  const reasons = new Map();
  let threads = Math.max(1, capacity - 2), goal = 'auto';
  const configs = [{targets:new Set()}, {targets:new Set()}];
  let maxima = [];
  const selected = () => [...configs[index].targets];
  const targets = () => selected().length ? selected() :
    Object.hasOwn(presets,state.target.preset) ? [state.target.preset] : [];
  const vary = () => targets().length > 0 && configs[index].vary !== false;
  let refining = false;
  const get = id => root.querySelector('#opt-' + id);
  const metric = () => goal === 'auto' ? (state.mode === 'sustained' ? 'dps' : 'damage') : goal;
  const labels = { dps: 'Primary DPS', damage: 'Primary damage', duel: 'Duel score', protection: 'Ally heals + shields' };

  function sync(s) {
    state = s;
    const c = s.cols[index];
    const key = JSON.stringify({ ...s, cols: [c] });
    if (signature === key) return;
    signature = key;
    const cfg = configs[index];
    const context = [c.champion, c.role, c.quest].join('/');
    if (cfg.context !== context) {
      const first = itemIds(c).findIndex(id => !id);
      Object.assign(cfg, { context, pool: new Set(), slots: new Set(first < 0 ? [] : [first]), overrides: {} });
    }
    const trees = [c.primary, c.secondary].join('/');
    if (cfg.trees !== trees) {
      resetOverrides(cfg, 'rune');
      Object.assign(cfg, { trees, rows: {} });
    }
    render();
  }

  function poolSettings(col, cfg, kind) {
    const controls = poolControls(col, kind === 'item' ? cfg.pool : runePool(cfg), kind);
    if (!controls.length) return '';
    return `<div id="opt-${kind}-settings"><div class="row"><b>${kind === 'item' ? 'Item' : 'Rune'} settings</b>
      <button class="link" data-defaults="${kind}">Reset to build defaults</button></div>
      ${controls.map(({source, sourceName, control, max, initial, upgrade}) => {
        const value = cfg.overrides[source]?.[control.id] ?? initial;
        const attrs = `data-source="${source}" data-control="${control.id}"`;
        const name = esc(sourceName + ' · ' + control.label);
        const cap = upgrade ? max - 1 : max;
        const full = Number.isFinite(cap) && !upgrade && control.type === 'number' && control.id !== 'missing';
        return `<div class="row">${icon(source)}<label>${name}
          ${control.type === 'toggle' ? `<input type="checkbox" ${attrs} ${value?'checked':''}>` :
          `<input type="number" min="0" step="${kind === 'rune' ? 1 : 'any'}" ${Number.isFinite(cap)?'max="'+cap+'"':''} ${attrs} value="${Math.min(value,cap)}">${Number.isFinite(cap)?' / '+cap:''}`}</label>
          ${full ? `<label><input type="checkbox" aria-label="${esc(sourceName)} fully stacked" data-full ${attrs} ${value>=cap?'checked':''}> Fully stacked</label>` : ''}
          ${upgrade ? `<span class="muted small">For full stacks, add ${esc(data.items[upgrade].name)} instead.</span>` : ''}
        </div>`;
      }).join('')}</div>`;
  }

  function render() {
    stop();
    refining = false;
    top = []; saved = []; filtered = [];
    const c = state.cols[index], { pool, slots, rows } = configs[index];
    plan = searchPlan(c, [...slots], pool, rows);
    const primary = styleOf(c.primary), secondary = styleOf(c.secondary);
    const group = (title, prefix, list, selected) => `<div><b>${title}</b>${list.map((row, i) => {
      const key = prefix + i;
      return `<div class="row">${row.perks.map(id => {
        const fixed = !rows[key]?.size && selected(i) === id;
        return `<button data-row="${key}" data-id="${id}" data-tip="rune:${id}" data-tipcol="${index}" aria-pressed="${!!rows[key]?.has(id)}" class="${fixed ? 'fixed' : ''}">${icon('rune:' + id)}</button>`;
      }).join('')}</div>`;
    }).join('')}</div>`;
    const reason = !c.champion ? 'Choose a champion above.' :
      state.mode === 'custom' && !c.rotation.length ? 'Add actions to the custom rotation.' :
      slots.size > pool.size ? 'Add at least ' + slots.size + (slots.size === 1 ? ' item.' : ' items or select fewer slots.') :
      pool.size && !slots.size ? 'Select the slots to replace.' :
      !slots.size && !Object.values(rows).some(r => r.size) ? 'Choose items or runes to test.' :
      !Number.isSafeInteger(plan.total) ? 'Reduce the pool size.' : '';
    root.innerHTML = `
      <div class="row"><h2>Build optimizer</h2>
      <select aria-label="Build to optimize" id="opt-col">${state.cols.map((v,i)=>`<option value="${i}" ${i===index?'selected':''}>${i?'B':'A'} · ${esc(v.champion || 'Empty')}</option>`).join('')}</select>
      <b>${esc(state.mode)}${state.mode === 'sustained' ? ' · ' + state.seconds + ' s' : ''}</b>
      <span class="muted">Target · ${selected().join(' + ') || (Object.hasOwn(presets,state.target.preset) ? state.target.preset : `${state.target.hp} HP / ${state.target.armor} armor / ${state.target.mr} MR`)}</span>
      <label class="small" title="Every item active in the build is used as soon as it is ready and in range, without being in the rotation. An active you add to a Custom rotation yourself is used only there."><input type="checkbox" id="opt-actives" ${state.autoActives !== false ? 'checked' : ''} ${job ? 'disabled' : ''}> Use item actives</label></div>
      <fieldset id="opt-options">
        <details ${selected().length?'open':''}><summary>Override target · ${selected().length || 'Use main dummy'}</summary>
          <div class="row">${Object.entries(presets).map(([name,names])=>`<label class="small" title="${names.join(', ')}"><input type="checkbox" data-preset="${name}" ${configs[index].targets.has(name)?'checked':''}> ${name}</label>`).join('')}</div>
          <p class="small muted">Matches each candidate’s level and finished items, including boots. Clear all to use the main dummy.
          Overall is the geometric mean of scores relative to the best build per target before filters. Damage uses fraction dealt, then DPS for kills.</p>
        </details>
        ${targets().length ? `<label class="small"><input type="checkbox" id="opt-vary" ${vary()?'checked':''}> Account for target stat variation</label>
        <span class="small muted">21 weighted HP, armor and MR combinations per preset. Retests the top 3,000 builds plus the best 100 per preset.</span>` : ''}
        <div class="small muted">Ranking DPS excludes overkill.</div>
        <div class="opt-grid">
        <div><b>Slots to replace · ${slots.size}</b>
          <div class="row">${itemIds(c).map((id,i)=>`<button data-slot="${i}" aria-label="Replace slot ${i+1}" aria-pressed="${slots.has(i)}">${id ? icon('item:'+id) : i===6?'Boots':i+1}</button>`).join('')}</div>
          <div class="small muted">Unselected slots stay fixed. Deselect all for runes only.</div>
          <div class="row"><b>Item pool · ${pool.size}</b><button id="opt-add">+ Add items</button><button class="link" id="opt-clear">Clear</button></div>
          <div class="row">${[...pool].map(id=>`<button data-remove="${id}" data-tip="item:${id}" data-tipcol="${index}" aria-label="Remove ${esc(data.items[id].name)}">${icon('item:'+id)}</button>`).join('')}</div>
          ${poolSettings(c, configs[index], 'item')}
        </div>
        <div><div class="row"><b>Rune pool · ${count(plan.pages)} ${plan.pages===1?'page':'pages'}</b><button class="link" id="opt-reset">Reset</button></div>
          <div class="opt-trees">
          ${group(primary.name,'p',[primary.slots[0],...regularRows(primary)],i=>c.perks[i])}
          ${group(secondary.name,'s',regularRows(secondary),i=>c.secondaryPerks.find(x=>x.row===i)?.id)}
          ${group('Shards','h',shardRows(),i=>c.shards[i])}</div>
          <div class="small muted">Blue = fixed. Gold = test each selection in that row. Three secondary rows try every pair.</div>
          ${poolSettings(c, configs[index], 'rune')}
        </div></div>
        <div class="row"><label>Rank by <select id="opt-goal">${Object.entries({auto:'Mode default · '+labels[goal==='auto'?metric():state.mode==='sustained'?'dps':'damage'],...labels}).map(([id,label])=>`<option value="${id}" ${goal===id?'selected':''}>${label}</option>`).join('')}</select></label>
        <label>Workers <input type="number" id="opt-workers" min="1" max="${capacity}" value="${threads}"> / ${capacity}</label>
        <button id="opt-start" ${reason?'disabled':''}>Optimize · ${count(plan.total)} combinations</button>
        <span class="muted">${reason}</span></div>
        ${metric()==='damage' && !vary() ? `<div class="small muted">Builds that kill the target rank first, by DPS up to the kill: damage counted up to a kill grows with the time it takes. Builds without a kill rank by damage.</div>` : ''}
        ${goal==='duel' ? `<div class="small muted">1v1 · 50% physical / 50% magic before resistances · ${state.mode==='sustained' ? 'Until kill or '+state.seconds+' s' : 'Full rotation including preparation'}</div>
        <div class="small muted">Duel score = max incoming DPS survived × fraction of enemy HP and shield removed. Each build is tested at increasing damage levels.</div>` : ''}
      </fieldset>
      <div class="row"><progress id="opt-bar" max="${plan.total || 1}" value="0" aria-label="Combinations checked"></progress><button id="opt-stop" hidden>Stop</button></div>
      <div id="opt-status" role="status" class="muted small">Ready · Combinations include conflicts, which are skipped.</div>
      <div id="opt-reasons"></div><div id="opt-filters"></div><div id="opt-results"></div>`;
  }

  function stop(message) {
    if (!job) return;
    clearTimeout(job.timer);
    for (const w of job.workers) w.terminate();
    job = null;
    get('options').disabled = false;
    get('stop').hidden = true;
    if (message) get('status').textContent = message;
  }

  function finish() {
    const ordered = [...reasons].sort((a,b) => b[1]-a[1]);
    get('reasons').innerHTML = ordered.length ? `<details><summary>Why incompatible? · First conflict per combination</summary>
      ${ordered.map(([reason,n])=>`<div>${count(n)} × ${esc(reason)}</div>`).join('')}</details>` : '';
    if (!saved.length) return;
    saved.sort(compare);
    saved.length = Math.min(saved.length, limit);
    const ids = [...new Set([...itemIds(state.cols[index]), ...configs[index].pool])].filter(Boolean);
    get('filters').innerHTML = `
      <div class="row"><b>Filter results</b><button id="opt-resetFilters">Clear filters</button>
        <span class="muted small">Full build · ${state.cols[index].combatStats ? 'max in-combat stats' : 'setup stats'} · % in percentage points</span></div>
      ${refining ? '<div class="small muted">Weighted scores across 21 variants per preset. Filters only cover retested builds. Disable variation for the full initial search.'+(targets().length===1?' Other columns show the base preset.':'')+'</div>' : ''}
      ${valid > saved.length ? '<div class="warn">Filtering only the top '+count(saved.length)+' builds. Reduce the pool for complete results.</div>' : ''}
      <div class="row"><label>Max gold <input type="number" min="0" id="opt-gold" placeholder="Any"></label>
      <select aria-label="Stat to filter" id="opt-stat">${ROWS.map(([k],i)=>`<option value="${i}" ${k==='ap'?'selected':''}>${esc(statLabel(i))}</option>`).join('')}</select>
      <button id="opt-addStat">+ Stat</button></div>
      <div id="opt-bounds"></div>
      <div class="row"><span>Items · click to cycle</span><span class="pos">Require</span><span class="neg">Exclude</span><span class="muted">Any</span>
      ${ids.map(id=>`<button data-filter-item="${id}" data-mode="any" aria-label="Any: ${esc(data.items[id].name)}">${icon('item:'+id)}</button>`).join('')}</div>
      <div class="row"><b id="opt-matches"></b><button id="opt-prev">Previous</button><button id="opt-next">Next</button></div>`;
    filter();
  }

  function filter() {
    const ids = mode => [...get('filters').querySelectorAll('[data-mode="'+mode+'"]')].map(b=>Number(b.dataset.filterItem));
    const include = ids('require'), exclude = ids('exclude');
    bounds = [...get('bounds').children].map(el => ({
      key: Number(el.dataset.stat), min: el.querySelector('.min').valueAsNumber, max: el.querySelector('.max').valueAsNumber,
    }));
    const ranges = bounds.map(b=>({ key:b.key, min:Number.isNaN(b.min)?-Infinity:b.min, max:Number.isNaN(b.max)?Infinity:b.max }));
    ranges.push({key:'gold', min:0, max:get('gold').value === '' ? Infinity : Number(get('gold').value)});
    filtered = saved.filter(r=>matchesBuild(r,ranges,include,exclude));
    page = 0;
    showResults();
  }

  function showResults() {
    const start = page * pageSize;
    top = filtered.slice(start,start+pageSize);
    get('matches').textContent = (top.length ? count(start+1)+'–'+count(start+top.length)+' of ' : '') +
      count(filtered.length)+' matching · '+count(saved.length)+' saved';
    get('prev').disabled = !page;
    get('next').disabled = start+pageSize >= filtered.length;
    const { rows } = configs[index];
    const label = (type,id) => id ? icon(type+':'+id) : '';
    const duel = metric()==='duel';
    const multi = selected().length>1;
    const percent = (v,max) => (max ? (100*v/max).toFixed(2)+'%' : '—');
    const best = multi ? overallScore(maxima) : 0;
    const headers = multi ? '<th>Overall</th>'+selected().map(k=>'<th>'+k+'</th>').join('') : duel ? '<th>Duel score</th><th>Outgoing DPS</th><th>Max incoming DPS</th><th>HP restored</th><th>Absorbed</th><th>Damage</th>' : '<th>Damage</th><th>DPS</th><th>Ally HP + shield</th>';
    const single = vary() && !multi;
    const showEvolved = top[0]?.evolvedSlots != null;
    get('results').innerHTML = !top.length ? '' : `<table><thead><tr><th>Rank</th><th>Items</th>${showEvolved?'<th>Evolved</th>':''}<th>Runes tested</th><th>Gold</th>${bounds.map(b=>'<th>'+esc(statLabel(b.key))+'</th>').join('')}${single?'<th title="Relative to best preset score before filters">Score %</th>':''}${headers}${multi?'':'<th>Time</th>'}<th></th></tr></thead><tbody>${top.map((r,i)=>{
      const p=r.patch;
      const runes = [...p.perks.filter((_,k)=>rows['p'+k]?.size), ...(Object.keys(rows).some(k=>k.startsWith('s') && rows[k].size) ? p.secondaryPerks.map(x=>x.id) : []), ...p.shards.filter((_,k)=>rows['h'+k]?.size)];
      return `<tr><td>#${start+i+1} ${r.warning?`<span class="warn" title="${esc(r.warning)}">⚠</span>`:''}</td>
        <td>${p.items.map(id=>label('item',id)).join('')}</td>
        ${showEvolved?`<td class="pos">${esc(r.evolvedSlots.join(' · ')) || '—'}</td>`:''}
        <td>${runes.map(id=>label('rune',id)).join('') || '—'}</td>
        <td>${count(r.gold)}</td>${bounds.map(b=>'<td>'+r.stats[b.key].toLocaleString('en-US',{maximumFractionDigits:3})+'</td>').join('')}
        ${single ? `<td class="pos">${percent(r.score,maxima[0])}</td>` : ''}
        ${multi ? `<td class="pos">${maxima.some(Boolean)?percent(r.score,best):'—'}</td>${r.values.map((v,j)=>`<td title="Score ${v.toFixed(3)} / ${maxima[j].toFixed(3)}">${percent(v,maxima[j])}</td>`).join('')}` : (duel ? `<td class="pos">${count(single?r.valuesBase:r.score)}</td><td>${count(r.dps)}</td><td>${count(r.maxIncoming)}</td>
          <td>${count(r.healing)}</td><td>${count(r.absorbed)}</td><td>${count(r.damage)}${(r.killed||r.centralKill)?' · Kill':''}</td>` :
          ['damage','dps','protection'].map(k=>`<td class="${(r.ttk!==undefined ? 'dps' : metric())===k?'pos':''}">${count(r[k])}</td>`).join('')) + `
        <td>${(Math.round(r.duration*100)/100).toFixed(2)}s${(r.ttk!==undefined||r.centralKill)?' · kill':''}</td>`}<td><button data-apply="${i}">Apply to ${index?'B':'A'}</button></td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function start() {
    const {slots} = configs[index];
    const col = state.cols[index];
    const inputs = poolInputs(col, configs[index].pool, configs[index].overrides, runePool(configs[index]));
    refining = false;
    let total = plan.total, screened = 0;
    get('bar').max = total;
    maxima = targets().map(()=>0);
    const setup = { targets:targets(), vary:vary(), col: { ...col, inputs }, slots: [...slots], state, columns, metric: metric() };
    let iterator = plan.candidates();
    const workers = [], ready = new Set(), current = job = {workers};
    const n = Math.min(threads, Math.ceil(plan.total / 4));
    let checked = 0, errors = 0, error, last = 0;
    top = []; saved = []; filtered = []; valid = 0;
    reasons.clear();
    for (const id of ['results','filters','reasons']) get(id).replaceChildren();
    get('bar').value = 0;
    get('status').textContent = 'Loading engine · ' + n + ' workers';
    get('options').disabled = true;
    get('stop').hidden = false;
    function next(w) {
      const batch = [];
      while (batch.length < Math.min(refining ? 2 : 24, Math.ceil(total / n / 3))) {
        const step = iterator.next();
        if (step.done) break;
        batch.push(step.value);
      }
      if (batch.length) w.postMessage({batch});
    }
    function receive(w, result) {
      if (job !== current) return;
      if (result.loaded) return w.postMessage({setup});
      if (result.fatal) return stop(result.fatal);
      if (result.ready) {
        ready.add(w);
        clearTimeout(current.timer);
        return next(w);
      }
      checked += result.checked;
      get('bar').value = checked;
      valid += result.results.length;
      for (const [reason,n] of Object.entries(result.reasons)) reasons.set(reason,(reasons.get(reason) ?? 0)+n);
      errors += result.errors;
      error ??= result.error;
      for (const row of result.results) row.values?.forEach((v,j)=>{ maxima[j]=Math.max(maxima[j],v); });
      saved.push(...result.results);
      if (vary() && !refining && saved.length >= 20000) saved = finalists(saved);
      else if (saved.length >= limit * 2) { saved.sort(compare); saved.length = limit; }
      const done = checked === total;
      if (done && vary() && !refining && saved.length) {
        const shortlist = finalists(saved);
        screened = valid;
        iterator = shortlist.values();
        total = shortlist.length;
        refining = true;
        saved = [];
        valid = checked = last = 0;
        maxima.fill(0);
        get('bar').max = total;
        get('bar').value = 0;
        get('status').textContent = 'Testing 21 variants · ' + count(total) + ' finalists';
        // Screening can finish before every worker has preloaded the champion.
        for (const worker of ready) next(worker);
        return;
      }
      if (done || performance.now() - last > 100) {
        last = performance.now();
        get('status').textContent = (done ? 'Done' : refining ? 'Testing variants' : vary() ? 'Screening' : 'Running') +
          (refining ? ' · '+count(screened)+' passed screening' : '') + ' · ' + Math.floor(100*checked/total) + '% · ' +
          count(checked) + ' / ' + count(total) + ' checked · ' + count(valid) + ' ranked · ' +
          count([...reasons.values()].reduce((a,b)=>a+b,0)) + ' incompatible' + (errors ? ' · ' + errors + ' failed: ' + error : '') +
          (done && !valid && !errors ? ' · Check fixed slots and item groups.' : '');
      }
      if (done) { stop(); finish(); }
      else next(w);
    }
    current.timer = setTimeout(() => stop('Engine load timed out. Retry with fewer workers.'), 30000);
    try {
      for (let i=0; i<n; i++) {
        const w = new Worker(new URL('./optimizer-worker.js', import.meta.url), {type:'module'});
        workers.push(w);
        w.onerror = e => { if(job===current) stop(e.message || 'Worker failed to load. Reload the page with Ctrl+F5.'); };
        w.onmessage = e => receive(w,e.data);
      }
    } catch (e) { stop(e.message); }
  }

  root.oninput = e => {
    const el = e.target;
    if (get('filters').contains(el) && el.type === 'number') filter();
    const { source, control, full } = el.dataset;
    if (!source || job) return;
    const row = el.closest('.row');
    const number = row.querySelector('input[type=number]');
    const checkbox = row.querySelector('[data-full]');
    let value = el.checked;
    if (number) {
      if (full !== undefined) number.value = el.checked ? number.max : '0';
      value = Math.max(0, Math.min(Number(number.value) || 0, number.max ? Number(number.max) : Infinity));
      if (number.step === '1') value = Math.floor(value);
      if (number.value && value !== Number(number.value)) number.value = value;
      if (checkbox) checkbox.checked = value === Number(number.max);
    }
    (configs[index].overrides[source] ??= {})[control] = value;
    clearResults();
  };
  function clearResults() {
    top = []; saved = []; filtered = [];
    for (const id of ['results','filters','reasons']) get(id).replaceChildren();
    get('bar').value = 0;
    get('status').textContent = 'Settings changed · Run Optimize to update results.';
  }
  root.onchange = e => {
    const el = e.target;
    if (el === get('vary') && !job) { configs[index].vary = el.checked; render(); return; }
    if (el.dataset.preset && !job) {
      toggle(configs[index].targets, el.dataset.preset);
      render();
      return;
    }
    if (el.dataset.source && el.type === 'number' && !el.value) el.value = '0';
    if (el === get('workers')) {
      threads = Math.max(1, Math.min(capacity, Math.floor(Number(el.value) || 1)));
      el.value = threads;
    }
    if (el === get('col')) { index = Number(el.value); signature = null; sync(state); }
    if (el === get('goal')) { goal = el.value; render(); }
    if (el === get('actives')) setOption({ autoActives: el.checked });
  };
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b === get('stop')) { stop(vary() && !refining ? 'Stopped during screening · Base presets only' : 'Stopped · ' + count(get('bar').value) + ' checked · partial ranking'); finish(); return; }
    if (job) return;
    const cfg = configs[index], c = state.cols[index], d = b.dataset;
    if (b === get('resetFilters')) return finish();
    if (b === get('prev') || b === get('next')) {
      page += b === get('prev') ? -1 : 1;
      return showResults();
    }
    if (d.filterItem) {
      d.mode = { any:'require', require:'exclude', exclude:'any' }[d.mode];
      b.setAttribute('aria-label', d.mode + ': ' + data.items[d.filterItem].name);
      return filter();
    }
    if (b === get('addStat')) {
      const key = Number(get('stat').value);
      const name = esc(statLabel(key));
      const list = get('bounds');
      const selector = '[data-stat="'+key+'"]';
      if (!list.querySelector(selector)) list.insertAdjacentHTML('beforeend', `<div class="row" data-stat="${key}">
        <b>${name}</b><label>Min <input type="number" step="any" class="min" aria-label="Min ${name}"></label>
        <label>Max <input type="number" step="any" class="max" aria-label="Max ${name}"></label>
        <button data-drop="1" aria-label="Remove ${name}">×</button></div>`);
      list.querySelector(selector + ' .min').focus();
      return filter();
    }
    if (d.drop) { b.parentElement.remove(); return filter(); }
    if (b === get('start')) return start();
    if (b === get('add')) return openPicker({col:index, pool:cfg.pool, t3Boots:c.quest && c.role==='mid',
      bootsOnly:cfg.slots.size===1 && cfg.slots.has(6), noBoots:c.quest && c.role==='bot' && !cfg.slots.has(6),
      onPick(id) { toggle(cfg.pool,id); if (!cfg.pool.has(id)) delete cfg.overrides['item:'+id]; render(); }});
    if (d.apply != null) {
      const patch = structuredClone(top[d.apply].patch);
      patch.inputs = poolInputs(c, patch.items, cfg.overrides, runeIds(patch));
      return apply(index,patch);
    }
    if (d.slot != null) toggle(cfg.slots, Number(d.slot));
    if (d.remove) { cfg.pool.delete(Number(d.remove)); delete cfg.overrides['item:'+d.remove]; }
    if (d.row) {
      toggle(cfg.rows[d.row] ??= new Set(), Number(d.id));
      if (!runePool(cfg).has(Number(d.id))) delete cfg.overrides['rune:'+d.id];
    }
    if (d.defaults) resetOverrides(cfg, d.defaults);
    if (b === get('clear')) { cfg.pool.clear(); resetOverrides(cfg, 'item'); }
    if (b === get('reset')) { cfg.rows = {}; resetOverrides(cfg, 'rune'); }
    render();
  };
  return sync;
}
