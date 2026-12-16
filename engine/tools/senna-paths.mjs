import {sim,targets,legal} from './senna-full.mjs';
import {loadGameData} from '../src/load-node.ts';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {items,meta}=loadGameData();
const lines=['# Senna AD · krótkie wymiany i zakupy','',
'PBE '+meta.version.split('+')[0]+'. Support ma Bloodsong i Swifties, ADC Berserkery. Gold pomija te stałe zakupy. Q–AA trafia z 550 w cel z pełnym HP. Pierwsza kolumna obrażeń zakłada 0 Energized, druga 100. W nawiasie przy Manamune podano dodatkową manę z Tear. Pozostałe efekty gotowe, Umbral bez premii za ukrycie. Tarcza to potencjał Eclipse dla Senny.','',
'Front to Q–AA bez ładunku na bruiserze. Przerwy to 20 s DPS na bruiserze od zera Energized. W–Q–AA, potem Q > W > AA. Ataki można zaczynać przez pierwsze 2,5 s na każde 5 s. HP celu wraca do 55% po akcjach i czekaniu. Brak ładowania przez ruch, wyceny zasięgu, odbić, tarcz przeciwnika i korzyści zespołowych. Kryty oczekiwane. Shardy AS, adaptive, HP.','',
'Odtworzenie w engine przez `node --experimental-strip-types --no-warnings tools/senna-paths.mjs`.'];
function stage(role,level,souls,soft,front){
 targets.soft=soft;targets.front=front;
 lines.push('', '## '+role+' · poziom '+level+' · '+souls+' dusz · HP/pancerz '+soft.slice(0,2).join('/')+' i '+front.slice(0,2).join('/'),'',
 '| Zakupy | Gold | Bez ładunku | Gotowe | Front | Przerwy | Tarcza |','|---|---:|---:|---:|---:|---:|---:|');
 return ids=>{
 assert(legal(ids));
 const j={ids,role,level,souls,tear:180,cold:true};
 let shield=0;
 const qa=sim({...j,measure:s=>shield=Math.round(s.shields.filter(x=>x.key==='item:6692').reduce((n,x)=>n+x.amount,0))},'qa');
 const row=[ids.map(i=>items[i].name+(i===3004?' (180)':'')).join(' → '),ids.reduce((a,i)=>a+items[i].price.total,0),qa,sim({...j,cold:false},'qa'),sim(j,'qa','front'),sim(j,'gap','front').d,shield];
 assert(row.slice(1).every(Number.isFinite));
 lines.push('|'+row.join('|')+'|');
 };
}
const soft=[2000,75,50,0],front=[2900,120,75,700];
const add=stage('sup',12,100,soft,front);
const p=[3071,3087,3094,3142,3151,3179,6695,6692,3042,3004,2523,3153,3036,6694,3814,2520,6699,6609,3033,3046,6675];
const pairs=p.flatMap((i,k)=>p.slice(k+1).map(j=>[i,j])).filter(ids=>legal(ids)&&!ids.every(i=>[3042,3004].includes(i)));
pairs.sort((a,b)=>a.reduce((s,i)=>s+items[i].price.total,0)-b.reduce((s,i)=>s+items[i].price.total,0)).forEach(add);
const second=stage('adc',12,70,soft,front);
for(const i of p)if(i!==3087)second([3087,i]);
const third=stage('adc',14,90,[2300,85,50,0],[3400,140,75,850]);
for(const i of [3071,3036,3033,6694])for(const x of [3042,3094,3142,3153,6692,3031,2523,3046,6699,3814])third([3087,i,x]);
const full=stage('adc',18,160,[2850,105,50,0],[4200,170,95,1200]);
for(const pen of [3071,3036,3033,6694])for(const xs of [[3042,3046,3031,3026],[3042,3094,3031,3026],[3042,3046,3031,3153],[3042,3094,3031,3153],[3153,3046,3031,3026],[3042,3142,3814,6695],[3042,3142,3814,6692],[3042,3142,3814,6699],[3042,3094,3814,3026],[3042,3046,3031,2523]])full([3087,pen,...xs]);
writeFileSync('../builds/Senna/paths.md',lines.join('\n')+'\n');
