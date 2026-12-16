import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='../reports/aatrox/';
const data=JSON.parse(readFileSync(dir+'contact.json'));
const items=JSON.parse(readFileSync('../data/normalized/pbe/items.json'));
const names=ids=>ids.map(id=>(items.items??items)[id].name).join(' · ');
const profiles={mage:'Mage · escape',adc:'ADC · escape',pull:'Bruiser · pull',pair:'Two bruisers · same pressure',focus:'Two bruisers · focus',tank:'Tank · intermittent',fighter:'Duelist',nasus:'Nasus · R'};
const options=obj=>Object.entries(obj).map(([v,n])=>`<option value="${v}">${n}</option>`).join('');
for(const r of data){
  assert(Number.isFinite(r.damage+r.heal+r.ehp+r.low));
  assert(r.total>=r.damage);
  if(['mage','adc'].includes(r.name))assert(!r.sheen&&!r.hits.some(h=>h[1]==='AA'));
  if(r.name==='tank')assert(!r.hits.some(h=>h[0]<3&&h[1].startsWith('Q')));
}
const table=data.map(r=>[r.name,r.siphon,+r.gw,r.boot,r.core,names([r.slot]),r.damage,r.total,r.left[0],r.ehp,r.heal,r.waste,r.shield,r.low,r.debt,r.sheen,r.enemyHeal,r.dead?.toFixed(2)??(r.killed?'Kill':'Alive'),r.hits.map(([t,l,x])=>t+'s '+l+' +'+x).join('\n')]);
const cores=Object.fromEntries(data.map(r=>[r.core,names(r.items.slice(0,4))]));
writeFileSync(dir+'contact.html',`<!doctype html><meta charset="utf-8"><title>Aatrox | Contact windows</title>
<style>body{background:#101820;color:#e5eff6;font:15px system-ui;margin:3vw}select,button{padding:8px;background:#1f303f;color:inherit;border:1px solid #536474;border-radius:6px;margin:4px}th,td{text-align:right;padding:8px;border-bottom:1px solid #304452}th{color:#eac67e;cursor:pointer}td:first-child{text-align:left}tbody tr:hover{background:#213549;cursor:pointer}p,pre{color:#adc3d2;max-width:90ch;line-height:1.55}a{color:#7ee1db}table{border-collapse:collapse;font-size:14px}pre{columns:2}</style>
<a href="long.html">Continuous combat</a> · <a href="contact.md">Methodology (PL)</a>
<h1>Aatrox 20 · Contact windows</h1>
<select id="p">${options(profiles)}</select><select id="b">${options(Object.fromEntries([3047,3111,3008,3158].map(x=>[x,names([x])])))}</select>
<select id="q">${options({0:'0 HP',200:'200 HP',250:'250 HP',300:'300 HP'})}</select>
<label><input id="g" type="checkbox"> Grievous Wounds on Aatrox</label><br>
Core <select id="c">${options(cores)}</select>
<p>Compare the fifth item. Click a heading to sort, then a row for primary hits. Damage includes overkill. Base eHP uses the incoming physical/magic mix. Healing excludes regeneration and Triumph. Debt is outstanding Death’s Dance damage. A number under Result means Aatrox died at that second.</p>
<div style="overflow:auto"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div><h3 id="title"></h3><pre id="hits"></pre>
<script>
const rows=${JSON.stringify(table)}, el=id=>document.getElementById(id);
let sort=6,dir=-1;
el('p').value='pull';el('c').value='blade';el('q').value=250;el('b').value=3047;
'Item|Primary|Total|Enemy HP|Base eHP|Healed|Wasted|Blocked|Min HP|Debt|Spellblade|Enemy heal|Result'.split('|').forEach((label,i)=>{
 const h=document.createElement('th');h.textContent=label;h.onclick=()=>{dir=sort===i+5?-dir:-1;sort=i+5;draw()};el('head').append(h)
});
function draw(){
 const nasus=el('p').value==='nasus';el('q').hidden=!nasus;el('q').title='Nasus healing per Q';
 el('body').replaceChildren();
 for(const r of rows.filter(r=>r[0]===el('p').value&&r[1]==(nasus?el('q').value:0)&&r[2]==el('g').checked&&r[3]==el('b').value&&r[4]===el('c').value).sort((a,b)=>dir*String(a[sort]).localeCompare(String(b[sort]),'en',{numeric:true}))){
 const tr=el('body').insertRow();for(const x of r.slice(5,18))tr.insertCell().textContent=x;
 tr.onclick=()=>{el('title').textContent=r[5];el('hits').textContent=r[18]};
 }
 el('body').rows[0].onclick()
}
document.onchange=draw;draw();
</script>`);
