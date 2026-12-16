// Run from engine after full, swap, lane, tri and final.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='../reports/aatrox/',load=n=>JSON.parse(readFileSync(dir+n+'.json'));
const base=load('long'),wide=load('swap'),final=load('long-final'),lane=load('lane');
const key=x=>x.items.slice().sort().join(',');
const builds=new Map([...base,...wide].map(x=>[key(x),x]));
assert.equal(base.length,24288);
assert.equal(builds.size,25140);
const info=JSON.parse(readFileSync('../data/normalized/pbe/items.json'));
const names=Object.fromEntries([...new Set([...builds.values()].flatMap(x=>x.items))].map(id=>[id,info[id].name]));
const cases=final.filter(x=>x.style==='weave'&&!x.tag.includes('/')).map(x=>{
  assert.deepEqual(x.points,builds.get(key(x)).points);
  const limit=t=>final.find(y=>y.tag===x.tag+'/'+t&&y.items.at(-1)===x.items.at(-1)).limit;
  return {items:x.items,ehp:x.ehp,p:x.points,l:['limit10','limit15','limit20','gw'].map(limit),casts:x.casts};
});
const all=[...builds.values()].map(x=>[x.items,x.ehp,x.points.map(p=>[p.damage,p.heal,p.q,p.aa,p.p])]);
const early=lane.filter(x=>x.tag==='10-dummy').map(x=>[x.items[0],x.style,x.hp,...x.points.map(p=>p.damage)]);
writeFileSync(dir+'long.html',`<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Aatrox · długie walki</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1150px;background:#0c1420;color:#e3edf6;padding:32px 3%;font:15px/1.5 system-ui}h1{font-size:clamp(28px,4vw,48px);line-height:1.1;margin:18px 0}h2{margin:38px 0 6px}p,label{color:#afc3d9}strong,a{color:#f2c782}section{overflow:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{font-size:14px;text-align:right;padding:8px 10px;border-bottom:1px solid #293648;white-space:nowrap}td:first-child,th:first-child{text-align:left;white-space:normal;min-width:215px}th{color:#a7bed3}td:nth-child(2){color:#7ee4d0;font-weight:bold}tr:hover{background:#1b3341}select{color:white;background:#1a293c;border:1px solid #36526c;padding:8px;border-radius:6px;margin:6px 6px 6px 0}label{display:inline-block}svg{width:100%;background:#101f2e;border-radius:12px;margin:12px 0}circle{cursor:pointer;stroke:#0c1420;stroke-width:1}circle:hover{stroke:white;stroke-width:3}#selected{border-left:3px solid #7ee4d0;padding-left:14px;min-height:110px}small{color:#a8bed4}
</style><body><strong>PBE 17.1.8474928　 /　 TOP　 /　 LVL 20</strong>
<h1>Aatrox · kolejne rotacje</h1>
<p>R na start, E podczas Q, W z przyciągnięciem, AA między Q i w przerwach. Aktywka po AA, gdy jest gotowa. AS i dwa shardy skalującego HP. Odnawialny cel 6500 HP, 260 pancerza, 155 MR. Aatrox przyjmuje 1400 DPS przed redukcjami.</p>
<label>Czas <select id="time"><option>10</option><option>15</option><option selected>20</option></select></label>
<h2>Obrażenia a przeżywalność</h2>
<p>Każdy punkt to jeden z 76 finalistów. Kliknij go, żeby zobaczyć build i kolejność użycia umiejętności. Bursztynowe punkty wyznaczają front Pareto w tej grupie.</p>
<svg id="plot" viewBox="0 0 960 340" role="img" aria-label="Obrażenia i maksymalny przychodzący DPS"></svg>
<div id="selected"></div>
<h2>Ranking buildów</h2>
<p>25 140 różnych zestawów. Pełna oryginalna pula i wybrane podmiany na Profane Hydra, Experimental Hexplate lub Hullbreaker. Poniższe filtry dotyczą tylko tabeli. Leczenie to faktycznie odzyskane HP bez regeneracji.</p>
<label>Wymagany <select id="inc"></select></label><label>Wyklucz <select id="exc"></select></label><label>Buty <select id="boot"></select></label><label>Min. eHP <select id="min"><option>0</option><option>10000</option><option>12000</option><option>13000</option><option>15000</option></select></label>
<p id="count"></p><section><table id="rank"></table></section>
<h2>Pierwszy item · poziom 9</h2>
<p>Cel 2000 HP / 72 armor / 46 MR, nacisk 350 DPS. Alacrity 10. Ceny ukończonych przedmiotów są różne. Przy ograniczonym kontakcie Aatrox wykonuje tylko jeden zwykły AA po każdej serii Q. Titanic może dodać reset.</p>
<select id="style"><option value="weave">AA między Q i podczas CD</option><option value="double">Dwa AA między Q</option><option value="fast">AA tylko podczas CD serii</option><option value="poke">Ograniczony kontakt</option></select>
<section><table id="lane"></table></section>
<p><a href="long.md">Metoda i wyniki</a> · <a href="index.html">Pierwsze 6 sekund</a></p>
<script>
const all=${JSON.stringify(all)},cases=${JSON.stringify(cases)},names=${JSON.stringify(names)},early=${JSON.stringify(early)},$=id=>document.getElementById(id);
const gear=items=>items.map(x=>names[x]).join(' · ');
const options=ids=>'<option value="0">Dowolny</option>'+ids.map(id=>'<option value="'+id+'">'+names[id]+'</option>').join('');
const boots=[3047,3158,3008,3111];$('inc').innerHTML=$('exc').innerHTML=options(Object.keys(names).filter(x=>!boots.includes(+x)).sort((a,b)=>names[a].localeCompare(names[b])));$('boot').innerHTML=options(boots);
function table(id,head,lines){
 $(id).innerHTML='<thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+lines.map(line=>'<tr>'+line.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody>';
}
const idx=()=>($('time').value-10)/5;
function rank(){
 const i=idx(),inc=+$('inc').value,exc=+$('exc').value,b=+$('boot').value;
 const a=all.filter(([ids,h])=>(!b||ids.at(-1)===b)&&(!inc||ids.includes(inc))&&!ids.includes(exc)&&h>=+$('min').value).sort((a,b)=>b[2][i][0]-a[2][i][0]||b[1]-a[1]);
 $('count').textContent='Pokazano '+Math.min(15,a.length)+' z '+a.length+' buildów';
 table('rank',['Zestaw','DMG','Leczenie','Q','AA','P','eHP'],a.slice(0,15).map(([ids,h,p])=>[gear(ids),...p[i],h]));
}
function plot(){
 const i=idx(),d=x=>x.p[i].damage,l=x=>x.l[i],top=Math.ceil(Math.max(...cases.map(d))/1000)*1000,bot=Math.floor(Math.min(...cases.map(d))/1000)*1000;
 const hi=Math.ceil(Math.max(...cases.map(l))/500)*500,lo=Math.floor(Math.min(...cases.map(l))/500)*500;
 let html='<g fill="#bcd0df" font-size="14"><text x="12" y="21">DMG</text><text x="485" y="330" text-anchor="middle">Maksymalny przychodzący DPS przed redukcjami</text>';
 for(let k=0;k<=4;k++)html+='<path stroke="#314459" d="M75 '+(280-k*62)+'H920"/><text x="12" y="'+(285-k*62)+'">'+(bot+(top-bot)*k/4)+'</text><text x="'+(75+k*211)+'" y="302" text-anchor="middle">'+(lo+(hi-lo)*k/4)+'</text>';
 $('plot').innerHTML=html+'</g>'+cases.map(x=>{
 const pareto=!cases.some(y=>d(y)>=d(x)&&l(y)>=l(x)&&(d(y)>d(x)||l(y)>l(x)));
 return '<circle r="6" fill="'+(pareto?'#ffbf6a':'#5bcbbf')+'" cx="'+(75+844*(l(x)-lo)/(hi-lo))+'" cy="'+(280-248*(d(x)-bot)/(top-bot))+'"><title>'+gear(x.items)+' · '+d(x)+' DMG · '+l(x)+' DPS</title></circle>';
 }).join('');
 const pick=x=>{
 const p=x.p[i];$('selected').innerHTML='<strong>'+gear(x.items)+'</strong><br>'+d(x)+' DMG · '+l(x)+' limit DPS · '+x.ehp+' eHP · '+p.heal+' HP odzyskane, w tym '+p.drain+' z E · '+p.p+' × pasywka · '+p.aa+' × AA<br><small>'+x.casts.filter(([t,n])=>t<p.t&&!n.startsWith('AA')).map(([t,n])=>t.toFixed(2)+' '+n.split(' ')[0]).join('　')+'</small>';
 };
 $('plot').querySelectorAll('circle').forEach((el,k)=>el.onclick=()=>pick(cases[k]));
 pick(cases[0]);
}
function lane(){table('lane',['Item','DMG 3 s','DMG 6 s','DMG 10 s','HP'],early.filter(x=>x[1]===$('style').value).sort((a,b)=>b[3]-a[3]).map(([id,s,h,...d])=>[names[id],...d,h]))}
$('time').onchange=()=>{rank();plot()};for(const k of ['inc','exc','boot','min'])$(k).onchange=rank;
$('style').onchange=lane;rank();plot();lane();
</script></body></html>`);

