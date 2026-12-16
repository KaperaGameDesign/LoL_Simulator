import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='../reports/aatrox/',raw=readFileSync(dir+'path.json','utf8');
const {rows,scenarios}=JSON.parse(raw);
const sweep=JSON.parse(readFileSync(dir+'armor.json','utf8')).rows;
function armorTable(stage){
  const ids=[3071,3161,6694,6699];
  return '<table><thead><tr><th>Armor</th>'+ids.map(id=>'<th>'+JSON.parse(raw).names[id]+'</th>').join('')+'</tr></thead><tbody>'+
    [...new Set(sweep.map(r=>r.armor))].sort((a,b)=>a-b).map(a=>{
      const values=ids.map(id=>sweep.find(r=>r.stage===stage&&r.armor===a&&r.ids.at(-1)===id).result.brawl.total);
      return '<tr><td>'+a+'</td>'+values.map(v=>'<td style="background:rgba(48,180,146,'+Math.max(0,.42-2*(1-v/Math.max(...values)))+')" class="'+(v===Math.max(...values)?'best':'')+'">'+Math.round(v)+'</td>').join('')+'</tr>';
    }).join('')+'</tbody></table>';
}
for(const r of rows){
  assert.equal(Object.keys(r.result).length,8);
  for(const x of Object.values(r.result)){
    assert(Object.values(x).every(Number.isFinite));
    assert(x.total>=x.dmg&&x.tries>=x.success&&x.cd>0);
  }
}
writeFileSync(dir+'path.html',`<!doctype html><meta charset="utf-8"><title>Aatrox · Item path</title>
<style>
body{background:#0e151f;color:#e2edf8;font:15px/1.5 system-ui;margin:3vw}a{color:#8edaca}
select,button{background:#192839;color:inherit;padding:9px;border-radius:6px;border:1px solid #354658;margin:4px}select:hover,button:hover{border-color:#e9c27d}
h1{font-size:30px;margin-bottom:0}p{color:#aec1d6;max-width:100ch}th,td{text-align:right;padding:9px;border-bottom:1px solid #2a3848}th{color:#e9c27d;cursor:pointer}td:first-child,th:first-child{text-align:left}tr:hover{background:#213348}table{border-collapse:collapse;font-size:14px;width:100%}.best{color:#70edb6;font-weight:700}small{color:#aac1da}#context{color:#edcd93}label{display:inline-block}small{display:block}#nav{margin:18px 0}
</style>
<a href="contact.html">Contact windows</a> · <a href="path.md">Methodology (PL)</a>
<h1>Aatrox · Item path</h1>
<p>Compare purchases at the same stage. Each scenario averages five fight endings. All scenarios gives each of the eight scripts equal weight. Survival rates describe those runs only.</p>
<div id="nav">
<label>Purchase <select id="stage"><option value="first">1 · First item</option><option value="budget">1 · 3350 gold</option><option value="second">2 · Pair</option><option value="third">3 · Flex</option><option value="fourth">4 · Armor + MR</option><option value="fifth">5 · Final slot</option></select></label>
<label>Core <select id="base"></select></label>
<label>Fight <select id="scene"><option value="all">All scenarios</option><option value="multi">Multi-target only</option><option value="single">Single target only</option></select></label>
<label>Pressure <select id="stress"></select></label></div>
<div id="context"></div>
<p>Click a heading to sort. Min HP averages the lowest HP reached in each run, including lethal hits. Debt remains due after the window. E CD uses the first dash. Dashes count casts during Q.</p>
<div style="overflow:auto"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div>
<h2>Passive contribution</h2>
<p id="hint">Change versus the same build with the selected item's scripted effects disabled. Base stats and Shojin basic haste stay active. Changes include follow-up effects and survival. Feast compares eight seconds of extra omnivamp with no prior takedown.</p>
<div style="overflow:auto"><table><thead><tr id="effects"></tr></thead><tbody id="diff"></tbody></table></div>
<h2>Armor sweep · Two melee enemies</h2>
<p>Fixed comparison independent of the filters above. Total damage to both targets, averaged across five endings. Green marks the highest damage at each armor value. Enemy HP caps damage.</p>
<details open><summary>Level 9 · First purchase</summary>${armorTable(1)}</details>
<details open><summary>Level 20 · Sundered Sky, Death’s Dance, Spirit Visage, Bloodmail, Steelcaps</summary>${armorTable(5)}</details>
<script>
const {rows,names,scenarios,stages}=${raw},el=id=>document.getElementById(id);
const labels={kite:'Ranged escape',catch:'W pull',brawl:'Two melee',collapse:'Three melee',duel:'Duel',chase:'Tank chase',magic:'Magic pressure',frontline:'Front line'};
const options=(id,map)=>Object.entries(map).forEach(([v,t])=>el(id).add(new Option(t,v)));
options('scene',labels);
let sort='total',direction=-1;
const fields={item:'Purchase',dmg:'Primary',total:'Total',ehp:'Base eHP',low:'Min HP',heal:'Healed',shield:'Blocked',debt:'Debt',death:'Survived',initial:'Start AD',ad:'AD at E',cd:'E CD',success:'Dashes',q:'Q hits',aa:'AA'};
const val=id=>el(id).value;
const label=ids=>ids.map(id=>names[id]).join(' + ');
function group(r){return r.stage<=1?'':r.stage===2?'':r.ids.slice(0,r.stage===4?2:-1).join(',')}
function reset(){
 const t=val('stage'),rs=rows.filter(r=>r.tag===t&&!r.stress);
 el('base').replaceChildren();el('stress').replaceChildren();
 const groups=t==='second'?Object.fromEntries([3071,3161,6610,6692,3078].map(x=>[x,names[x]])):Object.fromEntries(rs.filter(group).map(r=>[group(r),label(group(r).split(','))]));
 options('base',{'*':'All',...groups});el('base').value=Object.keys(groups).find(k=>k.startsWith('3071,3161'))??(t==='second'?'3071':'*');
 options('stress',rs[0].stage<3?{normal:'Standard',light:'65% DPS'}:{normal:'Standard',heavy:'150% DPS',gw:'Grievous Wounds'});
 draw()
}
function header(id,cols){
 for(const [k,v] of Object.entries(cols)){
 const th=document.createElement('th');th.textContent=v;
 if(id==='head')th.onclick=()=>{direction=sort===k?-direction:(k==='item'||k==='cd'?1:-1);sort=k;draw()};
 el(id).append(th)}
}
header('head',fields);header('effects',fields);
function draw(){
 const t=val('stage'),b=val('base'),p=val('scene'),stress=val('stress');
 const selected=Object.keys(scenarios).filter(k=>p==='all'||p===k||(p==='multi'&&scenarios[k][7]>1)||(p==='single'&&scenarios[k][7]===1));
 const rs=rows.filter(r=>r.tag===t&&(r.stress??'normal')===stress&&(b==='*'||(t==='second'?r.ids.includes(+b):group(r)===b)));
 const stage=rs[0].stage;
 el('context').textContent='Level '+stages[stage][0]+(stage===1?' · No boots':' · Plated Steelcaps')+' · '+selected.length*5+' runs per purchase';
 const stat=(r,k)=>selected.reduce((a,x)=>a+r.result[x][k],0)/selected.length;
 const sorted=rs.sort((a,b)=>direction*(sort==='item'?label(a.ids).localeCompare(label(b.ids)):stat(a,sort)-stat(b,sort))*(sort==='death'?-1:1));
 for(const id of ['body','diff'])el(id).replaceChildren();
 function line(r,prev,feast){
 const tr=el(prev?'diff':'body').insertRow();
 const ids=b==='*'?r.ids:r.ids.filter(x=>!b.split(',').includes(String(x)));
 tr.insertCell().textContent=(feast?'Feast · ':'')+label(ids);
 for(const k of Object.keys(fields).slice(1)){
 let x=stat(r,k);if(prev)x-=stat(prev,k);
 const cell=tr.insertCell();
 if(k==='death')x=100*((prev?0:1)-x);
 const digits=k==='cd'?2:['q','aa','success','death'].includes(k)?1:0;
 cell.textContent=(prev&&+x.toFixed(digits)>0?'+':'')+x.toFixed(digits)+(k==='death'?(prev?' pp':'%'):'');
 if(!prev&&['dmg','total','low','ehp','heal'].includes(k)&&x===Math.max(...rs.map(v=>stat(v,k))))cell.className='best';
 }}
 for(const r of sorted){
 line(r);if(r.stress)continue;
 const match=tag=>rows.find(x=>x.tag===tag&&x.ids.join()===r.ids.join());
 const off=match(t+'Off'),reset=match('reset');
 if(off)line(r,off);if(reset)line(reset,r,true)
 }
 el('hint').hidden=el('diff').rows.length===0;el('effects').hidden=el('hint').hidden;
 if(el('hint').hidden)el('diff').insertRow().insertCell().textContent='Select first item or a tested fifth slot under standard pressure.'
}
el('stage').onchange=reset;for(const id of ['scene','base','stress'])el(id).onchange=draw;reset();
</script>`);
