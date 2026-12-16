from pathlib import Path
import json
old=Path('archive/2026-12-16_before-refresh')
base=Path('data/normalized/pbe')
out=Path('reports/pbe-8483856')
load=lambda p:json.loads(p.read_bytes())
import sys
sys.stdout=(out/'diff.txt').open('w',encoding='utf8')
def diff(a,b,k):
 if a==b:return
 if isinstance(a,dict) and isinstance(b,dict):
  for i in sorted(a.keys()|b.keys()):diff(a.get(i),b.get(i),k+'.'+i)
 elif isinstance(a,list) and isinstance(b,list) and len(a)==len(b) and any(isinstance(i,dict) for i in a):
  for j,(u,v) in enumerate(zip(a,b)):diff(u,v,k+'.'+str(j))
 else: print(k,str(a)[:135],'=>',str(b)[:135])
for f in ['items','runes','summoners','strings']:
 p=base/(f+'.json');a=load(old/p);b=load(out/p)
 if f=='runes':a,b=a['perks'],b['perks']
 for i in sorted(a.keys()|b.keys()):
  if a.get(i)!=b.get(i):
   if f=='strings':print(i);continue
   diff(a.get(i),b.get(i),f+' '+i+' '+(b.get(i) or a[i]).get('name',''))
for p in sorted((base/'champions').glob('*.json')):diff(load(old/p),load(out/p),p.stem)
