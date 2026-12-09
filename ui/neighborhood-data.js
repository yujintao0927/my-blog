// Doorway IDs remain stable when the street or the public reading material changes.
const harborShoreline=[[-8.5,6.55],[2.31,6.55],[2.31,-8.34],[16.85,-8.34],
  [19.31,-11.7],[19.31,-21.93],[23.64,-21.93],[25.62,-27.42],
  [23.64,-33.5],[18.8,-39.28],[16.42,-44.4],[-24.71,-44.4],
  [-25.61,-34.33],[-24.12,-23.01],[-17.78,-17.6],[-16.01,-8.23],[-8.5,-8.23]];

const nightRooms = [
  {id:'workshop-room', name:'拱窗工作间', x:-1.38,z:3.50, wallX:-2.47,wallZ:3.57,yaw:Math.PI/2, theme:'work', clue:'拱窗里有一扇通向海面的门。'},
  {id:'reading-room', name:'楼上阅览室', x:-1.15,z:-.85, wallX:-2.68,wallZ:-3.97,yaw:Math.PI/2, theme:'book', sectionId:'articles', readAction:'翻阅文章目录', clue:'窗边的书架收着作者的长文章。'},
  {id:'screen-room', name:'港口放映间', x:-12.69,z:-16.40, wallX:-13.57,wallZ:-16.53,yaw:Math.PI/2, theme:'film', sectionId:'projects', readAction:'打开项目片单', clue:'转动桌上的胶片轮，挑一件作品来看。'},
  {id:'garage-room', name:'修车铺', x:11.65,z:-16.10, wallX:11.65,wallZ:-17.12,yaw:0, theme:'work', clue:'在柜子上可以点一盏试车灯。'},
  {id:'tea-room', name:'桂雨茶屋', x:-17.95,z:-23.22, wallX:-17.95,wallZ:-22.22,yaw:Math.PI, theme:'tea', clue:'桌面上留着一壶热茶。'},
  {id:'pottery-room', name:'青釉作坊', x:18.75,z:-23.41, wallX:18.75,wallZ:-22.28,yaw:Math.PI, theme:'clay', clue:'转一转架上的小花瓶。'},
  {id:'post-room', name:'河湾邮舍', x:20.45,z:-30.78, wallX:20.45,wallZ:-31.78,yaw:0, theme:'post', sectionId:'notes', readAction:'翻看短记录', clue:'短记录像明信片一样收在窗边。'},
  {id:'ferry-room', name:'渡口小屋', x:-20.87,z:-32.47, wallX:-20.87,wallZ:-31.24,yaw:Math.PI, theme:'river', clue:'拨动窗台上的纸船。'},
  {id:'garden-room', name:'花木间', x:-3.15,z:-27.72, wallX:-4.17,wallZ:-27.72,yaw:Math.PI/2, theme:'garden', clue:'给屋里的一盆花点灯。'},
  {id:'moon-room', name:'月窗阁', x:1.44,z:-39.46, wallX:1.44,wallZ:-41.54,yaw:0, theme:'moon', clue:'三处风铃是这扇门的线索。', locked:true}
];

const nightActivities = [
  {id:'film', name:'换一卷胶片', x:-12.70,z:-13.7, visual:'film', tone:392, count:3},
  {id:'steam', name:'煮一壶茶', x:-15.90,z:-26.85, visual:'kettle', tone:466},
  {id:'feed-fish', name:'喂一把鱼食', x:-16.35,z:-34.18, visual:'fish', tone:520},
  {id:'river-lantern', name:'放一盏水灯', x:-16.35,z:-37.40, visual:'lantern', tone:624},
  {id:'bell-tea', name:'拨响茶巷风铃', x:-19.12,z:-27.29, visual:'bell', tone:440},
  {id:'bell-kiln', name:'拨响窑街风铃', x:21.72,z:-25.54, visual:'bell', tone:554.37},
  {id:'bell-ferry', name:'拨响渡口风铃', x:-20.57,z:-33.45, visual:'bell', tone:659.25},
  {id:'glaze', name:'换一种釉色', x:17.36,z:-28.00, visual:'wheel', tone:369.99, count:4},
  {id:'wind-bird', name:'给纸鹤上发条', x:13.35,z:-35.10, visual:'bird', tone:783.99},
  {id:'postbox', name:'印一枚夜访邮戳', x:21.58,z:-29.42, visual:'mail', tone:329.63},
  {id:'garden-lights', name:'拨动花庭灯绳', x:2.95,z:-27.08, visual:'lights', tone:311.13, count:2},
  {id:'memory-stone', name:'摸摸过桥石', x:-6.40,z:-39.56, visual:'stone', tone:261.63}
];
