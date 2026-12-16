import {readFileSync,writeFileSync} from 'node:fs';
const dir='../reports/aatrox/',{result}=JSON.parse(readFileSync(dir+'buy-screen.json'));
const score=r=>r.dps*r.scale;
const selected=new Map();
function add({ids,boot=3047,noReset}){
  const key=[...ids].sort().join()+'/'+boot+'/'+!!noReset;
  selected.set(key,{ids,boot,noReset});
}
for(const n of [1,2,3]){
  const rows=result.filter(x=>x.ids.length===n).sort((a,b)=>score(b)-score(a));
  console.log(n,rows.length);
  for(const r of rows.slice(0,7))console.log(r.ids.join(),r.boot,Math.round(r.dps),r.scale,Math.round(score(r)));
  rows.slice(0,5).forEach(add);
  rows.filter(r=>!r.ids.includes(3748)).slice(0,3).forEach(add);
  for(const b of [3047,3111,3008,3158])add(rows.find(r=>r.boot===b));
  const best=rows[0];
  if(best.ids.includes(3748))add({...best,noReset:true});
  for(const boot of [3047,3111,3008,3158])add({...best,boot});
}
for(const ids of [[3071],[3161],[6610],[6692],[2501],[6699],[3071,3161],[3071,3053],[3071,2501],[3161,2501],
  [3071,3161,2501],[3071,3161,3053],[3071,3161,6333],[3071,3161,3065],[3161,2501,6694],[3161,2501,3053]])add({ids});
for(const ids of [[3071,3748],[3071,2501,3748],[3161,3748],[3161,2501,3748],[2501,3053,3748],[6694,3748],[3748,3065,2501]]){
  add({ids});add({ids,noReset:true});
}
for(const ids of [[6698],[3074],[3078],[6694],[3053],[2501,6694],[2501,3053],[2501,6698],[3161,6694],[3071,2501,3053],[2501,3053,6694]])add({ids});
for(const boot of [3111,3158,3008])for(const ids of [[3748],[2501,3748],[2501,3053,3748],[2501,6694,3748],[3071,2501,3748]]){
  add({ids,boot});add({ids,boot,noReset:true});
}
console.log(selected.size);
writeFileSync(dir+'buy-list.json',JSON.stringify([...selected.values()]));
