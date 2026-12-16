import {readFileSync,writeFileSync} from 'node:fs';
import {loadGameData} from '../src/load-node.ts';
import assert from 'node:assert/strict';
const data=loadGameData(),dir='../reports/senna/';
const {sup,adc,pool}=JSON.parse(readFileSync(dir+'full.json'));
const fields=['p','r','cold','coldR','five','ten','d','soft','tank','gap','two','aa','q'];
const rebase=process.argv.includes('--souls');
const newer=rebase?JSON.parse(readFileSync(dir+'full-souls.json')):null;
const datasets=(rebase?[newer.sup,newer.adc,sup,adc]:[sup,adc]).map((x,i)=>{
 assert.equal(new Set(x.rows.map(r=>r.ids.join())).size,x.rows.length);
 return x.rows.map(r=>{
  assert(r.ids.length===(i%2?6:4)&&fields.every(f=>Number.isFinite(r[f])));
  return [r.ids,...fields.map(f=>r[f]),r.ids.reduce((s,id)=>s+data.items[id].price.total,0)];
 });
});
const names=Object.fromEntries(pool.map(id=>[id,data.items[id].name]));
writeFileSync(dir+(rebase?'compare-souls.html':'compare.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Senna · Full builds</title><style>
*{box-sizing:border-box}body{background:#09141e;color:#e3edf2;font:14px system-ui;margin:clamp(12px,3vw,48px)}
h1{font-size:30px;margin:6px 0} small,b{color:#69dcca} p{color:#b4c6d5;max-width:970px;line-height:1.55}
section{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:15px 0}
input,select,button{color:inherit;background:#182c3d;padding:9px;border:1px solid #335064;border-radius:5px;font:inherit;accent-color:#69dcca}
button,select,th{cursor:pointer}button:hover,tr:hover{background:#233b4c}
div{max-height:66vh;overflow:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;font-size:13px}
th,td{text-align:right;padding:10px 8px;border-bottom:1px solid #263948}th{position:sticky;top:0;background:#173044;white-space:nowrap}td:first-child,th:first-child{text-align:left;min-width:305px}
td:first-child{line-height:1.6}td button{float:left;margin-right:8px;padding:4px 8px} .sel{color:#ffdc95}.pin{background:#123338}
</style><small>PBE 17.1.8474928　 /　 LEVEL 18</small><h1>Senna · Full builds</h1>
<section><select id="role">${rebase?'<option>Support · Bloodsong + Swifties · 200 souls</option><option>ADC · Berserker’s Greaves · 160 souls</option>':''}<option>Support · Bloodsong + Swifties · 160 souls</option><option>ADC · Berserker’s Greaves · 120 souls</option></select>
<input type="search" id="search" size="35" placeholder="Require items, e.g. blade, dominik">
<select id="exclude"><option value="">Exclude an item</option></select>
<button id="clear">Reset</button></section>
<section><label>Front DPS <input id="weight" type="range" min="0" max="100" step="5" value="50"> Poke</label><b id="share"></b> <span id="count"></span>
<button id="prev">Previous</button><button id="next">Next</button></section>
<p>Click headers to sort. Pin builds with +. Score weights each metric as a percentage of the best observed value in this role. Poke = W → Q → AA. +R includes R. Cold starts without Energized. Gold excludes fixed items.</p>
<div id="box"><table><thead id="head"></thead><tbody id="body"></tbody></table></div>
<p>5s, 10s, Front, Gaps and 2/Q use a bruiser (4200 HP, 170 armor). Front, Soft (2850/105) and Tank (5650/258) show 20s DPS. Gaps restrict AA starts to 2.5s per 5s. 2/Q allows at most two attacks after each Q. AA and Q count uninterrupted casts. Sustained tests reset target health to 55% after actions and waits. Poke uses a full-health soft target and includes overkill. Expected crit, one enemy, no movement. Sampled builds only.</p>
<script>
const data=${JSON.stringify(datasets)},names=${JSON.stringify(names)},$=id=>document.getElementById(id);
const labels=['Items','Poke','+R','Cold','Cold +R','5s','10s','Front','Soft','Tank','Gaps','2/Q','AA','Q','Gold','Score'];
let rows,sort=15,dir=-1,page=0,pins=new Set(),mp,md;
for(const [id,n] of Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1])))$('exclude').add(new Option(n,id));
function reset(){
 rows=data[$('role').selectedIndex];pins.clear();page=0;sort=15;dir=-1;
 mp=Math.max(...rows.map(r=>r[1]));md=Math.max(...rows.map(r=>r[7]));
 $('search').value='';$('exclude').value='';$('weight').value=50;render()
}
function render(){
 const w=+$('weight').value;
 const terms=$('search').value.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
 const pick=rows.filter(r=>!r[0].includes(+$('exclude').value)&&terms.every(t=>r[0].some(id=>names[id].toLowerCase().includes(t))));
 for(const r of rows)r[15]=+(r[1]/mp*w+r[7]/md*(100-w)).toFixed(2);
 pick.sort((a,b)=>dir*(a[sort]-b[sort]));
 const last=Math.max(0,Math.ceil(pick.length/50)-1);page=Math.min(page,last);
 $('share').textContent=(100-w)+'% DPS / '+w+'% poke';
 $('count').textContent=pick.length+' builds · page '+(page+1)+' / '+(last+1);
 $('prev').disabled=!page;$('next').disabled=page===last;
 $('head').innerHTML='<tr>'+labels.map((n,i)=>'<th class="'+(sort===i?'sel':'')+'">'+n+(sort===i?(dir>0?' ↑':' ↓'):'')+'</th>').join('')+'</tr>';
 Array.from($('head').querySelectorAll('th')).forEach((el,i)=>el.onclick=()=>{if(i){dir=sort===i?-dir:-1;sort=i;page=0;render()}});
 const visible=[...new Set([...pins,...pick.slice(page*50,page*50+50)])];
 $('body').innerHTML=visible.map(r=>'<tr class="'+(pins.has(r)?'pin':'')+'"><td><button>'+(pins.has(r)?'−':'+')+'</button>'+r[0].map(id=>names[id]).join(' · ')+'</td>'+r.slice(1).map((v,i)=>'<td class="'+(i+1===sort?'sel':'')+'">'+v+'</td>').join('')+'</tr>').join('');
 Array.from($('body').querySelectorAll('button')).forEach((el,i)=>el.onclick=()=>{const r=visible[i];if(pins.has(r))pins.delete(r);else pins.add(r);render()});
 $('box').scrollTop=0;
}
$('role').onchange=reset;$('clear').onclick=reset;
$('search').oninput=$('exclude').onchange=()=>{page=0;render()};
$('weight').oninput=()=>{sort=15;dir=-1;page=0;render()};
$('prev').onclick=()=>{page--;render()};$('next').onclick=()=>{page++;render()};reset()
</script></html>`);
