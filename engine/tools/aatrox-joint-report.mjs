import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const dir='../reports/aatrox/';
const data=JSON.parse(readFileSync(dir+'joint.json','utf8'));
export function rank(data,gw=1,weight=.5,metric='dps',scene='all'){
  const grouped=new Map();
  for(const x of data.result){
    if(scene!=='all'&&scene!==x.name&&scene!==(data.scenarios[x.name][7]>1?'multi':'single'))continue;
    const key=x.ids.join();
    if(!grouped.has(key))grouped.set(key,{ids:x.ids,n:0});
    const r=grouped.get(key),p=x.gw?gw:1-gw;
    r.n+=p;
    for(const k of ['dps','primary','scale','limit','alive','heal','shield','ehp'])r[k]=(r[k]??0)+x[k]*p;
  }
  const rows=[...grouped.values()];
  for(const r of rows)for(const k in r)if(k!=='ids'&&k!=='n')r[k]/=r.n;
  const top=k=>Math.max(...rows.map(r=>r[k])),a=top(metric),b=top('scale');
  for(const r of rows){
    r.score=100*(r[metric]/a)**weight*(r.scale/b)**(1-weight);
    r.front=!rows.some(x=>x[metric]>=r[metric]&&x.scale>=r.scale&&(x[metric]>r[metric]||x.scale>r.scale));
  }
  return rows.sort((a,b)=>b.score-a.score||b.scale-a.scale||b[metric]-a[metric]);
}
if(pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const gw of [0,.5,1])for(const w of [0,.5,1])for(const m of ['dps','primary'])for(const scene of ['all','multi','single',...Object.keys(data.scenarios)]){
    const rs=rank(data,gw,w,m,scene);
    assert(rs.length===59&&rs[0].front&&rs.every(r=>Number.isFinite(r.score)&&r.score<=100.001&&r.n===(scene==='all'?8:['multi','single'].includes(scene)?4:1)));
  }
  writeFileSync(dir+'joint.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aatrox · Damage and survival</title>
<style>
body{background:#0b141f;color:#e3edf6;font:15px/1.5 system-ui;margin:3vw auto;width:94%;max-width:1300px}
h1{font-size:clamp(23px,3vw,34px);margin:10px 0}a,strong{color:#63d8c6}p{color:#adc3d6;max-width:105ch}
label,select{display:inline-block;margin:5px 8px 5px 0}select{background:#1b2c3e;color:inherit;padding:8px;border:1px solid #496079;border-radius:6px}
input{vertical-align:middle;accent-color:#5bd9c3}svg{width:100%;max-height:430px;display:block;background:#101e2c;border-radius:12px}
text{font:14px system-ui;fill:#bdcfdf}table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:right;border-bottom:1px solid #263749;padding:9px}
td:first-child,th:first-child{text-align:left}th,b{color:#eac376}tr:hover{background:#1e3247}circle,tr{cursor:pointer}#build{margin:12px 0;min-height:55px}
</style>
<a href="path.html">Item path</a> · <a href="joint.md">Methodology (PL)</a>
<h1>Aatrox 20 · Damage and survival</h1>
<p>Five items plus Plated Steelcaps. Each dot represents one build. The upper right is better on both axes. Green marks builds with no strictly better alternative across both metrics. Gold marks the highest weighted score.</p>
<label>Healing <select id="gw"><option value="1">40% reduction</option><option value="0">No reduction</option><option value=".5">Equal mix of runs</option></select></label>
<select id="metric"><option value="dps">Total DPS</option><option value="primary">Primary DPS</option></select>
<select id="scene"><option value="all">All fights</option><option value="multi">Multiple targets</option><option value="single">Single target</option>
<option value="kite">Ranged escape</option><option value="catch">W pull</option><option value="brawl">Two melee</option><option value="collapse">Three melee</option><option value="duel">Duel</option><option value="chase">Tank chase</option><option value="magic">Magic pressure</option><option value="frontline">Front line</option></select>
<label>Survival <input id="weight" type="range" min="0" max="100" step="5" value="50"> DPS <b id="pct"></b></label>
<svg viewBox="0 0 940 380" id="chart"></svg>
<div id="build"></div>
<label><input id="only" type="checkbox" checked> Pareto frontier only</label>
<div style="overflow:auto"><table><thead><tr><th>Items</th><th>Score</th><th>Total DPS</th><th>Primary DPS</th><th>Pressure ×</th><th>Incoming DPS limit</th><th>Base eHP</th><th>Healed</th><th>Blocked</th><th>Survived</th></tr></thead><tbody id="list"></tbody></table></div>
<p>Score uses the weighted geometric mean relative to the best DPS and highest pressure multiplier. Pressure × is the mean survivable multiple of each scenario’s standard incoming DPS. The limit column averages raw incoming DPS before mitigation. Healed and blocked are measured at standard pressure. Survival reserves the outstanding Death’s Dance damage.</p>
<script>
const data=${JSON.stringify(data)},rank=${rank.toString()},el=id=>document.getElementById(id);
function draw(){
 const m=el('metric').value,w=+el('weight').value,rows=rank(data,+el('gw').value,w/100,m,el('scene').value);
 el('pct').textContent=(100-w)+' / '+w;
 const label=r=>r.ids.map(i=>data.names[i]).join(' · ');
 function axis(k,a,b){const values=rows.map(r=>r[k]),lo=Math.min(...values),hi=Math.max(...values);
 return [r=>a+(b-a)*(r[k]-lo)/(hi-lo||1),i=>lo+(hi-lo)*i/5]}
 const [x,X]=axis('scale',88,903),[y,Y]=axis(m,318,32);
 let html='<text x="15" y="18">DPS</text><text x="390" y="373">Survivable pressure ×</text>';
 for(let i=0;i<=5;i++){
 const u=88+815*i/5,v=318-286*i/5;
 html+='<path stroke="#283d52" d="M'+u+' 23V327 M72 '+v+'H920"/><text x="'+u+'" y="347" text-anchor="middle">'+X(i).toFixed(2)+'</text><text x="62" y="'+(v+5)+'" text-anchor="end">'+Math.round(Y(i))+'</text>'}
 const front=rows.filter(r=>r.front).sort((a,b)=>x(a)-x(b));
 html+='<polyline fill="none" stroke="#52cbbb" points="'+front.map(r=>x(r)+','+y(r)).join(' ')+'"/>';
 for(let i=rows.length-1;i>=0;i--){const r=rows[i];html+='<circle data-i="'+i+'" cx="'+x(r)+'" cy="'+y(r)+'" r="'+(!i?8:r.front?6:4)+'" fill="'+(!i?'#ffcd72':r.front?'#60dec8':'#6789a7')+'"><title>'+label(r)+'</title></circle>'}
 el('chart').innerHTML=html;
 function select(r){el('build').innerHTML='<strong>'+label(r)+'</strong><br>'+Math.round(r[m])+' DPS · '+r.scale.toFixed(2)+'× pressure · '+Math.round(r.limit)+' incoming DPS · '+(100*r.alive).toFixed(1)+'% survived'}
 el('chart').querySelectorAll('circle').forEach(c=>c.onpointerenter=c.onclick=()=>select(rows[c.dataset.i]));
 select(rows[0]);el('list').replaceChildren();
 for(const r of rows){if(el('only').checked&&!r.front)continue;
 const tr=el('list').insertRow();tr.onclick=()=>select(r);
 for(const v of [label(r),r.score.toFixed(2),Math.round(r.dps),Math.round(r.primary),r.scale.toFixed(2),Math.round(r.limit),Math.round(r.ehp),Math.round(r.heal),Math.round(r.shield),(100*r.alive).toFixed(1)+'%'])tr.insertCell().textContent=v}
}
document.oninput=draw;draw();
</script>`);
}
