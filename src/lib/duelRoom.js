import { shallowRef, computed, onBeforeUnmount, ref } from 'vue'
import { supabase } from './supabase'
import { heroIndex } from './arcade'
import { serverClock } from './taskTime'
import { materialHash } from './materials'
import { targets,attachMaterial,acceptMove, capacity, createDuel, decide, duelCodes, gameForCode, startIssue } from './duel'

const uid = () => crypto.getRandomValues(new Uint32Array(2)).join('-')
const nickname = name => String(name || '').trim().slice(0,10) || '小玩家'

// Presence 只负责在线名单。房主发送带版本号的完整状态，漏收一次也能在下一次心跳恢复。
export function useDuelRoom(game, settings, resolveMaterial) {
  const material=shallowRef(null)
  let resolving=false
  const key = uid()
  const code = ref(''), busy = ref(false), error = ref(''), room = ref(null)
  const host = computed(() => room.value?.owner===key)
  const match = computed(() => room.value?.match)
  const me = computed(() => room.value?.players.find(p=>p.key===key))
  const issue = computed(() => {
    if (!room.value) return ''
    return startIssue(game,room.value.players.length) ||
      (room.value.players.some(p=>!p.ready) ? '等待所有同学准备' : '')
  })
  let socket, owner, heartbeat, joined, lastPacket, clock = Date.now
  let generation = 0
  const now = () => clock()

  function leave(reason='') {
    generation++
    clearInterval(heartbeat)
    const prev = socket
    socket = null
    if (prev) supabase.removeChannel(prev).catch(()=>{})
    room.value = null
    material.value=null
    resolving=false
    busy.value = false
    code.value = ''
    owner = ''
    error.value = reason
    clock = Date.now
  }
  onBeforeUnmount(()=>leave())

  function send(event, payload) {
    const ch = socket
    if (!ch) return
    ch.send({type:'broadcast',event,payload}).then(status=>{
      if (ch===socket && status!=='ok') leave('房间消息发送失败，请重新连接')
    }).catch(()=>{ if (ch===socket) leave('连接中断，请重新加入房间') })
  }
  function publish() {
    if (!host.value) return
    room.value.rev++
    room.value.sent = now()
    send('snapshot',JSON.parse(JSON.stringify(room.value)))
  }
  function backToLobby(reason='') {
    if (!host.value) return
    room.value.match = null
    room.value.token = uid()
    room.value.notice = reason
    for (const p of room.value.players) p.ready = p.key===key
    sync()
  }
  function sync() {
    const online = socket.presenceState()
    if (!host.value) {
      const found = Object.keys(online).find(id=>online[id][0]?.owner)
      if (owner && !online[owner]) return leave('房主已离开，房间已关闭')
      if (found) owner = found
      return
    }
    const r = room.value
    if (!online[key]) return
    if (Object.keys(online).some(id=>id!==key && online[id][0]?.owner)) return leave('房间码已被使用，请重新创建')
    const active = r.match
    if (active && !active.result && active.players.some(p=>!online[p.key])) {
      return backToLobby('有同学离开，本局取消，不计成绩。可重新组队开局。')
    }
    r.players = r.players.filter(p=>online[p.key])
    for (const [id,meta] of Object.entries(online)) {
      if (r.players.some(p=>p.key===id) || active || r.players.length>=capacity(game)) continue
      r.players.push({key:id,hero:heroIndex(meta[0]?.hero),name:nickname(meta[0]?.name),ready:id===key})
    }
    publish()
  }
  async function receive(data) {
    if (host.value || !owner || data?.owner!==owner || data.game!==game || data.rev<=(room.value?.rev || 0)) return
    if (!Array.isArray(data.players) || !data.players.some(p=>p.key===key)) {
      if (data.match || data.players?.length>=capacity(game)) leave(data.match ? '比赛已经开始，请等下一局' : '房间已满')
      return
    }
    if(!room.value && data.settings?.source){
      if(resolving)return
      resolving=true
      const seq=generation
      try {
        const local=await resolveMaterial(data.lang,data.settings.source)
        if(seq!==generation)return
        material.value=local
        resolving=false
      }catch(e){
        if(seq===generation) leave(e.message || '无法加载房间资料')
        return
      }
    }
    if(data.match)attachMaterial(data.match,material.value)
    if (!room.value && Math.abs(data.sent-now())>1000) {
      const delta = data.sent - Date.now()
      clock = () => Date.now()+delta
    }
    room.value = data
    lastPacket = Date.now()
    busy.value = false
  }
  function tick() {
    if (busy.value && Date.now()-joined>11000) return leave('未找到房间，请双方刷新页面并核对房间码')
    if (host.value) {
      if (match.value) decide(match.value,now())
      publish()
    } else if (room.value && Date.now()-lastPacket>10000) leave('与房主失去连接，请重新加入')
  }
  async function connect(create, rawCode, name, lang, hero=0, scene, options={}) {
    if (busy.value || room.value) return
    const value = create ? duelCodes[game]+String(crypto.getRandomValues(new Uint32Array(1))[0]%100000).padStart(5,'0') : rawCode.trim().toUpperCase()
    if (gameForCode(value)!==game) {
      error.value = '请输入本游戏的房间码（'+duelCodes[game]+' 加 5 位数字）'
      return
    }
    leave()
    busy.value = true
    const seq = generation
    if(create) material.value=options.material
    const syncTime = await Promise.race([serverClock().catch(()=>Date.now),new Promise(resolve=>setTimeout(()=>resolve(Date.now),2200))])
    if (generation!==seq) return
    clock = syncTime
    code.value = value
    joined = lastPacket = Date.now()
    const ch = socket = supabase.channel('duel-v4-'+value,{config:{presence:{key},broadcast:{self:true,ack:true}}})
    heartbeat = setInterval(tick,1800)
    ch.on('presence',{event:'sync'},()=>{ if (ch===socket) sync() })
      .on('broadcast',{event:'snapshot'},({payload})=>{ if (ch===socket) receive(payload) })
      .on('broadcast',{event:'ready'},({payload})=>{
        if (ch!==socket || !host.value || match.value || payload?.token!==room.value.token) return
        const p = room.value.players.find(p=>p.key===payload.key)
        if (p && p.key!==key) { p.ready = payload.ready===true; publish() }
      })
      .on('broadcast',{event:'move'},async({payload})=>{
        const current=match.value
        if(ch!==socket || !host.value || !current || !payload)return
        const word=targets(current,payload.key).find(t=>t.index===payload.index)?.word
        if(!word || payload.proof!==await materialHash([current.id,payload.key,payload.hits,word]))return
        if(ch===socket && current===match.value && acceptMove(current,{...payload,word},now())) publish()
      })
      .subscribe(async status=>{
        if (ch!==socket) return
        if (status==='SUBSCRIBED') {
          const result = await ch.track({hero,name:nickname(name),owner:create}).catch(()=>'error')
          if (ch!==socket) return
          if (result!=='ok') return leave('加入失败，请重试')
          if (create) {
            owner = key
            room.value = { game,owner:key,lang,settings:{...settings,scene,rounds:options.rounds,article:options.article,source:options.material?.descriptor},token:uid(),rev:0,players:[{key,hero,name:nickname(name),ready:true}],match:null }
            busy.value = false
          }
          sync()
        } else if (['TIMED_OUT','CLOSED','CHANNEL_ERROR'].includes(status)) leave('无法连接对战房间，请检查网络')
      })
  }
  function ready() {
    if (me.value && !host.value && !match.value) send('ready',{key,token:room.value.token,ready:!me.value.ready})
  }
  function start() {
    if (!host.value || issue.value || match.value) return
    const r = room.value
    r.match = createDuel(game,r.players,r.lang,r.settings,now()+3200,uid(),material.value)
    publish()
  }
  function expire() {
    if (host.value && match.value && !match.value.result) {
      const level = match.value.level
      decide(match.value,now())
      if (match.value.result || level!==match.value.level) publish()
    }
  }
  async function submit({word,...move}){
    const proof=await materialHash([move.id,move.key,move.hits,word])
    if(move.id===match.value?.id)send('move',{...move,proof})
  }
  return { key,room,match,material,me,host,code,busy,error,issue,connect,leave,ready,start,now,expire,
    rematch:()=>backToLobby(),submit }
}
