// 逐句配对。同一篇文章既能整段输入，也能按句驱动对战，不向房间发送学生的文稿。
function article(id,title,chapters) {
  const segments = chapters.flatMap(([name,...pairs],chapter) =>
    pairs.map(([zh,en])=>({zh,en,chapter,name})))
  const paragraphs = chapters.map(([name,...pairs])=>({
    name,zh:pairs.map(([zh])=>zh+'。').join(''),
    en:pairs.map(([,en])=>en+'.').join(' '),
  }))
  return {id,title,segments,paragraphs}
}

export const articles = [
  article('cloud','云端邮局',[
    ['一封蓝信',['清晨的风推开了窗','The wind opened my window'],['一封蓝信落在桌上','A blue letter landed on my desk'],['信封上没有名字','There was no name on it'],['只有一朵小小的云','There was only a tiny cloud']],
    ['屋顶车站',['我带着信爬上屋顶','I took the letter to the roof'],['一辆小车停在烟囱旁','A cart waited by the chimney'],['我拉响了铜铃','I rang the brass bell'],['车轮离开了瓦片','The wheels left the tiles']],
    ['天空之城',['屋顶变成了小方块','The roofs became tiny squares'],['白云铺成一条街','Clouds formed a street'],['街角有间邮局','A post office stood on the corner'],['一只白猫在门口招手','A white cat waved at the door']],
    ['谁在等雨',['白猫打开了信封','The cat opened the envelope'],['一粒种子滚了出来','A seed rolled out'],['山下的花田正在等雨','The fields below needed rain'],['我们把种子埋进云里','We planted the seed in a cloud']],
    ['来自山谷的回信',['雨点敲响了屋顶','Rain tapped on the roof'],['山谷里开满了蓝花','Blue flowers filled the valley'],['风又推开了我的窗','The wind opened my window again'],['这次送来一片花瓣','This time it brought a petal']],
  ]),
  article('whale','海底的歌声',[
    ['夜航',['夜色笼罩了港湾','Night fell over the harbor'],['我们登上了考察船','We boarded the research ship'],['船长关掉了引擎','The captain stopped the engine'],['海面像一块黑玻璃','The sea looked like black glass']],
    ['奇怪的节拍',['我戴上了耳机','I put on my headphones'],['水下传来一声长鸣','A long call came from below'],['接着是两声短鸣','Two short calls followed'],['我把节奏记在纸上','I wrote down the rhythm']],
    ['寻找歌手',['我们沿着声音向北走','We followed the sound north'],['月光照亮了远处的浪花','Moonlight lit the distant waves'],['一条尾巴露出了水面','A tail rose above the water'],['原来是一头小座头鲸','It was a young humpback whale']],
    ['远方的回应',['小鲸又唱了一遍','The young whale sang again'],['这一次有了回应','This time there was a reply'],['另一个声音更低沉','The other voice was deeper'],['两段歌声越来越近','The two songs drew closer']],
    ['日出之前',['两头鲸并肩游向远方','The whales swam away together'],['天边露出一线金光','A golden line appeared in the sky'],['我合上了笔记本','I closed my notebook'],['歌声还在心里回荡','The song stayed with me']],
  ]),
  article('kite','逆风的纸鸢',[
    ['春日约定',['学校要举办风筝节了','Our school planned a kite festival'],['小组决定做一只燕子','Our team chose to make a swallow'],['我找来两根细竹条','I found two thin bamboo sticks'],['同桌画好了一对翅膀','My partner drew a pair of wings']],
    ['第一次试飞',['午后我们来到操场','We went outside after lunch'],['我迎着风跑了起来','I ran into the wind'],['燕子在空中翻了个身','The swallow rolled over in the air'],['它一头扎进了草地','It dived into the grass']],
    ['找出原因',['我们把风筝放平','We laid the kite flat'],['左边的翅膀长了一点','The left wing was a little longer'],['我小心剪掉多余的纸','I trimmed the extra paper'],['同桌系上了一条长尾巴','My partner tied on a long tail']],
    ['再试一次',['这次我慢慢松开线','This time I let out the string slowly'],['风筝稳稳地升高了','The kite rose steadily'],['它飞过白色的球门','It flew over the white goal'],['又越过了高高的树梢','Then it sailed above the trees']],
    ['天空的礼物',['风筝节那天阳光灿烂','The sun shone on the festival'],['孩子们围在我们身旁','Children gathered around us'],['我把线轴递给一个女孩','I handed the reel to a girl'],['她也让燕子飞了起来','She made the swallow fly too']],
  ]),
]
