import { gameSettings, gamePreset } from './gameConfig'
import { games } from '../data/games'
import { selectedBank, textAdventure } from './materials'

export const duels=['arcade','tug','blitz','flags']
export const difficulty={easy:'入门',normal:'标准',hard:'挑战'}
export const hasWin=id=>[...duels,'race','orbit'].includes(id)
export const winLabel=id=>id==='race'?'获得第一名':['arcade','orbit'].includes(id)?'通过全部关卡':'赢得比赛'
export const gameName=id=>games.find(g=>g.id===id)?.name
export const modes=id=>({
  orbit:['keys'],quest:['text'],race:['text'],reef:['words'],bomb:['words'],garden:['words'],flags:['words'],
  mole:['words','keys'],space:['words','keys'],crush:['words','keys'],
}[id] || ['words','text'])
export const modeNames={keys:'键位',words:'词库',text:'文稿'}
export const roundChoices=id=>({arcade:[3,5],flags:[3,5],reef:[1,3,5],tug:[1,3,5],blitz:[1,3,5]})[id] || []
export const roundUnit=id=>id==='arcade'?'关':id==='reef'?'层':'局'
export function gameDefaults(id='tug'){
  const mode=modes(id)[0]
  const minScore=({flags:20,tug:30,blitz:30,arcade:50,orbit:30,reef:30,quest:80,race:30})[id]||100
  return {id,mode,lang:mode==='keys'?'letters':['reef','bomb'].includes(id)?'en':'zh',level:'normal',
    rounds:roundChoices(id).includes(3)?3:1,minScore,minAccuracy:80,requireWin:false,selection:null}
}
export function gameSummary(g){
  const count=roundChoices(g.id).length?' · '+g.rounds+roundUnit(g.id):''
  const time=['garden','mole'].includes(g.id)?' · '+g.settings.seconds+' 秒':''
  return gameName(g.id)+' · '+difficulty[g.level]+count+time+' · '+({zh:'中文',en:'英文',letters:'键位'})[g.lang]
}
export function segmentAccuracy(level){
  return {easy:80,normal:90,hard:95}[level] ?? 90
}
export function scoringHint(g){
  return {
    tug:'答对一题得 10 分，多局累计积分。',
    blitz:'普通星 10 分，金星 20 分，多局累计积分。',
    flags:'每插一面旗得 10 分，多局累计积分。',
    arcade:'普攻 10 分，大招 20 分，击倒额外加 30 分。',
    reef:'每颗珍珠最高 25 分，使用提示会影响得分。',
    orbit:'按记忆序列长度和剩余生命计分。',
    race:'速度乘以准确率，每超过一名电脑对手另加 50 分。',
    quest:'每段准确率达到 '+segmentAccuracy(g.level)+'% 才能前进，每段最高 100 分。',
    garden:'按答对的字数计分，连续答对有额外加分。',
    mole:'每击中一只地鼠，按目标长度每个字符加 10 分。',
    space:'击落敌机得分，积分与准确率都达标后自动结算。',
    crush:'消除方块得分，积分与准确率都达标后自动结算。',
    bomb:'按关卡和剩余引线计分，积分与准确率都达标后自动结算。',
  }[g.id]
}
export function goals(g){
  return [g.minScore+' 分',g.minAccuracy?'准确率 ≥ '+g.minAccuracy+'%':'',g.requireWin?winLabel(g.id):''].filter(Boolean).join(' · ')
}
export async function assignmentSnapshot(form){
  const {selection,stored,...g}=form
  if(!Number.isInteger(g.minScore)||g.minScore<1||g.minScore>999999||!Number.isInteger(g.minAccuracy)||g.minAccuracy<0||g.minAccuracy>100)
    throw Error('请填写有效的积分和准确率要求')
  const base=gameSettings(g.id)
  g.settings=g.level==='normal'?base:gamePreset(g.id,g.level,base)
  if(g.id==='race')delete g.settings.textId
  if(g.id==='quest')g.settings.segmentAccuracy=segmentAccuracy(g.level)
  let material=stored
  if(!material){
    if(g.mode==='text'){
      if(!selection?.content?.trim()||selection.lang!==g.lang)throw Error('请选择与任务语言一致的文稿')
      material={title:selection.title,content:selection.content,kind:'text',lang:g.lang}
      if(!textAdventure(material).segments.length)throw Error('文稿没有可用的句子')
    }else if(g.mode==='words'){
      const bank=await selectedBank(selection,g.lang,g.id)
      const words=bank?.[g.lang] || []
      if(!words.length || (g.id==='flags' && words.length<9))throw Error('可用词条不足，请更换词库')
      const title=selection?.title || (['phrases','publicPhrases'].includes(selection)?'英文短语':g.lang==='zh'?'中文词语':'英文单词')
      material={title,kind:'words',lang:g.lang,content:words.map(w=>g.lang==='zh'?w:w+'\t'+bank.enMap[w]).join('\n')}
    }else material={title:g.id==='orbit'?'基准键位记忆':'英文字母',kind:'keys'}
  }
  const max=({reef:()=>g.settings.total*g.rounds*25,quest:()=>textAdventure(material).paragraphs.length*100,flags:()=>g.rounds*90,
    blitz:()=>g.rounds*(g.settings.goal+1)*10,orbit:()=>Array.from({length:g.settings.stages},(_,i)=>(3+Math.floor(i/2))*10+g.settings.lives*5).reduce((a,b)=>a+b)
  })[g.id]?.()
  if(max && g.minScore>max)throw Error('当前模式最多可获得 '+max+' 分，请降低积分要求')
  if(new Blob([JSON.stringify(material)]).size>1900000)throw Error('资料过大，请缩减到 1.9 MB 以内')
  g.title=material.title
  return {config:g,material}
}
export function gameResult(score,stats){
  const seconds=Math.max(0,Math.round(stats.durationSec||0))
  return {gameScore:Math.round(score),gameWon:stats.won??null,accuracy:score?Number(stats.accuracy)||0:0,
    durationSec:seconds,activeSec:seconds,errors:stats.errors||0,cpm:0,wpm:0}
}
export function gameStatus(record){
  return !record?'未提交':record.completed?'已达标':'未达标'
}
export function gameRoster(assigned,records,people,best){
  const counts=new Map(), results=new Map(best.map(r=>[r.student_id,r]))
  for(const r of records)counts.set(r.student_id,(counts.get(r.student_id)||0)+1)
  return assigned.map(({student_id:id})=>({id,person:people[id],record:results.get(id),count:counts.get(id)||0}))
    .sort((a,b)=>Number(!!b.record?.completed)-Number(!!a.record?.completed)||(b.record?.game_score??-1)-(a.record?.game_score??-1))
}
