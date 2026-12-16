import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir='../reports/aatrox/';
export const data=JSON.parse(readFileSync(dir+'buy-final.json'));
export function compare(data,gw=.5,reset=.5,scene='all',weight=.5,metric='dps'){
  const sets=new Map();
  for(const a of data.result){
    if(scene!=='all'&&scene!==a.name&&!(scene==='multi'&&['brawl','magic','collapse','frontline'].includes(a.name)))continue;
    const key=[a.boot,...a.ids.slice().sort()].join('/');
    if(!sets.has(key))sets.set(key,{ids:a.ids,boot:a.boot,key,values:[[],[]],gold:[a.boot,...a.ids].reduce((n,i)=>n+data.prices[i],0)});
    sets.get(key).values[+!!a.noReset].push(a);
  }
  const stages=[[],[],[]];
  for(const b of sets.values()){
    if(b.ids.includes(3748)&&reset<1&&!b.values[1].length)continue;
    const fields=['dps','primary','scale','limit','alive','heal','shield','ehp','cd'];
    const calc=(rows,k)=>rows.reduce((n,r)=>n+(r.gw?gw:1-gw)*r[k],0)*2/rows.length;
    for(const k of fields){
      b[k]=calc(b.values[0],k);
      if(b.values[1].length)b[k]=reset*b[k]+(1-reset)*calc(b.values[1],k);
    }
    delete b.values;
    stages[b.ids.length-1].push(b);
  }
  for(const rs of stages){
    const top=k=>Math.max(...rs.map(r=>r[k])),a=top(metric),b=top('scale');
    for(const r of rs)r.score=100*(r[metric]/a)**weight*(r.scale/b)**(1-weight);
    rs.sort((a,b)=>b.score-a.score);
  }
  const paths=[];
  for(const a of stages[0])for(const b of stages[1])if(b.boot===a.boot&&b.ids.includes(a.ids[0]))
    for(const c of stages[2])if(b.boot===c.boot&&b.ids.every(id=>c.ids.includes(id)))
      paths.push({ids:[...new Set([...a.ids,...b.ids,...c.ids])],boot:a.boot,score:Math.cbrt(a.score*b.score*c.score),steps:[a,b,c]});
  paths.sort((a,b)=>b.score-a.score);
  return {stages,paths};
}
if(pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.equal(data.result.length,JSON.parse(readFileSync(dir+'buy-list.json')).length*16);
  for(const gw of [0,.5,1])for(const reset of [0,.5,1])for(const scene of ['all','multi',...new Set(data.result.map(r=>r.name))]){
    const {stages,paths}=compare(data,gw,reset,scene);
    assert(paths.length&&stages.flat().every(r=>Number.isFinite(r.score+r.gold)&&r.score<=100.001));
  }
  writeFileSync(dir+'buy.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aatrox · First three purchases</title>
<style>
body{background:#0d1620;color:#e3edf8;font:15px/1.5 system-ui;margin:3vw auto;width:94%;max-width:1320px}
h1,h2{margin-bottom:4px}h2{font-size:19px;color:#edc783}p{color:#aec4d6;max-width:105ch}
a,strong{color:#6ae1c9}select{background:#1b2939;color:inherit;padding:8px;margin:6px;border:1px solid #485d70;border-radius:6px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:9px;border-bottom:1px solid #253948;text-align:right}
th{color:#eac37c;cursor:pointer}td:first-child,th:first-child{text-align:left}tr:hover{background:#192838}
section{overflow:auto}#path{padding:16px;background:#162637;border-left:3px solid #6ae1c9;margin:15px 0;font-size:17px}
input{vertical-align:middle;accent-color:#6ae1c9}.picked{color:#6ae1c9}
</style>
<a href="joint.html">Full build</a> · <a href="buy.md">Methodology (PL)</a>
<h1>Aatrox top · Boots and three purchases</h1>
<p>Finalists from 4,092 builds. The suggested path keeps every item and the same boots. Each stage has equal weight. Green marks that path in the independent stage rankings.</p>
<label>Healing<select id="gw"><option value=".5">Equal mix</option><option value="1">40% reduction</option><option value="0">No reduction</option></select></label>
<label>Titanic extra AA<select id="reset"><option value=".5">Half of fights</option><option value="1">Always attempt</option><option value="0">No extra AA</option></select></label>
<select id="scene"><option value="all">All fights</option><option value="multi">Multiple targets</option><option value="kite">Ranged escape</option><option value="catch">W pull</option><option value="brawl">Two melee</option><option value="collapse">Three melee</option><option value="duel">Duel</option><option value="magic">Magic pressure</option><option value="chase">Tank chase</option><option value="frontline">Front line</option></select>
<select id="metric"><option value="dps">Total DPS</option><option value="primary">Primary DPS</option></select>
<label>Survival <input id="weight" type="range" min="0" max="100" step="5" value="50"> DPS <strong id="pct"></strong></label>
<div id="path"></div>
<p>Click a heading to sort. Gold includes boots. Incoming is the estimated raw DPS survived. E CD is measured on the first dash. Only builds tested under the selected conditions appear. The same opening path is tested with all four boots for Titanic into Bloodmail and Sterak.</p>
<div id="results"></div>
<script>
const data=${JSON.stringify(data)},compare=${compare.toString()},el=id=>document.getElementById(id);
let sort='score',dir=-1;
const labels={name:'Items + boots',score:'Score',gold:'Gold',dps:'Total DPS',primary:'Primary',limit:'Incoming',ehp:'Base eHP',heal:'Healed',shield:'Blocked',cd:'E CD',alive:'Survived'};
function draw(){
 const w=+el('weight').value,{stages,paths}=compare(data,+el('gw').value,+el('reset').value,el('scene').value,w/100,el('metric').value);
 const p=paths[0],name=i=>data.names[i];
 el('pct').textContent=(100-w)+' / '+w;
 el('path').textContent=name(p.boot)+'  +  '+p.ids.map(name).join(' → ');
 el('results').replaceChildren();
 stages.forEach((rows,i)=>{
 const title=document.createElement('h2');title.textContent='Level '+[10,13,16][i]+' · '+[13,19,25][i]+' min · '+rows.length+' finalists';
 const section=document.createElement('section'),table=document.createElement('table'),head=table.insertRow();
 for(const [k,v] of Object.entries(labels)){
 const th=document.createElement('th');th.textContent=v;th.onclick=()=>{dir=sort===k?-dir:['name','gold','cd'].includes(k)?1:-1;sort=k;draw()};head.append(th)}
 rows.forEach(r=>r.name=r.ids.map(name).join(' · ')+' + '+name(r.boot));
 rows.sort((a,b)=>dir*(sort==='name'?a.name.localeCompare(b.name):a[sort]-b[sort]));
 for(const r of rows){
 const tr=table.insertRow();if(r===p.steps[i])tr.className='picked';
 for(const k of Object.keys(labels))tr.insertCell().textContent=k==='name'?r.name:k==='alive'?(100*r[k]).toFixed(1)+'%':r[k].toFixed(k==='cd'||k==='score'?2:0)}
 section.append(table);el('results').append(title,section);
 });
}
document.oninput=draw;draw();
</script>`);
}
