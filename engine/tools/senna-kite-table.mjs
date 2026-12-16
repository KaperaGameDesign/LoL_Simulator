import {readFileSync,writeFileSync} from 'node:fs';
import {loadGameData} from '../src/load-node.ts';
const dir='../reports/senna/',rows=JSON.parse(readFileSync(dir+'kite.json')),items=loadGameData().items;
const names=Object.fromEntries([...new Set(rows.flatMap(r=>r.ids))].map(i=>[i,items[i].name]));
writeFileSync(dir+'kite.html',`<!doctype html><meta charset="utf-8"><title>Senna · Q + AA</title>
<style>body{background:#10141e;color:#edf4ff;font:16px system-ui;margin:4%}select,input,button{background:#1d2739;color:white;font:inherit;padding:8px;border:1px solid #49566b}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:right;border-bottom:1px solid #283449}td:first-child,th:first-child{text-align:left}th{cursor:pointer;color:#79e6cf;position:sticky;top:0;background:#10141e}p{color:#b4c5db}tr:hover{background:#1d2739}</style>
<h1>Senna · Q + AA</h1><p>Support includes Bloodsong and Swifties. ADC includes Berserker’s Greaves. Fixed slots excluded from gold. Select a stage, then set a maximum cost. Click headers to sort.</p>
<select id="stage"><option>Support 9 · 60 souls</option><option selected>Support 12 · 100 souls</option><option>Support 15 · 150 souls</option><option>Support 18 · 200 souls</option><option>ADC 18 · 160 souls</option></select>
<label> Gold <input type=number id="gold" value=6000 step=50></label> <input id="query" placeholder="Include e.g. umbral, fang">
<p>Q + AA starts charged. Cold starts uncharged. Front uses a bruiser. Gaps = 20s bruiser DPS with 2.5s attack windows every 5s. No bounce targets or movement. Compare within a stage.</p>
<button id="prev">Previous</button> <span id="count"></span> <button id="next">Next</button>
<table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table>
<script>
const data=${JSON.stringify(rows.map(r=>[r.ids,r.cost,r.qa,r.cold,r.front,r.gap,r.role==='adc'?4:[9,12,15,18].indexOf(r.level)]))},names=${JSON.stringify(names)},el=id=>document.getElementById(id);
let sort=2,dir=-1,page=0;
function render(){
 const terms=el('query').value.toLowerCase().split(',').map(s=>s.trim());
 const rs=data.filter(r=>r[6]===el('stage').selectedIndex&&r[1]<=+el('gold').value&&terms.every(t=>r[0].some(i=>names[i].toLowerCase().includes(t)))).sort((a,b)=>dir*(a[sort]-b[sort]));
 el('head').innerHTML=['Items','Gold','Q + AA','Cold','Front','Gaps'].map((h,i)=>'<th>'+h+(i===sort?(dir<0?' ↓':' ↑'):'')+'</th>').join('');
 [...el('head').children].forEach((h,i)=>h.onclick=()=>{if(i){dir=i===sort?-dir:-1;sort=i;page=0;render()}});
 el('body').innerHTML=rs.slice(page*50,page*50+50).map(r=>'<tr><td>'+r[0].map(i=>names[i]).join(' · ')+'</td><td>'+r.slice(1,6).join('</td><td>')+'</td></tr>').join('');
 el('count').textContent=rs.length+' builds · page '+(page+1);el('prev').disabled=!page;el('next').disabled=(page+1)*50>=rs.length;
}
el('stage').onchange=()=>{el('gold').value=[3000,6000,9000,13000,21000][el('stage').selectedIndex];page=0;render()};
el('query').oninput=el('gold').oninput=()=>{page=0;render()};
el('prev').onclick=()=>{page--;render()};el('next').onclick=()=>{page++;render()};render()
</script>`);
