// Standalone interactive summary of the finalist simulations. Run in engine after aatrox.mjs final.
import {readFileSync,writeFileSync} from 'node:fs';
const dir='../reports/aatrox/';
const z=JSON.parse(readFileSync(dir+'final.json'));
const items=JSON.parse(readFileSync('../data/normalized/pbe/items.json'));
const names={burst:'Voltaic',balanced:'Sterak',sustain:'Sterak + BC',dd:'DD + BC',tank:'Jak’Sho + BC',stride:'Stride',ravenous:'Ravenous',visage:'Visage'};
for(const r of z)r.build=r.items.map(id=>items[id].name).join(' · ');
const slim=z.map(({heals,events,actions,...r})=>r);
writeFileSync(dir+'index.html',`<!doctype html><html lang="pl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Aatrox · PBE 17.1</title>
<style>
*{box-sizing:border-box}body{background:#0d141f;color:#e3edf6;font:15px/1.5 system-ui;margin:0 auto;max-width:1120px;padding:4vw 2vw}h1,h2{line-height:1.2;margin-bottom:10px}h1{font-size:clamp(28px,5vw,46px)}h2{margin-top:42px}p,small{color:#abc0d6}strong,em{color:#efc480;font-style:normal}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;white-space:nowrap}td,th{padding:9px 12px;text-align:right;border-bottom:1px solid #273444}th{font-size:13px;color:#a6bfd3}td:first-child,th:first-child{text-align:left}section{overflow:auto}select,button{background:#223345;color:inherit;padding:8px 10px;border:1px solid #456076;border-radius:5px;font:inherit;cursor:pointer}tr:hover,button:hover{background:#304459}tr.sel{background:#1b3d43}b{color:#63d7bd}#map td{padding:3px}#map button{width:100%;border:0;line-height:1.4;font-size:14px}#map button:hover,#map .focus{outline:2px solid #efc480}label{display:inline-block;margin:4px 12px 10px 0}.note{border-left:3px solid #efc480;padding-left:14px}#kit{min-height:45px}a{color:#63d7bd}
</style><body><strong>PBE 17.1.8474928　 /　 TOP　 /　 LVL 20</strong>
<h1>Aatrox · pierwsze 6 sekund</h1>
<a href="buy.html">Boots + 1–3 items →</a> ·
<a href="joint.html">DPS & survival →</a> ·
<a href="path.html">Item path & armor sweep →</a> ·
<a href="contact.html">Contact windows & multiple targets →</a> ·
<a href="long.html">Dłuższe walki 10–20 s i pierwszy item →</a>
<p>R → Q1 + E → W → AA → aktywka → Q2 → AA → AA → Q3 → AA do końca. Titanic po aktywacji dodaje jeszcze jeden AA. Wszystkie sweet spoty i oba trafienia W. Shardy AS + 2 × skalujące HP.</p>
<h2>Obrażenia i wytrzymałość</h2>
<p>Wybierz wiersz, aby zobaczyć pełny build i porównać buty oraz rotacje. Każdy zestaw ma Plated Steelcaps. Cel ma 6500 HP, 260 pancerza i 155 MR. Przyjmuje i zadaje obrażenia od początku symulacji.</p>
<section><table id="rank"></table></section><p id="kit" class="note"></p>
<small>DMG, leczenie i E przy stałym nacisku 3500 DPS. Leczenie to faktycznie odzyskane HP bez regeneracji. Kolumna E zawiera się w leczeniu. eHP na starcie liczy tylko HP i odporności dla 75% obrażeń fizycznych. Limit to osobny test maksymalnego DPS przed redukcjami przeżytego przez 6 s. GW oznacza redukcję leczenia.</small>
<h2>Buty · limit przychodzącego DPS</h2>
<section><table id="boots"></table></section><p>Standardowo 40% AA, 35% pozostałe fizyczne, 25% magiczne. AD to 65% AA i 35% innych fizycznych. AP to 10% AA, 10% innych fizycznych i 80% magicznych. Kolumna 0 stacków zmienia tylko Gluttonous Greaves. Bez wartości tenacity i dodatkowej rotacji Q.</p>
<h2>Ile AA między Q?</h2>
<label>Aktywka <select id="slot"><option value="first">Po pierwszym AA</option><option value="second">Po pierwszym AA po Q2</option><option value="late">Po pierwszym AA po Q3</option></select></label>
<p>Pierwsze dwie kolumny pokazują zwykłe ataki. Reset Titanica dodaje jeden AA poza tą liczbą. TTK dotyczy celu 4653 HP / 220 armor / 129 MR przy 1800 DPS. Pozostałe kolumny dotyczą celu 6500 HP przy 3500 DPS. Kreska oznacza brak zabójstwa w 6 s.</p>
<section><table id="aa"></table></section>
<h2>Mapa przeciwników · MR 129</h2>
<p>Kliknij pole, aby porównać osiem zestawów. Wygrywa wcześniejsze zabójstwo, a jeśli nikt nie zabija, większy damage. Znak ≈ oznacza przewagę mniejszą niż 0,1 s lub 1% obrażeń. Nacisk 1800 DPS, aktywka po pierwszym AA.</p>
<section><table id="map"></table></section><p id="target"></p><section><table id="grid"></table></section>
<p>To porównanie ośmiu finalistów w jednej rotacji. Przeciwnik jest nieruchomym celem bez własnych tarcz, leczenia i pasywek. Specyfikacja i ograniczenia są w <a href="README.md">notatkach do eksperymentu</a>.</p>
<script>
const data=${JSON.stringify(slim)}, names=${JSON.stringify(names)}, $=id=>document.getElementById(id);
let focus='balanced';
const get=(n,t,b=3047)=>data.filter(x=>x.tag===n+'/'+t&&x.items.at(-1)===b);
const row=(n,t,b)=>get(n,t,b)[0],r=Math.round,tt=x=>x.kill?x.kill.toFixed(3)+' s':'—';
function table(id,head,lines){
 $(id).innerHTML='<thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+lines.map(line=>'<tr>'+line.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody>';
}
function render(){
 let list=Object.keys(names).sort((a,b)=>row(b,'heavy').d6-row(a,'heavy').d6);
 table('rank',['Build','DMG 6 s','HP','eHP','Leczenie','w tym E','Limit','Limit z GW'],list.map(n=>{
 const x=row(n,'heavy');return ['<button>'+names[n]+'</button>',r(x.d6),r(x.hp),r(x.ehp),r(x.healing),r(x.drain),r(row(n,'mix').limit),r(row(n,'gw').limit)]}));
 $('rank').querySelectorAll('tbody tr').forEach((el,i)=>{el.classList.toggle('sel',list[i]===focus);el.onclick=()=>{focus=list[i];render()}});
 $('kit').textContent=row(focus,'mix').build;
 table('boots',['Buty','Standard','AD','AP','GW','0 stacków'],[3047,3111,3008,3158].map(b=>[row(focus,'mix',b).build.split(' · ').at(-1),...['mix','ad','ap','gw','fresh'].map(t=>r(row(focus,t,b).limit))]));
 const filter=t=>get(focus,t).filter(x=>x.slot===$('slot').value||!x.items.includes(3748));
 $('slot').disabled=!row(focus,'mix').items.includes(3748);
 table('aa',['Q1 → Q2','Q2 → Q3','AA łącznie','P','DMG 3 s','DMG 4 s','DMG 6 s','TTK'],filter('heavy').map((x,i)=>[...x.pattern,x.aa,x.p,r(x.d3),r(x.d4),r(x.d6),tt(filter('duel')[i])]));
}
$('slot').onchange=render;render();
const hp=[3500,4653,5500,6500],armor=[100,160,220,280,340],groups=[];
table('map',['HP / armor',...armor],hp.map(h=>[h,...armor.map(a=>{
 const order=Object.keys(names).map(n=>row(n,'grid-'+h+'-'+a)).sort((x,y)=>(x.kill??9)-(y.kill??9)||y.d6-x.d6);
 groups.push(order);const [x,y]=order,n=x.tag.split('/')[0],near=x.kill?y.kill&&y.kill-x.kill<.1:y.d6>.99*x.d6;
 return '<button style="background:'+({burst:'#185464',stride:'#693e53',ravenous:'#5c502f'}[n]||'#344566')+'">'+names[n]+'<br>'+(near?'≈ ':'')+(x.kill?tt(x):r(x.d6)+' dmg')+'</button>';
})]));
const buttons=$('map').querySelectorAll('button');buttons.forEach((b,i)=>b.onclick=()=>{
 buttons.forEach(x=>x.classList.toggle('focus',x===b));$('target').textContent=hp[Math.floor(i/5)]+' HP · '+armor[i%5]+' armor';
 table('grid',['Build','DMG 3 s','DMG 4 s','DMG 6 s','TTK'],groups[i].map(x=>[names[x.tag.split('/')[0]],r(x.d3),r(x.d4),r(x.d6),tt(x)]));
});buttons[7].click();
</script></body></html>`);

