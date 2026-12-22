import { growth, type ChampionData } from './stats.ts';
import type { GameData } from './entities.ts';

// Purchase order, including boots. See builds/TargetPresets.md for assumptions.
export const paths: Record<string, number[]> = {
  Darius:[3142,3111,3742,6333,4401,3053], Mordekaiser:[3116,3047,4633,6653,3065,3075], Nasus:[3078,3158,3110,3065,3075,6665],
  Renekton:[6692,3047,3071,6333,3053,3065], Camille:[3078,3111,3074,6333,3053,3026], Aatrox:[6692,3111,6610,6333,3156,2517],
  Sion:[6664,3047,2502,3075,6665,2501], Malphite:[3068,3047,3075,2504,6665,3110], Skarner:[3084,3111,2502,3065,6665,3075],
  Ahri:[3118,3020,4629,3157,3089,3135], Viktor:[2503,3020,3100,3157,3089,3135], Syndra:[6655,3020,4645,3089,3102,3135],
  Ryze:[6657,3111,3040,2522,3089,3157], Swain:[2503,3111,3116,3157,6653,3065], Anivia:[6657,3020,3118,6653,3157,3089],
  Zed:[6699,3158,2520,3036,6696,3814], Akali:[3146,3020,4645,3157,3089,3135], Katarina:[3100,3020,4645,3157,3089,3135],
  Kaisa:[6672,3006,3124,3302,3115,3157], Jhin:[6697,3009,3046,3031,3036,3094], Caitlyn:[2523,3006,3031,3036,3094,3026],
  Thresh:[3876,3009,3190,3109,3050,3075], Nautilus:[3869,3190,3047,3109,2524,3075], Leona:[3869,3047,3190,3109,3075,2525],
  Lulu:[3870,3504,3158,3222,2065,3107], Nami:[3870,6620,3158,6617,3504,3222], Karma:[3870,6620,3158,6617,3107,6621],
};
export const presets: Record<string,string[]> = {
  Juggernaut:['Darius','Mordekaiser','Nasus'], Bruiser:['Renekton','Camille','Aatrox'], Tank:['Sion','Malphite','Skarner'],
  Mage:['Ahri','Viktor','Syndra'], Battlemage:['Ryze','Swain','Anivia'], Assassin:['Zed','Akali','Katarina'],
  Marksman:['Kaisa','Jhin','Caitlyn'], 'Support tank':['Thresh','Nautilus','Leona'], 'Support enchanter':['Lulu','Nami','Karma'],
};

export function stageFor(ids: number[], items: GameData['items']) {
  return Math.min(6, ids.filter(id => {
    const i = items[id];
    return i && !i.categories?.includes('Consumable') && (i.epicness >= 5 || (i.epicness === 4 && i.categories?.includes('Boots')));
  }).length);
}

type Roster = Record<string, Pick<ChampionData,'stats'>>;
export function profile(name:string, level:number, stage:number, roster:Roster, data:GameData) {
  const stats = roster[name].stats;
  const base = (key:'armor'|'mr'|'hp'|'ad'|'resource') => stats[key].base + growth(level)*stats[key].perLevel;
  const linear = (lo:number, hi:number) => lo + (hi-lo)*(level-1)/17;
  const ult = Number(level>=6)+Number(level>=11)+Number(level>=16);
  const first = [1,4,5,7,9].filter(l=>level>=l).length;
  const second = [2,8,10,12,13].filter(l=>level>=l).length;
  const support = presets['Support tank'].includes(name) || presets['Support enchanter'].includes(name);
  const starter = support ? 3865 : name==='Skarner' ? 0 : presets.Marksman.includes(name) || name==='Zed' ? 1055 :
    [...presets.Mage,...presets.Battlemage].includes(name) ? 1056 : 1054;
  const ids = stage ? paths[name].slice(0,stage) : starter ? [starter] : [];
  const has = (id:number) => ids.includes(id);
  const sum = (k:string) => ids.reduce((n,id)=>n+(data.items[id].stats[k]??0),0);
  const armor=base('armor'), mr=base('mr');
  let bonusArmor=sum('armor'), bonusMr=sum('mr');
  const minutes = 2*(level-1);
  const roa = has(6657) ? [0,0,4,9,10,10,10][stage] : 0;
  let ap=(sum('ap')+4*roa)*(has(3089)?1.3:1);
  const ad=sum('ad');
  const scaling = [...presets.Tank,...presets.Juggernaut,...presets.Bruiser,...presets.Battlemage].includes(name);
  let hp=base('hp')+sum('hp')+(scaling?10*level:65)+10*roa;
  if (name==='Sion' && second) {
    const cs=Math.round(minutes*7.5), large=Math.round(cs*.09);
    hp+=4*(cs-large)+15*(large+Math.floor(minutes/4));
  }
  if (name==='Swain') hp+=15*Math.round(1.5*minutes);
  if (has(3084)) hp+=[0,0,50,130,220,320,430][stage];
  if (name==='Nasus' && ult) {
    hp+=150+150*ult;
    bonusArmor+=25+15*ult;
    bonusMr+=25+15*ult;
  }
  if (name==='Renekton' && ult) hp+=100+200*ult;
  if (['Darius','Mordekaiser','Sion','Malphite','Skarner','Nasus'].includes(name)) {
    const units=minutes*9;
    hp=(hp+3*Math.floor(units/8))*(units>=120?1.035:1);
  }
  if (['Mordekaiser','Sion','Skarner'].includes(name) && minutes>=12) {
    bonusArmor+=(armor+bonusArmor+8)*.03+8;
    bonusMr+=(mr+bonusMr+8)*.03+8;
  }
  if (has(6665)) { bonusArmor*=1.3; bonusMr*=1.3; }
  const souls=Math.round(2.5*minutes);
  if (name==='Thresh') bonusArmor+=souls;
  if (name==='Leona' && level>=2) {
    bonusArmor+=12.5+7.5*first+.2*bonusArmor;
    bonusMr+=12.5+7.5*first+.2*bonusMr;
  }
  if (name==='Malphite' && second) bonusArmor+=(armor+bonusArmor)*(.05+.05*second);
  if (has(2525)) hp+=linear(100,300);
  const bonusHp=hp-base('hp');
  // One available defensive cast. A heal is a buffer, never %HP damage scaling.
  let shield=0;
  switch(name) {
    case 'Mordekaiser': if(level>=3) shield=.30*hp; break;
    case 'Camille': shield=(level>=13?.20:level>=7?.15:.10)*hp; break;
    case 'Sion': if(second) shield=45+15*second+(.06+.02*second)*hp; break;
    case 'Malphite': shield=.1*hp; break;
    case 'Skarner': if(level>=2) shield=.08*hp; break;
    case 'Viktor': shield=(linear(30,130)+.2*ap)*(level>=12?1.6:1); break;
    case 'Kaisa': if(ult) shield=50+50*ult+(.45+.45*ult)*(base('ad')+ad)+1.2*ap; break;
    case 'Thresh': if(second) shield=30+20*second+2*souls; break;
    case 'Nautilus': if(second) shield=40+10*second+(.07+.01*second)*hp; break;
    case 'Lulu': shield=30+40*first+.5*ap; break;
    case 'Nami': shield=30+25*first+.4*ap; break;
    case 'Karma': if(second) shield=30+50*second+45+40*ult+1.05*ap; break;
  }
  if(has(3040)) {
    const mana=sum('mana')+30*roa;
    ap+=.02*mana*(has(3089)?1.3:1);
    shield+=linear(50,230)+.15*(base('resource')+mana)*(1+.001*ap);
  }
  if(has(3053)) shield+=.6*bonusHp;
  let magicShield=0;
  if(has(3156)) magicShield=200+1.5*ad;
  if(has(2504)) magicShield=.15*hp;
  if(has(3190)) shield+=linear(290,360);
  if(has(3107)) shield+=linear(150,350);
  if(has(2525)) shield+=.95*(linear(100,400)+1.75*(bonusArmor+bonusMr));
  shield*=(1+sum('healShieldPower'))*(has(3065)?1.25:1);
  return {hp,bonusHp,armor,bonusArmor,mr,bonusMr,shield,magicShield};
}

// Only immutable numeric inputs are shared. Each simulation makes its own target.
export function presetResolver(roster:Roster, data:GameData) {
  const cache = new Map<string,ReturnType<typeof profile>>();
  return (key:string, level:number, ids:number[]) => {
    const stage=stageFor(ids,data.items);
    const id=key+'/'+level+'/'+stage;
    let target=cache.get(id);
    if (!target) {
      const group=presets[key].map(name=>profile(name,level,stage,roster,data));
      target={...group[0]};
      for (const k of Object.keys(target) as (keyof typeof target)[]) {
        target[k]=group.reduce((n,t)=>n+t[k],0)/group.length;
      }
      cache.set(id,target);
    }
    return target;
  };
}
