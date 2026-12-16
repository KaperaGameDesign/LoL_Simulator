import {sim,targets} from './senna-full.mjs';
import {loadGameData} from '../src/load-node.ts';
import {writeFileSync} from 'node:fs';
const items=loadGameData().items,rows=[];
for(const [level,souls,core] of [[12,70,[3087]],[14,90,[3087,3071]],[18,160,[3087,3071,3042,3046,3031]],[18,160,[3087,3036,3042,3046,3031]]]){
 targets.soft=level===12?[2000,75,50,0]:level===14?[2300,85,50,0]:[2850,105,50,0];
 targets.front=level===12?[2900,120,75,700]:level===14?[3400,140,75,850]:[4200,170,95,1200];
 for(const i of [3071,3036,3033,3042,3046,3094,2523,3031,3124,6672,6699,3153,3179,6695,3151,2520,3814,6609,6696]){
 if(core.includes(i)||([3033,3036,3071].includes(i)&&core.some(x=>[3033,3036,3071].includes(x))))continue;
 const j={role:'adc',ids:[...core,i],level,souls};
 const v=[sim(j,'qa'),sim({...j,cold:true},'qa'),sim(j,'qa','front'),sim(j,'gap','front').d];
 console.log(level,core[1]??0,i,...v);
 rows.push({...j,name:items[i].name,qa:v[0],cold:v[1],front:v[2],gap:v[3]});
 }
}
writeFileSync('../reports/senna/adc-swap.json',JSON.stringify(rows,null,2))
