<script setup lang="ts">
import PhotoEditor from './PhotoEditor.vue'
import CoverAdjuster from './CoverAdjuster.vue'
import ItemArt from './ItemArt.vue'
import {amount} from './listings'
import {moneyPattern,useFormErrors} from './formErrors'
import BookTools from './BookTools.vue'
import CampusMap from './CampusMap.vue'
import {quiet,play} from './motion'
import { computed,ref,watch,nextTick,onUnmounted } from 'vue'
import { zones,type Zone, categories, conditions, photo, type Draft, type Item } from './listings'
const props = defineProps<{ campus?:string;initialTitle?:string;uid:string;draftId?:string;item: Item | null; zone?:Zone; saving: boolean }>()
const emit = defineEmits<{ save: [data: Draft] }>()
const item = props.item
const form = ref<Draft>({
  semester:item?.semester??'',purpose:item?.purpose??'',deal:item?.deal??'',isbn:item?.isbn??'',publisher:item?.publisher??'',expiresAt:item?.expiresAt&&Date.parse(item.expiresAt)>Date.now()?item.expiresAt:null,
  major:item?.major??'',grade:item?.grade??'',course:item?.course??'',exchange:item?.exchange??'',bundle:item?.bundle??'',
  zone:item?.zone??props.zone??'SALE',gallery:item?.gallery??[],coverX:item?.coverX??50,coverY:item?.coverY??50,
  title: item?.title ?? props.initialTitle ?? '', price: item?.price ?? '', location: item?.location ?? '',
  description: item?.description ?? '', image: item?.image ?? null,
  category: item?.category ?? 'TEXTBOOK', condition: item?.condition ?? 'GOOD',
})
const pack=ref(''),packNote=ref('')
const split=ref(false)
const errors=useFormErrors()
for(const key of ['title','price','location','description','exchange','expiresAt'] as const){
  watch(()=>form.value[key],()=>errors.clear(key))
}
watch(pack,()=>errors.clear('pack'))
watch([()=>form.value.zone,split],()=>errors.clear())
const rules:[keyof typeof categories,RegExp,string][]=[
 ['TEXTBOOK',/教材|课本|大学英语|高数|高等数学|考研|练习册|词典|书籍|教程/,'建议填写版次、适用学期和笔记情况。'],
 ['ELECTRONICS',/耳机|手机|平板|充电|键盘|鼠标|电脑|显示器|相机|ipad|iphone/i,'注明型号、电池续航、配件与维修情况。'],
 ['SPORTS',/球拍|篮球|跑鞋|羽毛球|足球|滑板|健身|哑铃|网球/,'写明尺寸、磨损程度和适用场地。'],
 ['LIVING',/台灯|床帘|收纳|衣架|风扇|水杯|被子|鞋架|桌子|宿舍/,'写明长宽高、能否拆卸和搬运要求。'],
 ['CREATIVE',/积木|手办|玩偶|盲盒|拼图|文创/,'说明是否拆封、零件和包装是否齐全。']
]
const suggestion=computed(()=>rules.find(([,pattern])=>pattern.test(form.value.title)))
const parts=computed(()=>pack.value.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
 const match=/^(.+?)\s+¥?(\d{1,8}(?:\.\d{1,2})?)$/.exec(l)
 return {title:match?.[1].trim()||'',price:match?.[2]||''}
}))
function bundleItems(){
  const lines=pack.value.split('\n').map(l=>l.trim()).filter(Boolean)
  if(!lines.length)return
  const amounts=lines.map(l=>l.match(/\s+¥?(\d+(?:\.\d{1,2})?)$/))
  const joined=lines.map((l,i)=>amounts[i]?l.slice(0,amounts[i]!.index):l).join('、')
  if(joined.length>300){packNote.value='请精简至 300 字以内';return}
  form.value.bundle=joined
  if(amounts.every(Boolean))form.value.price=(amounts.reduce((v,m)=>v+Math.round(Number(m![1])*100),0)/100).toFixed(2)
  if(!form.value.title)form.value.title='毕业清仓 · '+lines.length+' 件打包'
  packNote.value='已打包 '+lines.length+' 件，'+(amounts.every(Boolean)?'已合计价格，可修改。':'请填写整包总价。')
}
const photos=ref(item?.image?[item.image,...(item.gallery??[])]:[])
// Reuse a compact key for each occurrence even when photos contain large data URLs.
let photoSerial=0
let lastKeys:{pic:string;key:number}[]=[]
const photoKeys=computed(()=>{
  const old=lastKeys.slice()
  lastKeys=photos.value.map(pic=>{
    const i=old.findIndex(entry=>entry.pic===pic)
    return i<0?{pic,key:++photoSerial}:old.splice(i,1)[0]
  })
  return lastKeys.map(entry=>entry.key)
})
const coverAdjusting=ref(false)
watch(()=>photos.value[0],(next,previous)=>{if(next!==previous){form.value.coverX=50;form.value.coverY=50}})
const preview=ref<HTMLDialogElement>()
const previewIndex=ref(0),editing=ref(-1),hovered=ref(-1)
const templates={
 TEXTBOOK:['版次与课程','笔记和缺页','附带资料'], ELECTRONICS:['品牌型号','续航与维修','配件和保修'],
 LIVING:['尺寸和材质','清洗情况','能否拆卸搬运'], SPORTS:['规格与尺码','使用频率','磨损和安全状况'],
 CREATIVE:['系列与款式','拆封情况','包装与缺件'], OTHER:['使用情况','瑕疵说明','随附物品']
}
function insertTemplate(){
  const value=[form.value.description.trim(),...templates[form.value.category].map(t=>t+'　')].filter(Boolean).join('\n')
  if(value.length>2000){errors.messages.description='描述太长，请先精简';return}
  form.value.description=value
}
const cards=computed(()=>split.value&&form.value.zone==='GRAD'?parts.value:[form.value])
function dragOver(e:TouchEvent){
 const {clientX,clientY}=e.touches[0]
 hovered.value=Number(document.elementFromPoint(clientX,clientY)?.closest<HTMLElement>('[data-photo]')?.dataset.photo??-1)
}
const dragging=ref(-1),strip=ref<HTMLElement>()
// Hit targets stay fixed. Move the inner previews to leave an empty slot under the pointer.
function slots(){return Array.from(strip.value?.querySelectorAll<HTMLElement>('[data-photo]')??[])}
watch([hovered,dragging],([to,from])=>{
  const nodes=slots()
  const places=nodes.map(el=>({x:el.offsetLeft,y:el.offsetTop}))
  nodes.forEach((node,i)=>{
    const step=to<0||from<0||quiet()?0:i>from&&i<=to?-1:i<from&&i>=to?1:0
    const dest=places[i+step],src=places[i]
    node.style.setProperty('--shift',step?(dest.x-src.x)+'px '+(dest.y-src.y)+'px':'0 0')
  })
},{flush:'post'})
function moveTo(i:number){
  const from=dragging.value
  if(from>=0&&i>=0&&from!==i&&from<photos.value.length&&i<photos.value.length){
    const nodes=slots()
    for(const node of nodes){
      node.classList.add('settling')
      node.style.removeProperty('--shift')
    }
    void nextTick(()=>{
      if(strip.value)void strip.value.offsetWidth
      for(const node of nodes)node.classList.remove('settling')
    })
    const ordered=[...photos.value]
    ordered.splice(i,0,...ordered.splice(from,1))
    photos.value=ordered
    if(!quiet())void nextTick(()=>{
      const slot=slots()[i]
      if(slot)play(slot,'photo-snap',[{scale:.85,opacity:.65},{scale:1.035},{scale:1}],235)
    })
  }
  dragging.value=hovered.value=-1
}
function touchEnd(e:TouchEvent){
  const {clientX,clientY}=e.changedTouches[0]
  const target=document.elementFromPoint(clientX,clientY)?.closest<HTMLElement>('[data-photo]')
  const i=Number(target?.dataset.photo??-1)
  moveTo(i===dragging.value?(i?i-1:photos.value.length-1):i)
}
const draftKey=item?'draft:'+props.uid+':'+item.id:props.draftId||'draft:'+props.uid
const saved=ref('')
let saveTimer=0
onUnmounted(()=>clearTimeout(saveTimer))
const warning=ref('')
{
  try{
    const last=JSON.parse(localStorage.getItem(draftKey)??'null')
    if(last){form.value={...form.value,...last.form};photos.value=last.photos;pack.value=last.pack||'';split.value=!!last.split&&!item;saved.value='已恢复上次草稿'}
  }catch{warning.value='无法恢复草稿'}
  watch([form,photos,pack,split],()=>{
    try{
      clearTimeout(saveTimer)
      saved.value='正在保存…'
      localStorage.setItem(draftKey,JSON.stringify({pack:pack.value,split:split.value,form:{...form.value,image:null,gallery:[]},photos:photos.value}))
      if(warning.value==='本机空间不足，草稿未保存')warning.value=''
      saveTimer=window.setTimeout(()=>saved.value='草稿已保存到本机',380)
    }catch{saved.value='';warning.value='本机空间不足，草稿未保存'}
  },{deep:true,flush:'sync'})
}
// Respect edits and restored drafts. New listings can accept the category automatically.
const fixedCategory=ref(!!item||!!saved.value)
watch(suggestion,rule=>{
  if(rule&&!fixedCategory.value)form.value.category=rule[0]
},{immediate:true})
function book(isbn:string,title:string,publisher:string){
  form.value.isbn=isbn
  if(title)form.value.title=title
  if(publisher)form.value.publisher=publisher
}
function localTime(iso?:string|null){
  if(!iso)return ''
  const d=new Date(iso)
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
function deadline(ev:Event){
  const v=(ev.target as HTMLInputElement).value
  form.value.expiresAt=v?new Date(v).toISOString():null
}
function reset(){
  fixedCategory.value=false
  errors.clear()
  warning.value=''
  localStorage.removeItem(draftKey)
  form.value={title:'',zone:props.zone??'SALE',category:'TEXTBOOK',condition:'GOOD',description:'',image:null,price:'',gallery:[],location:'',coverX:50,coverY:50}
  photos.value=[]
  split.value=false;pack.value=packNote.value=''
  localStorage.removeItem(draftKey)
  clearTimeout(saveTimer)
  saved.value=''
}
const free=()=>['GIFT','SWAP','LOST','FOUND'].includes(form.value.zone)
const publicText=computed(()=>{
  const f=form.value
  return [f.title,f.description,f.location,f.bundle,f.exchange,pack.value,f.major,f.grade,f.course,f.publisher].filter(Boolean).join('\n').normalize('NFKC')
})
const privacyFindings=computed(()=>{
  const text=publicText.value
  const rules:[RegExp,string][]=[
    [/(?:^|[^0-9])1[3-9](?:[ -]?\d){9}(?!\d)/,'手机号'],
    [/\b[1-9]\d{5}(?:19|20)\d{9}[0-9Xx]\b/,'身份证号'],
    [/(?:学号|学生证号|校园卡号)\s*[:：是]?\s*[a-z0-9]{5,20}/i,'学号或校园卡号'],
    [/(?:门禁码|取件码|验证码|密码)\s*[:：是]?\s*[a-z0-9]{3,}/i,'私密口令'],
    [/(?:宿舍|寝室|公寓|号楼|楼栋|号寝)\s*[-号楼栋\d ]{0,6}\d{3,4}(?:室|寝|号|\b)/,'宿舍房间号'],
    [/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i,'邮箱地址']
  ]
  return rules.filter(([pattern])=>pattern.test(text)).map(([,label])=>label)
})
const privacyReviewed=ref(false),reviewBox=ref<HTMLInputElement>()
watch(publicText,()=>privacyReviewed.value=false)
function submit(){
  if(processing.value||props.saving)return
  const separate=split.value&&form.value.zone==='GRAD'&&!item
  const {title,price,location,description,zone,expiresAt,exchange}=form.value
  const invalidPack=separate && (parts.value.length<2 || parts.value.length>12 ||
    parts.value.some(p=>!p.title || p.title.length>100 || !moneyPattern.test(p.price) || !Number(p.price)) ||
    new Set(parts.value.map(p=>p.title.toLowerCase())).size!==parts.value.length)
  if(!errors.check({
    title:!separate && (!title.trim() ? '请填写商品名称' : title.length>100 && '商品名称最多 100 字'),
    price:!separate && !free() && (!price.trim() ? '请填写金额' : !moneyPattern.test(price.trim()) ? '格式如 12.50' : Number(price)<=0 && '金额须大于 0'),
    location:!location.trim() && '请填写交易地点',
    expiresAt:zone==='WANTED' && !!expiresAt && !(Date.parse(expiresAt)>Date.now()) && '请选择未来的截止时间',
    pack:invalidPack && '请按「台灯 15」格式填写 2 至 12 件不同名称的商品，每件价格须大于 0。',
    exchange:zone==='SWAP' && !exchange?.trim() && '请填写想换的物品',
    description:!description.trim() && '请填写商品描述'
  }))return
  if(privacyFindings.value.length&&!privacyReviewed.value){reviewBox.value?.focus();return}
  emit('save',{...form.value,title:separate?parts.value[0].title:form.value.title,parts:separate?parts.value:undefined,purpose:form.value.zone==='GIFT'?form.value.purpose||'闲置赠送':'',deal:['SALE','GRAD'].includes(form.value.zone)?form.value.deal:'',
    expiresAt:form.value.zone==='WANTED'?form.value.expiresAt:null,
    exchange:form.value.zone==='SWAP'?form.value.exchange:'',bundle:form.value.zone==='GRAD'?form.value.bundle:'',
    ...(form.value.category==='TEXTBOOK'?{}:{semester:'',major:'',grade:'',course:'',isbn:'',publisher:''}),image:photos.value[0]??null,gallery:photos.value.slice(1),price:free()?'0':separate?parts.value[0].price:form.value.price})
}
const processing = ref(false)
async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files??[])
  if (!files.length) return
  input.value = ''
  processing.value = true
  warning.value = ''
  try {
    if(files.length+photos.value.length>5)throw new Error('最多添加 5 张照片')
    for (const file of files)photos.value.push(await photo(file))
    await nextTick()
    if(!quiet())slots().slice(-files.length).forEach((slot,n)=>{
      play(slot,'photo-snap',[{scale:.84,opacity:.55},{scale:1.04},{scale:1}],235,n*40)
      const img=slot.querySelector('img')
      if(img)play(img,'shutter',[{clipPath:'inset(48% 0)'},{clipPath:'inset(0)',filter:'brightness(1.25)'},{filter:'none'}],275,n*40)
    })
  }
  catch (e) { warning.value = (e as Error).message }
  finally { processing.value = false }
}
</script>
<template>
  <form class="listing-form item-editor" novalidate @submit.prevent="submit">
    <h2>{{ item?.status==='OFFLINE'?'修改后上架':item ? '编辑商品' : '发布闲置' }}</h2>
    <div class="draft" v-if="saved"><span role="status" class="draft-state" :key="saved"><b aria-hidden="true" v-if="saved.includes('已保存')">✓</b>{{saved}}</span><button v-if="!item" type="button" class="danger" @click="reset">清空草稿</button></div>
    <label>发布专区<select v-model="form.zone" :disabled="!!item"><option v-for="(label,key) in zones" :key="key" :value="key">{{ label }}</option></select></label>
    <label v-if="form.zone!=='GRAD'||!split"><span class="editor-caption">商品名称<small aria-hidden="true" :class="{near:form.title.length>=90}">{{form.title.length}} / 100</small></span><input v-bind="errors.field('title')" v-model="form.title" required maxlength="100" placeholder="例如，高等数学教材（上下册）" />
      <small class="field-error" :id="errors.id('title')" role="alert">{{errors.messages.title}}</small></label>
    <div v-if="suggestion&&!(split&&form.zone==='GRAD')" class="xy-callout">
      <button v-if="form.category!==suggestion[0]" type="button" @click="form.category=suggestion[0]">采用推荐分类 · {{categories[suggestion[0]]}}</button>
      <p>{{suggestion[2]}}</p>
    </div>
    <div class="pair">
      <label>分类<select aria-label="分类" v-model="form.category" @change="fixedCategory=true"><option v-for="(name, key) in categories" :key="key" :value="key">{{ name }}</option></select></label>
      <label>成色<select v-model="form.condition"><option v-for="(name, key) in conditions" :key="key" :value="key">{{ name }}</option></select></label>
    </div>
    <div class="pair">
      <strong v-if="form.zone==='GRAD'&&split">按清单单价发布</strong>
      <label v-else-if="!free()">{{form.zone==='WANTED'?'预算':form.zone==='RENT'?'日租金':'价格'}}（元）<input v-bind="errors.field('price')" v-model="form.price" inputmode="decimal" required pattern="(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?" title="金额最多保留两位小数" placeholder="0.00" />
      <small class="field-error" :id="errors.id('price')" role="alert">{{errors.messages.price}}</small></label>
      <strong v-else>{{zones[form.zone]}}</strong>
      <label>交易地点<input v-bind="errors.field('location')" v-model="form.location" required maxlength="120" placeholder="例如，图书馆门口" />
      <small class="field-error" :id="errors.id('location')" role="alert">{{errors.messages.location}}</small></label>
    </div>
    <BookTools :form="form" :exclude="item?.id" @book="book"/>
    <details v-if="form.category==='TEXTBOOK'" class="extra-fields" :open="!!(form.publisher||form.major||form.grade||form.course||form.semester||form.zone==='GRAD')">
      <summary>教材信息（选填）</summary>
    <label>出版社<input v-model="form.publisher" maxlength="90" placeholder="选填，扫码可自动填入"></label>
    <label>适用学期<select v-model="form.semester"><option value="">不限</option><option>春季</option><option>秋季</option></select></label>
    <div class="pair">
      <label>专业<input v-model="form.major" maxlength="60"></label>
      <label>年级<input v-model="form.grade" maxlength="40"></label>
      <label>课程<input v-model="form.course" maxlength="80"></label>
    </div>
    </details>
    <label v-if="['SALE','GRAD'].includes(form.zone)">交易偏好<select v-model="form.deal"><option value="">不限</option><option>可小刀</option><option>不议价</option><option>急出</option></select></label>
    <label v-if="form.zone==='WANTED'">求购截止时间（选填）<input v-bind="errors.field('expiresAt')" type="datetime-local" :value="localTime(form.expiresAt)" @input="deadline">
      <small class="field-error" :id="errors.id('expiresAt')" role="alert">{{errors.messages.expiresAt}}</small></label>
    <CampusMap :uid="uid" :campus="campus" :selected="form.location" @choose="form.location=$event"/>
    <label v-if="form.zone==='GIFT'">公益方式<select v-model="form.purpose"><option value="">闲置赠送</option><option>爱心捐赠</option></select></label>
    <p v-if="form.zone==='WANTED'">同类商品名称匹配且不超预算时，你会收到站内通知。建议填写简短品名。</p>
    <div v-if="form.zone==='GRAD'" class="pack-list">
      <label>批量打包清单<textarea v-bind="errors.field('pack')" rows="3" v-model="pack" placeholder="每行一件，可在末尾填写价格，例如 台灯 15" maxlength="300"/>
      <small class="field-error" :id="errors.id('pack')" role="alert">{{errors.messages.pack}}</small></label>
      <label v-if="!item">搬宿舍出售方式<select v-model="split"><option :value="false">整包出售</option><option :value="true">单件拆卖，可合并预约</option></select></label>
      <p v-if="split">每行一件，名称后加空格和单价。发布后每件可独立购买，共用描述、照片和交接点。</p>
      <button v-else type="button" @click="bundleItems">一键打包并合计</button>
      <p v-if="packNote">{{packNote}}</p>
    </div>
    <label v-if="form.zone==='GRAD'&&!split">打包清单（逗号分隔，按总价整包预约）<input v-model="form.bundle" maxlength="300" placeholder="如 台灯、书架、收纳箱"></label>
    <label v-if="form.zone==='SWAP'">想换什么<input v-bind="errors.field('exchange')" v-model="form.exchange" required maxlength="120">
      <small class="field-error" :id="errors.id('exchange')" role="alert">{{errors.messages.exchange}}</small></label>
    <p v-if="form.zone==='LOST'||form.zone==='FOUND'">请保留一处物品特征用于私聊核对，避免公开证件号。</p>
    <aside v-if="privacyFindings.length" class="privacy-hint risk" role="alert">
      可能含有{{privacyFindings.join('、')}}。建议删除敏感信息，照片也请手动检查。
      <label class="join-line"><input type="checkbox" ref="reviewBox" v-model="privacyReviewed">已核对，确认不含私密信息</label>
    </aside>
    <aside v-else class="privacy-hint" role="note">发布前检查一下照片和描述。请勿公开手机号、宿舍房间、学号、证件信息或门禁码，交接请约校园公共地点。</aside>
    <label><span class="editor-caption">商品描述<small aria-hidden="true" :class="{near:form.description.length>=1800}">{{form.description.length}} / 2000</small></span><textarea v-bind="errors.field('description')" v-model="form.description" required maxlength="2000" rows="3" placeholder="介绍使用情况、配件和瑕疵等信息"></textarea>
      <small class="field-error" :id="errors.id('description')" role="alert">{{errors.messages.description}}</small></label>
    <button type="button" class="clean" @click="insertTemplate">＋ 插入{{categories[form.category]}}描述模板</button>
    <PhotoEditor v-if="editing>=0" :src="photos[editing]" @close="editing=-1" @save="photos[editing]=$event;editing=-1"/>
    <div class="thumbs" ref="strip">
      <div v-for="(pic,i) in photos" :key="photoKeys[i]" :data-photo="i" :class="{dragged:dragging===i,dropzone:hovered===i}" draggable="true" @dragstart="dragging=i" @dragend="dragging=hovered=-1" @dragover.prevent="hovered=i" @drop.prevent="moveTo(i)">
        <button type="button" class="grip" title="拖动排序，点击前移" v-if="photos.length>1" @touchstart.prevent="dragging=i" @touchmove.prevent="dragOver" @touchend.prevent="touchEnd" @touchcancel="dragging=hovered=-1" @click="dragging=i;moveTo(i?i-1:photos.length-1)" :aria-label="'前移照片 '+(i+1)">⠿ 移动</button>
        <button type="button" @click="photos.unshift(...photos.splice(i,1))" :aria-label="i?'设为封面':'封面'"><img :src="pic" :style="i===0?{objectPosition:form.coverX+'% '+form.coverY+'%'}:undefined" alt="商品预览">{{ i?'设封面':'封面' }}</button>
        <button type="button" @click="editing=i" :disabled="processing">编辑照片</button>
        <button type="button" class="danger" @click="photos.splice(i,1)">移除</button>
      </div>
    </div>
    <div v-if="photos[0]" class="cover-adjust-entry"><span>列表封面</span><button type="button" class="clean" @click="coverAdjusting=true">调整图片主体</button><button v-if="form.coverX!==50||form.coverY!==50" type="button" @click="form.coverX=50;form.coverY=50">居中</button></div>
    <CoverAdjuster v-if="coverAdjusting&&photos[0]" :src="photos[0]" :x="form.coverX" :y="form.coverY" @close="coverAdjusting=false" @save="form.coverX=$event.x;form.coverY=$event.y;coverAdjusting=false"/>
    <div v-if="photos.length<5" class="upload"><label :aria-busy="processing">{{ '＋ 添加照片 · '+photos.length+'/5' }}<input type="file" multiple accept="image/png,image/jpeg,image/webp" :disabled="processing" @change="choose" /></label></div>
    <p v-if="warning" role="alert">{{ warning }}</p>
    <button type="button" class="clean preview" :disabled="processing||saving" @click="previewIndex=0;preview?.showModal()">预览商品</button>
    <dialog v-sheet ref="preview" aria-label="商品预览" class="detail">
      <button type="button" class="close" @click="preview?.close()" aria-label="关闭预览">×</button>
      <h3>集市卡片预览</h3>
      <div class="card-strip">
        <article v-for="(card,k) in cards" :key="k">
          <ItemArt :item="{id:'card',image:photos[0]??null,category:form.category,title:card.title,coverX:form.coverX,coverY:form.coverY}"/>
          <strong>{{card.title||'未填写商品名称'}}</strong>
          <b class="price">{{amount({zone:form.zone,price:card.price||'—'})}}</b>
          <small>{{conditions[form.condition]}} · {{form.location||'待选地点'}}</small>
        </article>
      </div>
      <h3>详情预览</h3>
      <ItemArt :item="{...form,id:item?.id??'preview',image:photos[previewIndex]??null}"/>
      <div v-if="photos.length>1" class="thumbs"><button v-for="(pic,i) in photos" :key="i" type="button" :aria-pressed="previewIndex===i" @click="previewIndex=i"><img :src="pic" :alt="'预览图 '+(i+1)"></button></div>
      <h2>{{split&&form.zone==='GRAD'?'搬宿舍清单':form.title||'未填写商品名称'}}</h2>
      <div v-if="split&&form.zone==='GRAD'"><p v-for="(part,i) in parts" :key="i">{{part.title||'请补充名称'}} · ¥{{part.price||'待填写'}}</p></div>
      <b v-else class="price">{{amount(form)}}</b>
      <p>{{categories[form.category]}} · {{conditions[form.condition]}} · {{form.location}}</p>
      <p v-if="form.zone==='GRAD'&&!split">整包清单 · {{form.bundle}}</p>
      <p v-if="form.zone==='SWAP'">想换 · {{form.exchange}}</p>
      <p v-if="form.category==='TEXTBOOK'">{{[form.major,form.grade,form.course].filter(Boolean).join(' · ')}}</p>
      <p class="description">{{form.description}}</p>
      <button type="button" class="primary" @click="preview?.close()">继续编辑</button>
    </dialog>
    <button class="primary" :aria-busy="saving" :data-reason="processing?'照片正在处理，完成后即可提交':undefined" :disabled="processing || saving"><span class="submit-text">{{ item?.status==='OFFLINE'?'保存并重新上架':item ? '保存修改' : '确认发布' }}</span></button>
  </form>
</template>
<style scoped>
.extra-fields{padding:10px 12px;border-radius:12px;background:var(--dim)}
.extra-fields summary{cursor:pointer;font-size:14px}
.extra-fields[open] summary{margin-bottom:12px}
[data-photo]{position:relative}
[data-photo] button{translate:var(--shift,0 0)}
[data-photo]:is(.dragged,.dropzone) button,.thumbs:has(.dragged) [data-photo] button{pointer-events:none}
.draft-state b{display:inline-grid;place-items:center;background:#187448;border-radius:50%;width:18px;height:18px;color:white;margin-right:6px}
@media(prefers-reduced-motion:no-preference){
 [data-photo]:not(.settling) button{transition:translate .2s ease-out}
 [data-photo].settling button{transition:none}
 .draft-state b{animation:saved .23s ease-out}
 @keyframes saved{from{scale:.35;opacity:0}}
}
.dragged{opacity:.2}.dropzone{outline:3px solid var(--action);border-radius:12px}
.card-strip{display:flex;overflow:auto;gap:12px;padding:6px 2px}
.card-strip article{flex:0 0 170px;border:1px solid var(--line);border-radius:16px;overflow:hidden;overflow-wrap:anywhere}
.card-strip :is(b,strong,small){display:block;margin:6px 10px}.card-strip .art{width:100%;aspect-ratio:1.3;object-fit:cover}
.grip{touch-action:none;cursor:grab;color:var(--accent)}
.preview{margin-top:18px;width:100%}
.preview~.primary{margin-top:10px}
</style>
