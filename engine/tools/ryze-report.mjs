import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='../reports/ryze/',{names,rows}=JSON.parse(readFileSync(dir+'final.json'));
rows.push(...JSON.parse(readFileSync(dir+'gw.json')).rows);
const sets=new Map();
for(const r of rows){
  const key=r.ids.slice().sort().join();
  if(!sets.has(key))sets.set(key,{ids:r.ids});
  const k=r.profile+(r.gw?'GW':r.style==='weave'?'':r.style);
  assert(!sets.get(key)[k]);sets.get(key)[k]=r;
}
const table=[...sets.values()].map(s=>{
  const r=s.screen;
  assert(new Set(r.ids).size===6&&!r.ids.includes(2522)&&[3171,3173,3174,3175].includes(r.ids.at(-1)));
  assert(s.combospells.q===3&&s.combospells.flux===1&&s.screenspells.aa===0);
  const t={ids:r.ids,boot:r.ids.at(-1),tears:r.ids.filter(i=>[3040,3042,3121].includes(i)).length,
    ap:r.ap,mana:r.mana,hp:r.hp,combo:s.combospells.damage,burst:s.burst.kill,bruiser:s.bruiser.kill,
    tank:s.tank.damage,tankAlive:s.tank.dead===null,pair:s.pair.total,pairAlive:s.pair.dead===null,
    spells:s.screenspells.damage,root:s.screenroot.damage,weave:r.damage,aa:r.aa,proc:r.spellblade,
    paced:s.screenpaced?.damage,heal:r.heal,shield:r.shield,limit:r.limit,gw:s.screenGW.limit,
    gwDps:(s.shortGW.damage/6.5+s.screenGW.damage/8+s.longGW.damage/9.5)/3,
    dps:(s.short.damage/6.5+r.damage/8+s.long.damage/9.5)/3};
  for(const mr of [60,100,150,220,300]){
    const v=s['mr'+mr];t['m'+mr]=v.kill??(6+(5200-v.damage)/5200);
  }
  assert(Number.isFinite(t.dps+t.gwDps+t.limit+t.gw+t.combo+t.m300));
  return t;
});
assert.equal(table.length,259);
writeFileSync(dir+'summary.json',JSON.stringify(table));
writeFileSync(dir+'index.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ryze · Mid 18</title>
<style>
body{background:#0b1421;color:#e3edf8;font:15px/1.5 system-ui;margin:3vw auto;width:94%;max-width:1480px}
h1{font-size:32px;margin:6px 0}strong,a{color:#7ee3cc}p{color:#b4c7df;max-width:108ch}
select{background:#182a40;color:inherit;padding:8px;margin:4px;border:1px solid #475b75;border-radius:6px;max-width:100%}
table{width:100%;border-spacing:0;font-size:14px}td,th{padding:9px;border-bottom:1px solid #28394c;text-align:right}
th{color:#f5ce86;background:#162337;cursor:pointer;position:sticky;top:0}td:first-child,th:first-child{text-align:left;min-width:255px}
td:first-child{max-width:380px}tr:hover{background:#1b3249}
section{overflow:auto;max-height:68vh}#lead{border-left:3px solid #67e4c4;padding:12px 18px;background:#142437;margin:15px 0}
input{vertical-align:middle;accent-color:#70dbcf}small{color:#98b3d4}label{display:inline-block}
</style>
<a href="../../builds/Ryze/README.md">Guide (PL)</a> · <a href="README.md">Method (PL)</a>
<h1>Ryze · Mid 18</h1>
<p>Completed mid quest · 32 minutes · 5 legendary items and upgraded boots · 259 finalists. Choose a view and sort by any heading. The combined score uses sustained DPS and incoming damage tolerance.</p>
<select id="view"><option value="balance">Damage & survival</option><option value="fight">Target fights</option><option value="aa">Rotations · 8 s</option><option value="mr">MR sweep · 5200 HP</option></select>
<select id="tear"><option value="one">At most one Tear</option><option value="all">Include multiple Tears</option><option value="many">Multiple Tears only</option></select>
<select id="boots"><option value="0">All boots</option></select>
<select id="include"><option value="0">Require item</option></select><select id="exclude"><option value="0">Exclude item</option></select><br>
<label><input id="roa" type="checkbox"> RoA + Seraph + Deathcap</label>
<label><input id="gw" type="checkbox"> Score with GW</label>
<label>Survival <input id="weight" type="range" min="0" max="100" step="5" value="50"> DPS <strong id="pct"></strong></label>
<div id="lead"></div><p id="note"></p>
<section><table><thead><tr id="head"></tr></thead><tbody id="list"></tbody></table></section>
<script>
const table=${JSON.stringify(table)},names=${JSON.stringify(names)},el=id=>document.getElementById(id);
const views={
 balance:[{score:'Score',dps:'DPS',gwDps:'DPS GW',limit:'Incoming',gw:'With GW',heal:'Healed',shield:'Blocked',ap:'AP',mana:'Mana',hp:'HP'},'DPS averages 6.5, 8 and 9.5 s against a 16k test dummy with 155 MR. Incoming is the raw DPS survived for 8 s. Healing and shielding are effective values at 1050 incoming DPS without GW. AP and mana are starting values.'],
 fight:[{combo:'Combo',burst:'3000 HP',bruiser:'5200 HP',tank:'Tank',pair:'Pair'},'Combo is 2 s without AA vs 60 MR and 6000 HP. Kill times in seconds vs 3000 HP / 60 MR and 5200 HP / 120 MR. Tank is damage in 10 s vs 220 MR. Pair is total damage in 7 s vs two targets at 140 MR. † means Ryze died.'],
 aa:[{spells:'QEQWQ',root:'QEWQ',weave:'With AA',aa:'AA',proc:'Spellblade',paced:'Paced AA'},'8 s, 155 MR. The first two columns exclude attacks. Spellblade is included in With AA. Paced AA tests a short pause before attacks on Spellblade builds.'],
 mr:[{m60:'60 MR',m100:'100 MR',m150:'150 MR',m220:'220 MR',m300:'300 MR'},'Time to kill in seconds at 950 incoming DPS. If the target survives 6 s, the cell shows remaining HP.']
};
for(const [i,n] of Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1])))for(const k of ([3175,3174,3173,3171].includes(+i)?['boots']:['include','exclude']))el(k).add(new Option(n,i));
let sort='score',dir=-1;
const label=r=>r.ids.slice(0,-1).map(i=>names[i]).join(' · ')+' + '+names[r.boot];
function draw(){
 const [cols,note]=views[el('view').value],w=+el('weight').value/100,k=el('gw').checked?'gw':'limit',tear=el('tear').value;
 el('pct').textContent=Math.round(100-100*w)+' / '+Math.round(100*w);
 const rs=table.filter(r=>(tear==='all'||(tear==='one'?r.tears<=1:r.tears>1))&&(!+el('boots').value||r.boot===+el('boots').value)&&(!+el('include').value||r.ids.includes(+el('include').value))&&!r.ids.includes(+el('exclude').value)&&(!el('roa').checked||[6657,3040,3089].every(x=>r.ids.includes(x))));
 const metric=k==='gw'?'gwDps':'dps',top=f=>Math.max(...rs.map(r=>r[f])),d=top(metric),l=top(k);
 for(const r of rs)r.score=100*(r[metric]/d)**w*(r[k]/l)**(1-w);
 if(!(sort in cols)){sort=Object.keys(cols)[0];dir=sort==='m60'?1:-1}
 rs.sort((a,b)=>a[sort]==null?(b[sort]==null?0:1):b[sort]==null?-1:dir*(a[sort]-b[sort]));
 el('lead').textContent=rs.length?rs.length+' builds · First by '+cols[sort]+' · '+label(rs[0]):'No finalist matches these filters.';
 el('head').replaceChildren();el('list').replaceChildren();el('note').textContent=note;
 for(const [key,title] of Object.entries({build:'Build',...cols})){
 const th=document.createElement('th');th.textContent=title+(key===sort?(dir>0?' ↑':' ↓'):'');
 if(key!=='build')th.onclick=()=>{dir=sort===key?-dir:/^(m[0-9]|burst|bruiser)/.test(key)?1:-1;sort=key;draw()};el('head').append(th)}
 for(const r of rs){
 const tr=el('list').insertRow();tr.insertCell().textContent=label(r);
 for(const key in cols){
 const v=r[key];tr.insertCell().textContent=v==null?'—':/^m[0-9]/.test(key)&&v>6?Math.round((v-6)*5200)+' HP':v.toFixed(/^(m[0-9]|burst|bruiser|score)/.test(key)?2:0)+(r[key+'Alive']===false?' †':'')
 }}
}
document.oninput=draw;draw();
</script>`);
