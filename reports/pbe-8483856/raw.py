import sys; sys.stdout=open('reports/pbe-8483856/raw.txt','w',encoding='utf8')
from pathlib import Path
import json
old=Path('archive/2026-12-16_before-refresh')
out=Path('reports/pbe-8483856')
load=lambda p:json.loads(p.read_bytes())
def diff(a,b,k):
 if a==b:return
 if isinstance(a,dict) and isinstance(b,dict):
  for i in sorted(a.keys()|b.keys()):diff(a.get(i),b.get(i),k+'.'+i)
 elif isinstance(a,list) and isinstance(b,list) and len(a)==len(b) and any(isinstance(i,dict) for i in a):
  for j,(u,v) in enumerate(zip(a,b)):diff(u,v,k+'.'+str(j))
 else: print(k,str(a)[:45],'=>',str(b)[:45])

for p in Path("data/cdragon/pbe/game").rglob("*.bin.json"):
 if not (out/p).exists() or (old/p).read_bytes()==(out/p).read_bytes():continue
 diff(load(old/p),load(out/p),p.name.split('.')[0])

