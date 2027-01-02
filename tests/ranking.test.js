import { expect, it } from 'vitest'
import { bounds, buildRanking, eligible, speedOf, targetLabel } from '../src/lib/ranking'
import { studentProgress } from '../src/lib/studentProgress'

const now = new Date(2026,2,2,12).getTime()
const at = offset => new Date(now+offset).toISOString()
const users = ['a','b','c'].map(id => ({ id,role:id==='c'?'teacher':'student',class_id:id }))
const practice = (overrides={}) => ({
  user_id:'a',created_at:at(-1),kind:'practice',lang:'zh',duration_sec:60,cpm:60,accuracy:100,...overrides,
})
const task = (overrides={}) => ({
  student_id:'a',submitted_at:at(-2),task_id:'t',lang:'zh',completed:true,cpm:45,accuracy:98,score:80,...overrides,
})
const rank = (records,options={}) => buildRanking({users,records,now,board:'global',lang:'zh',period:'week',metric:'speed',...options})

it('三种指标分别选取真实的一次练习，不拼接最高速度与准确率', () => {
  const runs = [practice({cpm:90,accuracy:60}),practice(),task({cpm:80,accuracy:95})]
  expect(rank(runs)[0]).toMatchObject({speed:90,accuracy:60,composite:54})
  expect(rank(runs,{metric:'accuracy'})[0]).toMatchObject({speed:60,accuracy:100})
  expect(rank(runs,{metric:'composite'})[0]).toMatchObject({speed:80,accuracy:95,composite:76})
})
it('同速优先准确率，同准确率优先速度，首页同步个人最佳', () => {
  const runs = [practice({accuracy:99.8}),practice({user_id:'b'}),practice({cpm:58})]
  expect(rank(runs).map(r=>r.user.id)).toEqual(['b','a'])
  expect(rank(runs,{metric:'accuracy'}).map(r=>r.user.id)).toEqual(['b','a'])
  runs.push(practice({created_at:at(-10)}),practice({duration_sec:0,cpm:600}))
  expect(studentProgress(runs.filter(r=>r.user_id==='a'),[],[],now).best.zh).toMatchObject({accuracy:100,speed:60})
})
it('英文只使用 WPM，兼容旧版独立取整和缺失值，跨语言统一为 CPM', () => {
  const en = practice({lang:'en',cpm:123,wpm:25})
  expect(speedOf(en)).toBe(25)
  expect(speedOf({...en,wpm:0})).toBe(24.6)
  expect(speedOf({...en,wpm:123})).toBe(24.6)
  expect(rank([en])).toHaveLength(0)
  expect(rank([en],{lang:'en'})[0].speed).toBe(25)
  expect(rank([en,practice()],{lang:'all'})[0].speed).toBe(123)
})
it('速度榜排除未完成、暂停结束、异常、未来及过短记录', () => {
  const invalid = [
    task({completed:false}),task({ended_paused:true}),task({cpm:1320}),practice({cpm:0}),
    practice({accuracy:101}),practice({errors:1}),practice({kind:'game'}),practice({duration_sec:9.999}),
    practice({created_at:at(10)}),practice({created_at:'x'}),
  ]
  expect(rank(invalid)).toHaveLength(0)
  expect(eligible(practice({duration_sec:10,cpm:600}))).toBe(true)
})
it('可见学生和班级筛选生效，超过一千条后仍取到最后一条最佳记录', () => {
  const runs = Array.from({length:1001},()=>practice())
  for(const user_id of ['b','c','unknown']) runs.push(practice({user_id,cpm:90}))
  runs.push(practice({cpm:85}))
  expect(rank(runs)).toHaveLength(2)
  expect(rank(runs,{board:'class',classId:'a'}).map(r=>r.speed)).toEqual([85])
  expect(rank(runs,{board:'class',classId:null})).toHaveLength(0)
})
it.each([['week',7],['month',30]])('按本地自然日划分 %s，进步用两个完整样本组的英文均速差', (period,days) => {
  const {current,previous} = bounds(period,now)
  expect(current).toBe(new Date(2026,2,3-days).getTime())
  expect(previous).toBe(new Date(2026,2,3-days*2).getTime())
  const runs = [[previous-1,100],[previous,20],[current-1,30],[current,30],[now,40]]
    .map(([t,wpm])=>practice({lang:'en',wpm,cpm:wpm*5,created_at:new Date(t).toISOString()}))
  runs.push(practice({lang:'en',user_id:'b',cpm:300,wpm:60}))
  const rows = rank(runs,{board:'progress',lang:'en',period})
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({prior:25,speed:35,gain:10,samples:2,count:2})
})
it('任务按教师设定取分，保留零分，未评分、未完成和其他任务不参与', () => {
  const runs = [
    task({score:100,completed:false,submitted_at:at(0)}),task({score:100,task_id:'other'}),
    task({score:0,cpm:0,accuracy:0,submitted_at:at(-1)}),task(),task({student_id:'b',score:null}),
  ]
  const scores = score_rule => rank(runs,{board:'task',task:{id:'t',score_rule}}).map(r=>r.score)
  expect(scores('best')).toEqual([80])
  expect(scores('last')).toEqual([0])
})
it('游戏只比较同一游戏的最高分，排除零分', () => {
  const game = (name,score)=>practice({kind:'game',game:name,score})
  const records = [game('space',1),game('space',10),game('space',0),game('race',30),practice({score:90})]
  expect(rank(records,{board:'game',game:'space'}).map(r=>r.score)).toEqual([10])
})

it('英文任务展示满分速度的等值 WPM，原 CPM 目标保持不变', () => {
  expect(targetLabel(63,'en')).toBe('12.6 WPM（63 CPM）')
  expect(targetLabel(63,'zh')).toBe('63 CPM')
})
it('任务榜同分时先比较速度再比较准确率，完全相同保持稳定顺序', () => {
  const tie = task({student_id:'b'})
  const options = {board:'task',task:{id:'t',score_rule:'best'}}
  expect(rank([tie,task()],options)[0].user.id).toBe('a')
  expect(rank([task(),{...tie,accuracy:99}],options)[0].user.id).toBe('b')
  expect(rank([task(),{...tie,cpm:46}],options)[0].user.id).toBe('b')
})
