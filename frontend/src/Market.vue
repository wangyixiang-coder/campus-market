<script lang="ts">
type FeedState={
  section:''|'suggest'|'WANTED'|'GRAD'|'GIFT'|'books'|'FOUND'|'SWAP'|'RENT'|'history'
  anchor?:{id:string;top:number;page:number}
  exact:boolean;map:boolean;more:boolean;period:'hot'|'week'|'rising'|'today'
  search:string;category:string;sort:string;explicitSort:boolean;following:boolean;secondary:boolean
  filters:Record<'place'|'folder'|'quick'|'min'|'max'|'condition'|'campus'|'school'|'campaign'|'major'|'course'|'grade'|'semester',string>
}
let previousFeed:{owner:string;feed:FeedState;y:number}|undefined
</script>
<script setup lang="ts">
import {loadPage} from './loadPage'
import {publishedCover,dismissSuccess,notifySuccess,useConfirmation,usePageMotion} from './feedback'
const SellerTools=loadPage(()=>import('./SellerTools.vue'))
import PublishMenu from './PublishMenu.vue'
import {followGesture,releaseGesture} from './sheet'
import {scatterHeart,float,ephemeral,play,quiet,checkSubmit,coverFlight,flyHeart,freezeTag,useEntrance,vCapsule,vFitLabel} from './motion'
useEntrance()
import {usePhotoZoom} from './photoZoom'
import {useComparison} from './comparison'
import {published,cardLocation,discounted,avatarTone,difference} from './cardText'
import {useCardPhotos} from './cardPhotos'
import RollingText from './RollingText.vue'
import {vHold} from './press'
import Pocket from './Pocket.vue'
import {photo} from './listings'
import Schedule from './Schedule.vue'
import TimeChoice from './TimeChoice.vue'
import {moneyPattern,useFormErrors} from './formErrors'
import './plus.css'
import Guide from './Guide.vue'
import Todo from './Todo.vue'
import DayIcon from './DayIcon.vue'
import CategoryIcon from './CategoryIcon.vue'
import Stroll from './Stroll.vue'
import LiquidNav from './LiquidNav.vue'
import {coverTone} from './color'
import {amount} from './listings'
import {campuses,pointOf} from './qdu'
import {distance,walk,metres,qingdaoPosition,type Position} from './geo'
import TargetPrice from './TargetPrice.vue'
import PriceChart from './PriceChart.vue'
import NearbyListings from './NearbyListings.vue'
import CampusMap from './CampusMap.vue'
import './qdu.css'
import Access from './Access.vue'
import Keywords from './Keywords.vue'
import FilterPreview from './FilterPreview.vue'
import SellerTrust from './SellerTrust.vue'
import {availableTimes} from './tradeTimes'
import Similar from './Similar.vue'
import './upgrade.css'
import './delivery.css'
import HotShowcase from './HotShowcase.vue'
import HeatStats from './HeatStats.vue'
import ListingAmount from './ListingAmount.vue'
import type {Highlight,Counts} from './listings'
import Mascot from './Mascot.vue'
import {computed,watch,ref,nextTick, onMounted, onUnmounted } from 'vue'
import { api, ApiError } from './api'
const ListingForm=loadPage(()=>import('./ListingForm.vue'))
import ItemArt from './ItemArt.vue'
const Trades=loadPage(()=>import('./Trades.vue'))
import ReportButton from './ReportButton.vue'
import { categories, conditions, statuses, type Results, type Draft, type Item } from './listings'
import {zones,type User,type Zone} from './listings'
const Inbox=loadPage(()=>import('./Inbox.vue'))
const Person=loadPage(()=>import('./Person.vue'))
import './market.css'
import './community.css'
import './polish.css'
import {connectLive,live} from './live'
const Poster=loadPage(()=>import('./Poster.vue'))

const props = defineProps<{ user:User|null;destination?:string;announcement?:string;version?:string;unseen?:boolean }>()
const emit = defineEmits<{ read:[];consumed:[];account: [expired: boolean, next?:'courier'] }>()
const results = ref<Results>({ total: 0, items: [], page: 1, pageSize: 12 })
const mine = ref(false)
const saleState=ref<''|Item['status']>('')
const stateLabels={'':'全部发布',...statuses}
const stateCounts=computed(()=>{
  const states=results.value.states??{}
  return {'':Object.values(states).reduce((n,v)=>n+v,0),...states}
})
const favorites = ref(false)
const trades = ref(false)
const here=ref<Position>()
const locating=ref(false),locationNote=ref('')
let geoAttempt=0
function setHere(value?:Position){
  geoAttempt++
  locating.value=false
  locationNote.value=''
  here.value=value
}
function locateDetail(){
  if(locating.value)return
  if(!window.isSecureContext||!navigator.geolocation){
    locationNote.value='无法自动定位，可在下方地图手动标记位置。'
    return
  }
  const attempt=++geoAttempt
  locating.value=true
  locationNote.value=''
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(attempt!==geoAttempt)return
    setHere(qingdaoPosition(coords.longitude,coords.latitude))
    if(coords.accuracy>50)locationNote.value='定位误差约 '+Math.round(coords.accuracy)+' 米，请核对位置。'
  },()=>{
    if(attempt!==geoAttempt)return
    locating.value=false
    locationNote.value='暂未获取位置，可在下方地图手动标记。'
  },{timeout:10000,maximumAge:30000,enableHighAccuracy:true})
}
function away(s:string){
 const pos=pointOf(s)?.position
 if(!pos||!here.value)return ''
 const m=distance(pos,here.value)
 return (m<100?'距交接点不足 100 米':'距交接点约 '+metres(Math.round(m/100)*100))+' · 步行约 '+walk(m)
}
const showMap=ref(false),tradeCount=ref(0),target=ref('')
const targets=ref<Record<string,string|null>>({})
function setTarget(item:Item,v:string|null){
  targets.value[item.id]=item.targetPrice=v
  for(const row of [selected.value,...results.value.items])if(row?.id===item.id)row.targetPrice=v
}
const folders=ref<Record<string,string>>({}),draftFolder=ref(''),folderStatus=ref('')
const moreTools=ref(false)
import {density as cardMode} from './appearance'
const qduHour=()=>new Date(Date.now()+8*3600000).getUTCHours()
const hour=ref(qduHour())
const newsBox=ref<HTMLDialogElement>()
const openMessages=()=>!props.user&&props.announcement?newsBox.value?.showModal():messages()
const readingChart=ref(false)
const rankBox=ref<HTMLDialogElement>(),ranking=ref<Highlight[]>([]),rankError=ref('')
async function allRanks(){
  readingChart.value=true
  rankBox.value?.showModal()
  ranking.value=[]
  rankError.value=''
  if(!campusChart.value){
    ranking.value=feedItems.value.slice()
    if(!ranking.value.length)rankError.value=showcaseHint.value
    return
  }
  try{
    ranking.value=(await api<{items:Highlight[]}>('discover?full=1&period='+ranked.value)).items
    if(!ranking.value.length)rankError.value='当前还没有上榜商品'
  }catch{rankError.value='榜单暂时无法加载，请稍后再试'}
}
const light=computed(()=>hour.value<6||hour.value>=18?'moon':hour.value<11?'dawn':hour.value<14?'sun':'afternoon')
const greeting=computed(()=>hour.value<6?'夜深了，早点休息':hour.value<11?'早上好':hour.value<14?'中午好':hour.value<18?'下午好':'晚上好')
const pocket=ref<InstanceType<typeof Pocket>>()
const entries=ref<string[]>([]),activity=ref(''),visual=ref(false),camera=ref<HTMLInputElement>()
const names=computed(()=>[...new Set(Object.values(folders.value).filter(Boolean))])
async function loadFolders(){
  if(!props.user)return
  try{
    const rows=await api<{listingId:string;folder:string;targetPrice:string|null}[]>('community/folders')
    targets.value=Object.fromEntries(rows.map(r=>[r.listingId,r.targetPrice]))
    folders.value=Object.fromEntries(rows.map(r=>[r.listingId,r.folder]))
  }catch(e){folderStatus.value=(e as Error).message}
}
const assigningFolder=ref(false)
const quickFolder=ref('')

async function assignFolder(id:string,folder:string){
  if(assigningFolder.value)return
  assigningFolder.value=true
  try{
    await api('community/folders/'+id,'POST',{folder})
    folders.value[id]=folder
    if(filters.value.folder&&!names.value.includes(filters.value.folder))filters.value.folder=''
    if(previewItem.value?.id===id)previewDialog.value?.close()
    folderStatus.value=''
    confirmAction('分组已保存')
    if(favorites.value)load()
  }catch(e){folderStatus.value=(e as Error).message}
  finally{assigningFolder.value=false}
}
function locateOrder(kind:string,id?:string){
  showTrades()
  target.value=id||''
  courierStart.value=kind==='courier'
}
async function openCampusMap(){
  moreTools.value=false
  showMap.value=!showMap.value
  await nextTick()
  if(showMap.value){
    const map=document.querySelector('.market>.qdu')
    if(map)window.scrollTo({top:scrollY+map.getBoundingClientRect().top-headerHeight.value-72,behavior:'instant'})
  }
}
function choosePlace(name:string){
  if(filters.value.place===name)return
  filters.value.place=name
  load()
}
function quickFilter(key:string){
  if(key==='near'&&!props.user)return emit('account',false)
  const off=filters.value.quick===key
  resetFilters()
  search.value=category.value=''
  section.value=off?'':key==='donate'?'GIFT':''
  filters.value.quick=off?'':key
  sort.value='new'
  load()
}
const courierStart = ref(false)
watch(showMap,open=>{if(!open)here.value=undefined})
function openCourier(){
  if(!props.user)return emit('account',false,'courier')
  showTrades()
  courierStart.value=true
}
const inbox=ref(false),thread=ref(''),unread=ref(0)
const unreadBadge=ref<HTMLElement>()
watch(unread,(now,prev)=>{
  if(now>prev&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
    unreadBadge.value?.animate([{scale:1},{scale:1.18,translate:'0 -3px',offset:.4},{scale:1}],{duration:300,easing:'ease-out'})
  }
},{flush:'post'})
const sections={'':'全部闲置',suggest:'为你推荐',WANTED:'求购专区',GRAD:'毕业季',GIFT:'免费赠送',books:'教材专区',FOUND:'失物招领',SWAP:'以物换物',RENT:'校园租赁',history:'浏览记录'} as const
const section=ref<keyof typeof sections>('')
type SectionKey=keyof typeof sections
const shortSections:Record<SectionKey,string>={'':'全部',suggest:'推荐',WANTED:'求购',GRAD:'毕业',GIFT:'赠送',books:'教材',FOUND:'失物',SWAP:'换物',RENT:'租赁',history:'足迹'}
const sectionOrder=computed(()=>{
  const first=entries.value.length?entries.value:['','suggest','WANTED','books','history']
  return [...new Set([...first,...Object.keys(sections)])].filter((k):k is SectionKey=>Object.hasOwn(sections,k))
})
const mainSections=computed(()=>sectionOrder.value.slice(0,(entries.value.length||props.user)?5:4))
const extraSections=computed(()=>sectionOrder.value.slice(mainSections.value.length))
const moreToggle=ref<HTMLButtonElement>()
function closeTools(){
  if(!moreTools.value||document.querySelector('dialog[open]'))return
  moreTools.value=false
  moreToggle.value?.focus({preventScroll:true})
}
const secondary=ref(false)
const following=ref(false)
const searchKey='market:search:'+(props.user?.id??'guest')
const historyItems=ref<string[]>([])
try{historyItems.value=JSON.parse(localStorage.getItem(searchKey)||'[]')}catch{}
const hot=ref<string[]>([])
const suggestions=ref<string[]>([])
const matches=ref<Pick<Highlight,'id'|'title'|'category'|'image'|'price'|'zone'|'coverX'|'coverY'>[]>([])
function quickCategory(key:string){
  inbox.value=trades.value=false
  focusSearch.value=false
  search.value=''
  resetFilters()
  section.value=''
  category.value=key
  sort.value='new'
  load()
}
const header=ref<HTMLElement>(),headerHeight=ref(56)
const headerSize=new ResizeObserver(()=>{
  headerHeight.value=header.value?.offsetHeight??56
  onScroll()
})
const pinned=ref(false),billboard=ref<HTMLElement>()
const showTop=ref(false),topButton=ref<HTMLElement>()
const navHidden=ref(false)
let anchor=0
function onScroll(){
 const y=Math.max(0,window.scrollY)
 showTop.value=y>440
 if(showTop.value)topButton.value?.style.setProperty('--progress',Math.min(360,360*y/Math.max(1,document.documentElement.scrollHeight-innerHeight))+'deg')
 const banner=billboard.value,rect=banner?.getBoundingClientRect()
 if(banner&&rect){
   const progress=quiet()?0:Math.min(1,Math.max(0,(headerHeight.value-rect.top)/Math.max(1,rect.height-20)))
   const amount=progress*progress*(3-2*progress)
   banner.parentElement?.style.setProperty('--collapse',String(amount))
   header.value?.style.setProperty('--compact-head',String(quiet()?0:Math.min(1,y/135)))
   pinned.value=!servicePage.value&&rect.bottom<headerHeight.value
 }else pinned.value=false
 if(Math.abs(y-anchor)<12&&y>90)return
 navHidden.value=y>110&&y>anchor&&y+innerHeight<document.documentElement.scrollHeight-10
 anchor=y
}
watch(pinned,on=>{
  const box=billboard.value?.firstElementChild
  if(on&&box&&!quiet())play(box,'pin',[{translate:'-50% -10px',opacity:.6},{translate:'-50% 0',opacity:1}],190)
},{flush:'post'})
function scrollHome(){window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
const announcements=ref<{id:string;body:string}[]>([])
const expanded=ref(false)
watch(expanded,async(open,_,cleanup)=>{
  if(quiet())return
  const below=billboard.value?.closest('.bazaar')?.querySelectorAll<HTMLElement>(':scope>.filters,:scope>.filter-tags,:scope>.listing-grid,:scope>.empty')
  if(!below)return
  let cancelled=false
  cleanup(()=>{cancelled=true})
  const origins=Array.from(below,el=>[el,el.getBoundingClientRect().top] as const)
  for(const [el] of origins)for(const a of el.getAnimations())if(a.id==='filter-space')a.cancel()
  await nextTick()
  if(cancelled||expanded.value!==open)return
  const moves=origins.filter(([el])=>el.isConnected).map(([el,y])=>[el,y-el.getBoundingClientRect().top] as const)
  for(const [el,delta] of moves){
    if(Math.abs(delta)>1)play(el,'filter-space',[{translate:'0 '+delta+'px'},{translate:'0 0'}],260)
  }
})
const defaults=()=>({semester:'',place:'',folder:'',quick:'',school:'',campaign:'',campus:'',min:'',max:'',condition:'',major:'',grade:'',course:''})
const filters=ref(defaults())
const prices=useFormErrors()
watch(()=>[filters.value.min,filters.value.max],()=>prices.clear(),{flush:'sync'})
function validPrices(){
  const {min,max}=filters.value
  const invalidMin=!!min && !moneyPattern.test(min.trim())
  const invalidMax=!!max && !moneyPattern.test(max.trim())
  const hint='格式如 12.50'
  if(prices.check({
    min:invalidMin&&hint,
    max:invalidMax?hint:!invalidMin&&!!max&&Number(min)>Number(max)&&'不能低于最低价'
  }))return true
  expanded.value=true
  return false
}
function applyFilters(){
  if(!validPrices())return
  expanded.value=false
  void load()
}
const focusSearch=ref(false)
const compactScreen=matchMedia('(max-width:660px)')
let lastHome=-Infinity,homeTimer=0
function tapHome(e:MouseEvent){
  clearTimeout(homeTimer)
  if(!compactScreen.matches||!e.detail||inbox.value||mine.value||favorites.value||trades.value){void home();return}
  if(e.timeStamp-lastHome<295){lastHome=-Infinity;scrollHome();return}
  lastHome=e.timeStamp
  homeTimer=window.setTimeout(()=>{if(!inbox.value&&!trades.value&&!favorites.value&&!mine.value)void home()},295)
}
onUnmounted(()=>clearTimeout(homeTimer))
const navIndex=computed(()=>inbox.value?4:trades.value?3:favorites.value?2:mine.value?1:0)
watch([navIndex,favorites],()=>{
  const logo=header.value?.querySelector('.brand-mark')
  if(!logo||quiet())return
  play(logo,'sprint',[{translate:'0 0'},{translate:'8px -3px',rotate:'11deg'},{translate:'15px 0',rotate:'-6deg'},{translate:'8px -4px',rotate:'9deg'},{translate:'0 0',rotate:'0deg'}],420)
  for(const leg of logo.querySelectorAll('.leg'))play(leg,'legs',[0,7,-6,6,-4,0].map(x=>({translate:(leg.classList.contains('other')?-x:x)+'px 0'})),420)
},{flush:'post'})
const searchBox=ref<HTMLInputElement>()
watch(focusSearch,async open=>{
  const form=searchBox.value?.form
  if(!form||!compactScreen.matches)return
  for(const a of billboard.value?.parentElement?.getAnimations()??[])if(a.id==='page-motion')a.cancel()
  for(const a of form.parentElement?.getAnimations()??[])if(a.id==='pin')a.cancel()
  const from=form.getBoundingClientRect()
  if(!open)searchBox.value?.blur()
  await nextTick()
  if(quiet()||focusSearch.value!==open||!form.isConnected)return
  const to=form.getBoundingClientRect()
  if(to.width&&from.width)play(form,'search-zoom',[{transformOrigin:'top left',transform:'translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px) scaleX('+from.width/to.width+')'},{transformOrigin:'top left',transform:'none'}],245)
})
function eraseQuery(){
  const field=searchBox.value
  if(field&&search.value&&!quiet()){
    const text=document.createElement('span')
    text.textContent=search.value
    const layer=float(text,document.body,field.getBoundingClientRect(),'erase-query')
    layer.style.font=getComputedStyle(field).font
    ephemeral(layer,[{translate:'0 0',opacity:1},{translate:'18px 0',opacity:0}],145,'erase-query')
  }
  search.value='';field?.focus();focusSearch.value=true
  if(!servicePage.value)void load()
}
const hasFilters=computed(()=>badges.value.length>0)
function clearSearchFilters(){
  saleState.value=''
  search.value=''
  category.value=section.value==='books'?'TEXTBOOK':''
  filters.value=defaults()
  following.value=expanded.value=focusSearch.value=false
  load()
}
function editSearch(){
  focusSearch.value=true
  void nextTick(()=>searchBox.value?.focus())
}
// A tap while the mobile search panel opens can end without a synthetic click.
let queryTap:Touch|undefined
function startQueryTap(e:TouchEvent){
  queryTap=e.touches.length===1&&e.target instanceof HTMLButtonElement?e.touches[0]:undefined
}
function finishQueryTap(e:TouchEvent){
  const start=queryTap,end=e.changedTouches[0]
  queryTap=undefined
  if(!start||!end||e.touches.length||start.identifier!==end.identifier||!e.cancelable||e.defaultPrevented)return
  const button=start.target
  if(!(button instanceof HTMLButtonElement)||Math.hypot(start.clientX-end.clientX,start.clientY-end.clientY)>8)return
  if(!button.contains(document.elementFromPoint(end.clientX,end.clientY)))return
  e.preventDefault()
  button.click()
}
function closeSuggestions(){
  focusSearch.value=false
  searchBox.value?.blur()
}
function leaveSearch(e:FocusEvent){
  if(!(e.relatedTarget instanceof Element && e.relatedTarget.closest('[role="search"],.queries')))focusSearch.value=false
}
function dismissSearch(event:Event){
  if(event.target instanceof Element && !event.target.closest('[role="search"],.queries'))focusSearch.value=false
}
const more=ref<HTMLElement>()
let observer:IntersectionObserver|undefined
const appending=ref(false)
const {previewPhoto,beginPhoto,stopPreview,hoverPhoto,leavePhoto,pressCard,moveCard,releaseCard,guardSwipe}=useCardPhotos()
const newZone=computed(()=>section.value==='FOUND'&&secondary.value?'LOST':section.value in zones?section.value as Zone:'SALE')
const terms=ref(''),returnAt=ref('')
const rentTotal=computed(()=>{
  const days=Math.ceil((Date.parse(returnAt.value)-Date.parse(scheduled.value))/86400000)
  return days>0?days+' 天 · 合计 ¥'+(days*Number(selected.value?.price)).toFixed(2):'不足一天按一天计'
})
function localStorageClear(){if(props.user)void api('plus/clear-search','POST',{}).catch(()=>{});try{localStorage.removeItem(searchKey)}catch{}}
function submitSearch(value=search.value){
  inbox.value=trades.value=false
  searchBox.value?.blur()
  const q=value.trim()
  if(q)void api('search-term','POST',{term:q}).catch(()=>{})
  search.value=q
  if(q)historyItems.value=[q,...historyItems.value.filter(x=>x!==q)].slice(0,8)
  try{localStorage.setItem(searchKey,JSON.stringify(historyItems.value))}catch{}
  focusSearch.value=false
  if(pinned.value)window.scrollTo({top:0,behavior:'instant'})
  load(1,false,'track')
}
type Campaign={id:string;title:string;body:string;filter:string}
const campaigns=ref<Campaign[]>([])
const selectedTopic=ref('')
const activeTopic=computed(()=>campaigns.value.find(c=>c.id===selectedTopic.value&&c.filter===filters.value.campaign))
function topic(c:Campaign){
  const off=activeTopic.value?.id===c.id
  resetFilters()
  selectedTopic.value=off?'':c.id
  filters.value.campaign=off?'':c.filter
  search.value=category.value=section.value=''
  load()
}
const waitlist=ref(true)
const ranks={hot:'校园热榜',today:'今日热榜',week:'本周热榜',rising:'热度飙升榜'}
const period=ref<keyof typeof ranks>('hot')
const ranked=ref(period.value)
const campusTabs={hot:'校园',today:'今日',week:'本周',rising:'飙升'}
function stale(item:Item){
  return item.seller.id!==props.user?.id&&['SALE','GRAD'].includes(item.zone)&&item.status==='AVAILABLE'&&
    (!!item.staleNoticeAt||freshnessNow.value-Date.parse(item.confirmedAt||item.createdAt)>=23*86400000)
}
function cardBadges(item:Item){
  const badges:{label:string;className:string}[]=[]
  if(stale(item))badges.push({label:'可能已售出',className:'drop-tag'})
  if(!difference(item)&&discounted(item))badges.push({label:'降 ¥'+(Number(item.previousPrice)-Number(item.price)).toFixed(2).replace(/\.00$/,''),className:'drop-tag'})
  if(item.purpose)badges.push({label:item.purpose,className:'purpose-tag'})
  if(item.deal)badges.push({label:item.deal,className:'deal-tag'})
  if(freshnessNow.value-Date.parse(item.createdAt)<600000)badges.push({label:'刚刚发布',className:'fresh-tag'})
  return badges.slice(0,1)
}
const freshnessNow=ref(Date.now())
const wantedTitle=ref('')
function startWanted(){
  create('WANTED',search.value.trim())
}
const emptyMessage=computed(()=>{
  if(search.value.trim())return '没有找到“'+search.value.trim()+'”相关商品'
  if(hasFilters.value)return '没有符合当前条件的商品'
  if(mine.value)return '你还没有发布商品'
  if(favorites.value)return '还没有在售的收藏，去看看心动的好物吧'
  if(section.value==='history')return '还没有足迹，逛过的在售好物会出现在这里'
  if(section.value==='WANTED')return '还没有求购信息'
  return '暂时没有在售商品'
})
const spotlight=ref<Highlight[]>([])
const servicePage=computed(()=>inbox.value||trades.value)
const simpleHero=computed(()=>mine.value||favorites.value||servicePage.value)
const campusChart=computed(()=>!simpleHero.value&&!visual.value&&!section.value&&!hasFilters.value&&!showMap.value)
const chartPending=ref(true),chartFailed=ref(false)
const feedTabs={current:'当前',recent:'最新',popular:'热度',saved:'收藏'}
const feedOrder=ref<keyof typeof feedTabs>('current')
const feedTitle=computed(()=>{
  if(visual.value)return '相似商品'
  if(search.value.trim())return '搜索结果'
  if(newZone.value==='LOST')return '寻物启事'
  if(section.value)return sections[section.value]
  if(showMap.value)return '校园地图'
  if(category.value)return categories[category.value as keyof typeof categories]
  return '筛选结果'
})
const showcaseLabel=computed(()=>campusChart.value?ranks[ranked.value]:feedTitle.value)
const rankIndex=computed(()=>campusChart.value?Object.keys(ranks).indexOf(period.value):Object.keys(feedTabs).indexOf(feedOrder.value))
const loadedQuery=ref('')
const feedPending=computed(()=>!visual.value&&(loadedFeed.value!==feedKey.value||loadedQuery.value!==query.value))
const feedItems=computed(()=>{
  if(campusChart.value||feedPending.value||error.value)return []
  const rows=results.value.items
  switch(feedOrder.value){
    case 'recent':return rows.slice().sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))
    case 'popular':return rows.slice().sort((a,b)=>b.heat-a.heat)
    case 'saved':return rows.slice().sort((a,b)=>b.favoriteCount-a.favoriteCount)
    default:return rows
  }
})
const showcaseItems=computed(()=>campusChart.value?spotlight.value:feedItems.value.slice(0,5))
const showcaseHint=computed(()=>{
  if(campusChart.value)return chartPending.value?'正在加载热榜…':chartFailed.value?'热榜暂时无法加载':'暂时没有上榜商品'
  if(error.value)return '商品暂时无法加载'
  if(loading.value)return '正在加载商品…'
  if(feedPending.value)return expanded.value?'应用筛选后更新商品':'正在匹配商品…'
  return '暂无匹配商品'
})
const seen=ref(new Set<string>())
let discovery=0
let refreshHot:number
async function discover(){
  const version=++discovery,requested=period.value
  try{
    const r=await api<{entries:string[];activity:string;campaigns:Campaign[];spotlight:Highlight[];hot:string[];bulletins:{id:string;body:string}[]}>('discover?period='+period.value)
    if(version!==discovery)return
    chartFailed.value=false
    const change=campusChart.value&&ranked.value!==requested&&!quiet()
    const deck=document.querySelector('.showcase .deck')
    if(change&&deck){
      const out=play(deck,'rank-out',[{scale:1},{scale:.88,opacity:0}],145)
      if(out)await out.finished.catch(()=>{})
      if(version!==discovery)return
    }
    ranked.value=requested
    entries.value=r.entries||[];activity.value=r.activity||''
    campaigns.value=r.campaigns??[]
    spotlight.value=r.spotlight??[]
    hot.value=r.hot;announcements.value=r.bulletins
    if(change){
      await nextTick()
      const next=document.querySelector('.showcase .deck')
      if(next&&campusChart.value&&version===discovery)play(next,'rank-in',[{scale:.88,opacity:0},{scale:1,opacity:1}],260)
    }
  }catch{if(version===discovery){period.value=ranked.value;chartFailed.value=true}}
  finally{if(version===discovery)chartPending.value=false}
}
function resetFilters(){
  saleState.value=''
  filters.value=defaults();following.value=expanded.value=secondary.value=false
}
const followingSeller=ref(false)
async function follow(){
  const i=selected.value
  if(!i||followingSeller.value)return
  if(!props.user)return emit('account',false)
  followingSeller.value=true
  try{await request('/follow/'+i.seller.id,'POST',{followed:!i.following},'community');i.following=!i.following;notifySuccess(i.following?'已关注卖家':'已取消关注')}
  catch(e){problem.value=(e as Error).message}
  finally{followingSeller.value=false}
}
async function relist(){
  if(!selected.value||saving.value)return
  saving.value=true
  try{
    await request('/'+selected.value.id+'/relist','POST',{})
    void discover()
    dialog.value?.close();notifySuccess('商品已重新上架');browse(true)
  }catch(e){problem.value=(e as Error).message}
  finally{saving.value=false}
}
const previewPic=ref('')
const stroll=ref<InstanceType<typeof Stroll>>()
const tight=ref(false)
function tintDetail(e:Event){
  if(quiet())return
  const picture=e.target as HTMLImageElement
  picture.closest<HTMLElement>('.detail')?.style.setProperty('--tone',coverTone(picture)||'#ffda32')
}
function visitSlide(id:string){
  zoom.value?.close()
  if(selected.value?.id!==id)void view(id,undefined,dialog.value?.open?1:0)
}
const clearing=ref(false)
let poll:number
let priorMessages:number|undefined
async function checkUnread(){
  if(!props.user||document.hidden||!navigator.onLine||dialog.value?.open)return
  try{
    const n=await api<{messages:number;notices:number;trades:number;routes:number}>('community/unread')
    if(priorMessages!==undefined&&n.messages>priorMessages)window.dispatchEvent(new Event('xyj:message'))
    priorMessages=n.messages
    unread.value=n.messages+n.notices
    tradeCount.value=(n.trades||0)+(n.routes||0)
  }catch(e){if(e instanceof ApiError&&e.status===401)emit('account',true)}
}
function prepareServicePage(){
  ++revision
  loading.value=appending.value=pinned.value=false
  clearTimeout(debounce)
  focusSearch.value=false
  mine.value=favorites.value=showMap.value=visual.value=false
  search.value=category.value=section.value=''
  resetFilters()
  explicitSort.value=false
  sort.value=props.user?'local':'new'
}
function messages(id=''){
  if(!props.user)return emit('account',false)
  dialog.value?.close()
  remember()
  prepareServicePage()
  thread.value=id
  trades.value=false
  inbox.value=true
  window.scrollTo(0,0)
}
const openingChat=ref(false)
async function chat(){
  if(!props.user)return emit('account',false)
  if(!selected.value||saving.value)return
  saving.value=openingChat.value=true
  try{
    const room=await request<{id:string}>('/talk/'+selected.value.id,'POST',{},'community')
    messages(room.id)
  }catch(e){problem.value=(e as Error).message}
  finally{saving.value=openingChat.value=false}
}
const undoAt=ref(0)
const undoLabel=ref(''),undoBusy=ref(false)
let undoAction:(()=>Promise<void>)|undefined,undoTimer:number
function undoDelay(el:Element){(el as HTMLElement).style.animationDelay=(undoAt.value-performance.now())+'ms'}
function dismissUndo(){
  clearTimeout(undoTimer)
  undoLabel.value=''
  undoAction=undefined
}
function offerUndo(label:string,run:()=>Promise<void>){
  dismissSuccess()
  dismissUndo()
  undoAt.value=performance.now()
  undoLabel.value=label
  undoAction=run
  undoTimer=window.setTimeout(dismissUndo,6000)
}
async function undo(){
  if(!undoAction||undoBusy.value||favoriteBusy.value)return
  undoBusy.value=true
  const restore=undoAction
  dismissUndo()
  try{await restore()}
  catch(e){if(dialog.value?.open)problem.value=(e as Error).message;else error.value=(e as Error).message}
  finally{undoBusy.value=false}
}
const historyBusy=ref(false)
async function collapseCard(id:string){
  const wrap=findCard(id)?.parentElement
  if(!wrap||dialog.value?.open||quiet())return
  const bounds=wrap.getBoundingClientRect()
  if(bounds.top>innerHeight||bounds.bottom<0)return
  const exit=play(wrap,'collapse-card',[{scale:1,opacity:1},{scale:.89,opacity:0}],180)
  if(!exit)return
  exit.effect?.updateTiming({fill:'both'})
  await exit.finished.catch(()=>{})
  return exit
}
async function removeVisit(id:string){
  if(historyBusy.value||section.value!=='history'||!props.user)return
  historyBusy.value=true
  clearing.value=false
  toolsError.value=''
  try{
    await request('/visits/'+id,'DELETE',undefined,'community')
    seen.value.delete(id)
    if(previewItem.value?.id===id)previewDialog.value?.close()
    notifySuccess('已移除这条浏览记录')
    const exit=await collapseCard(id)
    if(section.value==='history')await load(1,false,'',results.value.page)
    exit?.cancel()
  }catch(e){toolsError.value=(e as Error).message}
  finally{historyBusy.value=false}
}
async function clearHistory(){
  if(historyBusy.value)return
  if(!clearing.value){clearing.value=true;return}
  historyBusy.value=true
  try{
    const {clearedAt}=await request<{clearedAt:string}>('/clear-visits','POST',{undoable:true},'community')
    seen.value.clear()
    for(const i of results.value.items){i.seenPrice=null;i.viewed=false}
    offerUndo('浏览记录已清空',async()=>{
      await request('/restore-visits','POST',{clearedAt},'community')
      if(section.value==='history')await load()
    })
    await load()
  }
  catch(e){error.value=(e as Error).message}
  finally{clearing.value=historyBusy.value=false}
}
function switchSection(key:typeof section.value){
  if(['history','suggest'].includes(key)&&!props.user)return emit('account',false)
  resetFilters()
  section.value=key
  if(key==='history')search.value=''
  category.value=key==='books'?'TEXTBOOK':''
  expanded.value=key==='books'
  clearing.value=false
  explicitSort.value=false
  sort.value=key==='books'&&props.user?'study':props.user&&!['history','suggest'].includes(key)?'local':'new'
  load()
}
const scheduled = ref('')
const message = ref('')
const favoriteId=ref('')
const favoriteBusy=computed(()=>!!favoriteId.value)
const search = ref('')
const category = ref('')
const explicitSort=ref(false)
const sort = ref(props.user?.campus?'local':'new')
const previewItem=ref<Item>(),previewDialog=ref<HTMLDialogElement>()
const {compared,compareDialog,openComparison,included,compare}=useComparison(previewDialog)
const hidden=ref<{title:string;id:string}[]>([]),toolsError=ref('')
const burst=ref(''),savingHidden=ref(false)
let burstTimer=0
const titleHeld=ref(false)
function preview(i:Item,title=false){
 titleHeld.value=title
 toolsError.value=''
 quickFolder.value=folders.value[i.id]||''
 folderStatus.value=''
 previewItem.value=i
 previewDialog.value?.showModal()
}
async function hiddenItems(){
 if(!props.user)return
 try{hidden.value=await api('listings/hidden')}catch(e){toolsError.value=(e as Error).message}
}
async function hideItem(id:string,hide:boolean,restorePages=1){
 if(savingHidden.value)return
 savingHidden.value=true;toolsError.value=''
 try{
   await api('listings/'+id+'/hidden','PUT',{hidden:hide})
   if(hide){
     previewDialog.value?.close()
     const wrap=findCard(id)?.parentElement
     if(wrap&&!quiet()){
       const exit=play(wrap,'hide-card',[{opacity:1},{translate:'-65% 0',opacity:0}],220)
       if(exit){exit.effect?.updateTiming({fill:'both'});await exit.finished.catch(()=>{})}
     }
     compared.value=compared.value.filter(r=>r.id!==id)
   }
   // Keep already loaded pages in place so a late-page undo has a visible target.
   const pages=Math.max(restorePages,results.value.page),originalQuery=query.value
   await Promise.all([load(1,false,'',pages),discover(),hiddenItems()])
   await nextTick()
   if(hide)offerUndo('已隐藏，减少同类推荐',()=>hideItem(id,false,originalQuery===query.value?pages:1))
   const wrap=findCard(id)?.parentElement
   if(wrap){
     wrap.getAnimations().find(a=>a.id==='hide-card')?.cancel()
     if(!hide&&!quiet())play(wrap,'restore-card',[{translate:'-65% 0',opacity:0},{translate:'0 0',opacity:1}],285)
   }
 }catch(e){toolsError.value=(e as Error).message}finally{savingHidden.value=false}
}
type Preset=Pick<FeedState,'category'|'sort'|'section'|'filters'|'secondary'|'following'|'search'>&{name:string}
const presetName=ref(''),presets=ref<Preset[]>([]),presetMessage=ref('')
const filterLabel=computed(()=>presetName.value.trim()||[section.value?sections[section.value]:'',...badges.value.map(b=>b.label)].filter(Boolean).join(' · '))
const presetKey='xyj:filters:'+ (props.user?.id||'guest')
try{
 const data=JSON.parse(localStorage.getItem(presetKey)||'[]')
 if(Array.isArray(data))presets.value=data.filter(p=>p&&typeof p.name==='string'&&p.filters&&Object.keys(defaults()).every(k=>typeof p.filters[k]==='string'))
}catch{}
function storePreset(remove?:string){
 if(!remove&&!validPrices())return
 const name=remove||presetName.value.trim()
 if(!name){presetMessage.value='先起个名字，例如「浮山百元内」';return}
 const next=presets.value.filter(p=>p.name!==name)
 if(!remove)next.unshift({name,section:section.value,category:category.value,sort:sort.value,
  filters:{...filters.value},secondary:secondary.value,following:following.value,search:search.value})
 try{
  localStorage.setItem(presetKey,JSON.stringify(next))
  presets.value=next;presetName.value='';presetMessage.value='';notifySuccess(remove?'已移除':'已保存到本机')
 }catch{presetMessage.value='本机存储空间不足'}
}
function applyPreset(p:Preset){
 explicitSort.value=true;category.value=p.category;sort.value=p.sort;section.value=p.section;search.value=p.search
 filters.value={...p.filters};following.value=p.following;secondary.value=p.secondary
 expanded.value=focusSearch.value=showMap.value=false
 void load()
}
watch(moreTools,v=>{if(v){void hiddenItems();void readContacts()}})
const quickNames:Record<string,string>={near:'同校区好物',drops:'刚刚降价',donate:'爱心捐赠'}
const filterNames={semester:'学期',place:'地点',folder:'收藏分组',quick:'精选',school:'学校',campaign:'专题',campus:'校区',min:'最低价',max:'最高价',condition:'成色',major:'专业',grade:'年级',course:'课程'}
const badges=computed(()=>{
  const badges:{key:string;label:string;clear:()=>void}[]=[]
  const add=(key:string,label:string,clear:()=>void)=>badges.push({key,label,clear:()=>{clear();load()}})
  if(search.value.trim())add('search',search.value.trim(),()=>search.value='')
  if(category.value&&section.value!=='books')add('category',categories[category.value as keyof typeof categories],()=>{
    category.value=filters.value.major=filters.value.grade=filters.value.course=''
  })
  if(mine.value&&saleState.value)add('state',statuses[saleState.value],()=>saleState.value='')
  if(following.value)add('following','仅看关注',()=>following.value=false)
  for(const key of Object.keys(filterNames) as (keyof typeof filterNames)[]){
    const value=filters.value[key]
    if(value.trim())add(key,filterNames[key]+' · '+(key==='quick'?quickNames[value]:key==='campaign'?campaigns.value.find(c=>c.filter===value)?.title||value:key==='condition'?conditions[value as keyof typeof conditions]:value),()=>filters.value[key]='')
  }
  return badges
})
const photos=computed(()=>selected.value?.image?[selected.value.image,...selected.value.gallery]:[])
const detailImageFailed=ref(false),zoomImageFailed=ref(false)
watch(previewPic,()=>{detailImageFailed.value=zoomImageFailed.value=false})
const suggestionIndex=ref(-1)
function navigateSuggestions(e:KeyboardEvent){
  if(e.isComposing||!suggestions.value.length)return
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const n=suggestions.value.length
    suggestionIndex.value=(suggestionIndex.value+(e.key==='ArrowDown'?1:suggestionIndex.value===-1?0:-1)+n)%n
  }else if(e.key==='Enter'&&suggestionIndex.value>=0){
    e.preventDefault()
    submitSearch(suggestions.value[suggestionIndex.value])
  }
}
let suggestTimer:number
watch([search,focusSearch],([value,focus],_,onCleanup)=>{
  suggestionIndex.value=-1
  suggestions.value=[]
  matches.value=[]
  if(!focus||!value.trim()||mine.value||favorites.value)return
  let active=true
  suggestTimer=window.setTimeout(async()=>{
    try{
      const data=await api<{titles:string[];items?:typeof matches.value}>('listings/suggestions?q='+encodeURIComponent(value.trim()))
      if(active){suggestions.value=data.titles??[];matches.value=data.items??[]}
    }catch{ /* 搜索框仍然可以直接提交 */ }
  },180)
  onCleanup(()=>{active=false;clearTimeout(suggestTimer)})
})
const loading = ref(true)
const loadedFeed=ref('')
const feedKey=computed(()=>mine.value?'mine':favorites.value?'favorites':'market')
watch([feedTitle,feedKey],()=>feedOrder.value='current')
const error = ref('')
const dialog = ref<HTMLDialogElement>()
const panel = ref<'preview' | 'edit' | 'offline' | 'loading' | 'book' | 'person'>('loading')
watch(panel,(next,prev)=>{
  const box=dialog.value
  if(!box)return
  box.scrollTop=0
  if(prev==='preview'&&['book','person','offline'].includes(next)&&!quiet()){
    const incoming=box.querySelector(':scope>.booking,:scope>.person,:scope>.confirm,:scope>p')
    if(incoming)play(incoming,'panel-in',[{translate:'0 22px',opacity:0},{translate:'0 0',opacity:1}],260,75)
  }
},{flush:'post'})
let relatedDirection=0
function retreat(el:Element,done:()=>void){
  if(relatedDirection&&panel.value==='loading'&&el instanceof HTMLElement&&el.matches('.detail')&&!quiet()){
    el.inert=true
    el.setAttribute('aria-hidden','true')
    Object.assign(el.style,{position:'absolute',width:el.offsetWidth+'px',top:(el.offsetTop-(dialog.value?.scrollTop??0))+'px'})
    const a=play(el,'related-out',[{translate:'0 0',opacity:1},{translate:-relatedDirection*55+'px 0',opacity:0}],155)
    if(a){a.oncancel=a.onfinish=done;return}
  }
  if(!(el instanceof HTMLElement)||!el.matches('.detail')||!['book','person','offline'].includes(panel.value)||quiet())return done()
  el.inert=true
  Object.assign(el.style,{width:el.offsetWidth+'px',top:(el.offsetTop-(dialog.value?.scrollTop??0))+'px',position:'absolute',transformOrigin:'center '+(dialog.value?.scrollTop??0)+'px'})
  const a=play(el,'panel-out',[{scale:1,opacity:1},{scale:.91,opacity:0}],215)
  if(a)a.oncancel=a.onfinish=done
  else done()
}
const selected = ref<Item | null>(null)
const {zoom,scale,panX,panY,zoomed,movingPhoto,touchPhoto,movePhoto,endPhoto,tapPhoto,stepPhoto,closePhoto,resetZoom,showPhoto}=usePhotoZoom(photos,previewPic,dialog)
watch([()=>selected.value?.id,panel],([id,stage],_,cleanup)=>{
  const item=selected.value
  if(!id||!item||stage!=='preview'||item.moderated)return
  let pending=false,active=true
  async function refreshAvailability(){
    if(!active||pending||document.hidden||!navigator.onLine||!dialog.value?.open||!item)return
    pending=true
    try{
      const {status}=await api<Pick<Item,'status'>>('listings/'+encodeURIComponent(item.id)+'/availability')
      if(!active||selected.value!==item||!Object.hasOwn(statuses,status)||status===item.status)return
      item.status=status
      const row=results.value.items.find(r=>r.id===id)
      if(row)row.status=status
      await nextTick()
      if(!quiet())for(const tag of [dialog.value?.querySelector('.detail-price .state-flag'),findCard(item.id)?.querySelector('.state-flag,.tag')]){
        if(tag)play(tag,'status-flip',[{transform:'perspective(120px) rotateX(-90deg)',opacity:.15},{transform:'none',opacity:1}],290)
      }
    }catch{/* A failed check must not mark a listing unavailable. */}
    finally{pending=false}
  }
  const interval=window.setInterval(refreshAvailability,20000)
  document.addEventListener('visibilitychange',refreshAvailability)
  window.addEventListener('market-refresh',refreshAvailability)
  cleanup(()=>{active=false;clearInterval(interval);document.removeEventListener('visibilitychange',refreshAvailability);window.removeEventListener('market-refresh',refreshAvailability)})
})
const nextTime=computed(()=>{
  const slots=selected.value?.tradeSlots
  return slots?.length?availableTimes(slots,freshnessNow.value)[0]?.label||'暂无可选时段':'时间可协商'
})
type Contact={peer:{id:string;displayName:string};blocked:boolean;hidden:boolean}
const contacts=ref<Contact[]>([]),contactBusy=ref(false)
async function readContacts(){
  if(!props.user)return
  try{contacts.value=await api<Contact[]>('community/contacts')}
  catch(e){toolsError.value=(e as Error).message}
}
async function setContact(id:string,key:'blocked'|'hidden',value:boolean){
  if(contactBusy.value)return
  contactBusy.value=true
  toolsError.value=problem.value=''
  try{
    await api('community/contacts/'+id,'POST',{[key]:value})
    const item=selected.value
    if(item&&item.seller.id===id)item.contact={hidden:!!item.contact?.hidden,blocked:!!item.contact?.blocked,[key]:value}
    if(key==='hidden'){
      compared.value=compared.value.filter(i=>i.seller.id!==id)
      if(value){
        if(item)dialog.value?.close()
      }
      if(!inbox.value&&!trades.value)await Promise.all([load(),discover()])
    }
    await readContacts()
    notifySuccess(key==='hidden'?(value?'已屏蔽卖家，可在更多中恢复':'已恢复显示'):(value?'已拉黑，不能再发起私聊和预约':'已解除拉黑'))
  }catch(e){(dialog.value?.open?problem:toolsError).value=(e as Error).message}
  finally{contactBusy.value=false}
}
watch(()=>selected.value?.id,id=>{draftFolder.value=id?folders.value[id]||'':'';folderStatus.value=''})
const saving = ref(false)
const problem = ref('')
const {checked,confirmAction}=useConfirmation()
watch(panel,()=>{checked.value=false})
usePageMotion(()=>navIndex.value,
  '.bazaar>.simple-hero,.bazaar>.trades,.bazaar>.inbox,.bazaar>.explore-strip,.bazaar>.personal-tools,.bazaar>.feed-tabs,.bazaar>.products')
let debounce: number
let freshnessTimer=0
let revision = 0
let literalQuery=''
let detailVersion = 0

async function request<T>(path: string, method = 'GET', data?: object, base = 'listings'): Promise<T> {
  try { return await api<T>(base + path, method, data) }
  catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      dialog.value?.close()
      emit('account', true)
    }
    throw e
  }
}
async function byPhoto(e:Event){
  const el=e.target as HTMLInputElement,file=el.files?.[0]
  if(!file)return
  el.value=''
  clearTimeout(debounce)
  inbox.value=trades.value=false
  const version=++revision
  loading.value=true;error.value='';focusSearch.value=false
  try{
    const photoData=await photo(file)
    const lens=document.querySelector('.billboard .camera svg')
    if(lens&&!quiet())play(lens,'shutter',[{scale:1},{scale:.4,rotate:'45deg'},{scale:1,rotate:'0deg'}],260)
    const list=await request<Results>('/visual','POST',{photo:photoData})
    if(version!==revision)return
    resetFilters();section.value=category.value=search.value='';showMap.value=false
    visual.value=true;results.value=list
  }catch(e){if(version===revision)error.value=(e as Error).message}
  finally{if(version===revision)loading.value=false}
}
const confirmingSale=ref(false)
async function confirmSale(item:Item){
  if(confirmingSale.value)return
  confirmingSale.value=true
  try{
    await api('plus/confirm/'+item.id,'POST',{})
    notifySuccess('已确认仍在出售')
    item.staleNoticeAt=null
    item.confirmedAt=new Date().toISOString()
    await load(results.value.page)
  }catch(e){problem.value=(e as Error).message}finally{confirmingSale.value=false}
}
const query=computed(()=>{
  const params = new URLSearchParams({ sort: sort.value, q: search.value.trim() })
  if(section.value&&section.value!=='books')params.set(['suggest','history'].includes(section.value)?'feed':'zone',newZone.value==='LOST'?'LOST':section.value)
  for(const [key,value] of Object.entries(filters.value))if(value.trim())params.set(key,value.trim())
  if(mine.value&&saleState.value)params.set('state',saleState.value)
  if(following.value)params.set('following','1')
  if (category.value) params.set('category', category.value)
  return params.toString()
})
// Snapshot before appearance.ts writes data-density. Reuse the same DOM nodes across layouts.
watch(cardMode,()=>{
  if(quiet())return
  const old=Array.from(document.querySelectorAll<HTMLElement>('section.listing-grid .product-wrap'),el=>({el,b:el.getBoundingClientRect()}))
  void nextTick(()=>{
    const pairs=old.filter(({el})=>el.isConnected).map(({el,b})=>({el,b,to:el.getBoundingClientRect()}))
    for(const {el,b,to} of pairs){
      if(!to.width||!to.height||Math.min(b.top,to.top)>innerHeight||Math.max(b.bottom,to.bottom)<0)continue
      const transform='translate('+(b.left-to.left)+'px,'+(b.top-to.top)+'px) scale('+b.width/to.width+','+b.height/to.height+')'
      play(el,'layout',[{transform,transformOrigin:'0 0',opacity:.65},{transform:'none',transformOrigin:'0 0',opacity:1}],295)
    }
  })
},{flush:'sync'})
let justPublished=''
async function load(page = 1,append=false,mode='',through=page) {
  if(!validPrices()||servicePage.value)return
  visual.value=false
  clearTimeout(debounce)
  const version = ++revision
  appending.value=append
  loading.value = !append
  error.value = ''
  const requestQuery=query.value
  if(mode==='exact')literalQuery=requestQuery
  else if(requestQuery!==literalQuery)literalQuery=''
  const params=new URLSearchParams(requestQuery)
  if(literalQuery===requestQuery)params.set('exact','1')
  params.set('page',String(page))
  if(mode)params.set(mode,'1')
  try {
    const path=mine.value ? '/mine?' : favorites.value ? '/favorites?' : '?'
    const list = await request<Results>(path+params)
    if (version !== revision) return
    if(through>page){
      const ids=new Set(list.items.map(item=>item.id))
      for(let n=page+1;n<=through&&list.page*list.pageSize<list.total;n++){
        params.set('page',String(n))
        const batch=await request<Results>(path+params)
        if(version!==revision)return
        if(!batch.items.length)break
        for(const item of batch.items)if(!ids.has(item.id)){list.items.push(item);ids.add(item.id)}
        list.page=batch.page;list.total=batch.total
      }
    }
    if (!list.items.length && page > 1) return void load(Math.max(1, Math.ceil(list.total / list.pageSize)))
    // Limit reshuffling to the default feed and a short window within each page.
    if(!mine.value&&!favorites.value&&!section.value&&!hasFilters.value&&!visual.value&&!explicitSort.value&&['new','local'].includes(sort.value)){
      let previous=append?results.value.items.at(-1)?.seller.id:undefined
      for(let i=0;i<list.items.length;i++){
        if(list.items[i].seller.id===previous){
          const offset=list.items.slice(i+1,i+5).findIndex(x=>x.seller.id!==previous&&x.priorityBand===list.items[i].priorityBand)
          if(offset>=0)list.items.splice(i,0,...list.items.splice(i+1+offset,1))
        }
        previous=list.items[i].seller.id
      }
    }
    if(append)list.items=[...results.value.items,...list.items.filter(i=>!results.value.items.some(r=>r.id===i.id))]
    const start=append?results.value.items.length:0
    const fresh=mine.value?justPublished:''
    justPublished=''
    stopPreview()
    const replacing=!append&&!fresh&&loadedFeed.value===feedKey.value&&loadedQuery.value!==requestQuery
    const existing=replacing?new Set(results.value.items.map(r=>r.id)):undefined
    results.value = list
    if(existing&&!quiet())void nextTick(()=>{
      if(version!==revision)return
      let order=0
      for(const row of list.items){
        if(existing.has(row.id))continue
        const el=findCard(row.id)?.parentElement
        if(!el)continue
        const rect=el.getBoundingClientRect()
        if(rect.top>=innerHeight)break
        if(rect.bottom>0)el.style.setProperty('--enter-delay',Math.min(order++,6)*18+'ms')
      }
    })
    if(!quiet()&&(append||fresh))void nextTick(()=>{
      if(version!==revision)return
      for(const [index,item] of list.items.slice(start).entries()){
        const card=findCard(item.id)?.parentElement
        if(!card)continue
        if(append)play(card,'more-card',[{opacity:0,translate:'0 15px'},{opacity:1,translate:'0 0'}],250,Math.min(8,index)*27)
        else if(item.id===fresh)play(card,'new-card',[{clipPath:'inset(0 0 100%)',translate:'0 -20px'},{clipPath:'inset(0)',translate:'0 0'}],340)
        else play(card,'make-room',[{translate:'0 -28px',opacity:.5},{translate:'0 0',opacity:1}],300,55)
      }
    })
    loadedFeed.value=feedKey.value
    loadedQuery.value=requestQuery
  } catch (e) {
    if (version === revision) error.value = (e as Error).message
  } finally {
    if (version === revision) loading.value = appending.value = false
  }
}
function delaySearch(event:Event) {
  if(servicePage.value)return
  if(event instanceof InputEvent && event.isComposing)return
  clearTimeout(debounce)
  debounce = window.setTimeout(() => load(), 280)
}
function browse(personal = false, saved = false) {
  if(personal||saved)remember()
  if ((personal || saved) && !props.user) return emit('account', false)
  inbox.value=false
  window.scrollTo(0,0)
  showMap.value=moreTools.value=false
  resetFilters()
  section.value=''
  if(!personal&&!saved)window.dispatchEvent(new Event('refresh-todo'))
  focusSearch.value=false
  trades.value = false
  favorites.value = saved
  mine.value = personal
  search.value = category.value = ''
  explicitSort.value=false
  sort.value = !personal&&!saved&&props.user?'local':'new'
  load()
}
function showTrades() {
  target.value=""
  courierStart.value=false
  remember()
  if (!props.user) return emit('account', false)
  inbox.value=false
  window.scrollTo(0,0)
  prepareServicePage()
  trades.value = true
  clearTimeout(debounce)
}
function tradeRequest<T>(path: string, method = 'GET', data?: object) {
  return request<T>(path, method, data, 'trade')
}
function syncStats(id:string,stats:Counts){
  const {viewCount,favoriteCount,heat}=stats
  for(const row of [selected.value,...results.value.items,...spotlight.value]){
    if(row?.id===id)Object.assign(row,{viewCount,favoriteCount,heat})
  }
  if(sort.value==='hot')results.value.items.sort((a,b)=>b.heat-a.heat||b.favoriteCount-a.favoriteCount||Date.parse(b.createdAt)-Date.parse(a.createdAt)||b.id.localeCompare(a.id))
  void discover()
}
let recording:Promise<void>|undefined
let lastTapId='',lastTapTime=-Infinity
function favoriteTap(item:Item,event:MouseEvent){
  if(event.detail&&lastTapId===item.id&&performance.now()-lastTapTime<380)return
  lastTapId=item.id
  lastTapTime=performance.now()
  void toggle(item,undefined,undefined,event.currentTarget as HTMLElement)
}
async function toggle(item: Item, restoreFolder?:string,restoreTarget?:string,origin?:HTMLElement) {
  if (!props.user) return emit('account', false)
  if (favoriteBusy.value) return
  favoriteId.value = item.id
  problem.value = ''
  try {
    await recording
    const priorTarget=(item.id in targets.value?targets.value[item.id]:item.targetPrice)??undefined
    const priorFolder=folders.value[item.id]||''
    const result=await tradeRequest<Counts & {favorite:boolean;targetPrice?:string|null;folder?:string}>('/favorites/'+item.id,'POST',{favorite:!item.favorite,folder:restoreFolder,targetPrice:restoreTarget})
    const {favorite}=result
    if(result.heat!==undefined)syncStats(item.id,result)
    item.favorite = favorite
    setTarget(item,result.targetPrice??null)
    if(favorite){
      if(restoreFolder!==undefined){
        await nextTick()
        const icon=dialog.value?.querySelector('.sticky-actions button[aria-pressed] svg')??findCard(item.id)?.parentElement?.querySelector('.heart svg')
        if(icon&&!quiet()){
          scatterHeart(icon,true)
          play(icon,'restore-heart',[{scale:.42,fill:'transparent'},{scale:.42,fill:'#f35264',offset:.58},{scale:1,fill:'#f35264'}],310)
        }
      }else flyHeart(origin)
      notifySuccess('已加入收藏','saved')
      clearTimeout(burstTimer);burst.value=item.id
      burstTimer=window.setTimeout(()=>burst.value='',720)
    }
    if(!favorite){
      const icon=origin?.querySelector('svg')
      if(icon&&!quiet())scatterHeart(icon)
      if(icon&&!quiet())play(icon,'unsave',[{scale:1,fill:'#f35264'},{scale:.42,fill:'#f35264',offset:.42},{scale:.42,fill:'transparent',offset:.45},{scale:1,fill:'transparent'}],310)
      delete folders.value[item.id]
      if(selected.value?.id===item.id)draftFolder.value=''
      if(filters.value.folder&&!names.value.includes(filters.value.folder))filters.value.folder=''
      offerUndo('已取消收藏',()=>toggle(item,priorFolder,priorTarget))
    }else{
      dismissUndo()
      folders.value[item.id]=result.folder??restoreFolder??''
      if(selected.value?.id===item.id)draftFolder.value=folders.value[item.id]
    }
    folderStatus.value=''
    const card = results.value.items.find(i => i.id === item.id)
    if (card) card.favorite = favorite
    if (selected.value?.id === item.id) selected.value.favorite = favorite
    if(favorites.value){
      const exit=!favorite?await collapseCard(item.id):undefined
      if(favorites.value)await load(1,false,'',results.value.page)
      exit?.cancel()
    }
  } catch(e) {
    if (dialog.value?.open) problem.value = (e as Error).message
    else error.value = (e as Error).message
  } finally { favoriteId.value = '' }
}
type AddOn={id:string;title:string;location:string;price:string;sibling:boolean}
const extras=ref<AddOn[]>([]),chosen=ref<string[]>([]),togetherError=ref('')
const combined=computed(()=>extras.value.filter(r=>chosen.value.includes(r.id)))
const sum=computed(()=>((combined.value.reduce((n,r)=>n+Math.round(100*Number(r.price)),0)+Math.round(Number(selected.value?.agreedPrice??selected.value?.price)*100))/100).toFixed(2))
async function subscribe(id:string,enabled:boolean){
 if(!props.user)return emit('account',false)
 saving.value=true
 try{
   await api('listings/'+id+'/watch','POST',{enabled})
   if(selected.value?.id===id)selected.value.watching=enabled
   notifySuccess(enabled?'已订阅上架提醒':'已取消上架提醒')
   unavailableWatch.value=enabled
 }catch(e){problem.value=(e as Error).message}
 finally{saving.value=false}
}
const unavailableWatch=ref(false)
const booking=useFormErrors()
watch(scheduled,()=>booking.clear('time','returnAt'))
watch(returnAt,()=>booking.clear('returnAt'))
watch(terms,()=>booking.clear('terms'))
function book() {
  if (!props.user) return emit('account', false)
  booking.clear()
  returnAt.value=terms.value=''
  scheduled.value = message.value = problem.value = ''
  panel.value = 'book'
  waitlist.value=false
  extras.value=[];chosen.value=[];togetherError.value=''
  const item=selected.value
  if(item&&['SALE','GRAD','GIFT'].includes(item.zone))void tradeRequest<AddOn[]>('/together/'+item.id).then(rows=>{
    if(selected.value?.id===item.id&&panel.value==='book')extras.value=rows
  }).catch(()=>{if(selected.value?.id===item.id&&panel.value==='book')togetherError.value='同店商品暂时无法加载，可单独预约。'})
}
async function reserve() {
  if (!selected.value || saving.value) return
  const date = new Date(scheduled.value)
  const zone=selected.value.zone
  problem.value = ''
  if (!booking.check({
    time: !scheduled.value ? '请选择见面时间' : !(date.getTime()>Date.now()) && '请选择未来的见面时间',
    returnAt: zone==='RENT' && (!returnAt.value ? '请选择归还时间' : Date.parse(returnAt.value)<=date.getTime() && '归还时间须晚于见面时间'),
    terms: ['SWAP','RENT'].includes(zone) && !terms.value.trim() && (zone==='RENT'?'请填写归还地点和验收约定':'请填写用来交换的物品')
  }))return
  saving.value = true
  try {
    if(combined.value.length){
      await tradeRequest('/together','POST',{scheduledAt:date.toISOString(),message:message.value,
        items:[{id:selected.value.id,price:selected.value.agreedPrice??selected.value.price},...combined.value.map(({id,price})=>({id,price}))]})
    }else await tradeRequest('/appointments', 'POST', {
      waitlist:waitlist.value,returnAt:selected.value.zone==='RENT'?new Date(returnAt.value).toISOString():undefined,
      terms:terms.value,expectedPrice:selected.value.agreedPrice??selected.value.price,scheduledAt: date.toISOString(), message: message.value, listingId: selected.value.id,
    })
    checkSubmit(dialog.value?.querySelector('.booking'))
    dialog.value?.close()
    notifySuccess('预约已提交')
    showTrades()
  } catch(e) { problem.value = (e as Error).message }
  finally { saving.value = false }
}
const draftKey=ref('')
const launch=ref<InstanceType<typeof PublishMenu>>(),choosing=ref(false),publishZone=ref<Zone>()
function pickType(){
  if(!props.user)return emit('account',false)
  choosing.value=true
  launch.value?.open()
}
async function publishFrom(event:MouseEvent){
  const rect=(event.currentTarget as HTMLElement).getBoundingClientRect()
  create()
  await nextTick()
  const box=dialog.value
  if(!box?.open||quiet())return
  const to=box.getBoundingClientRect()
  play(box,'publish-morph',[{transformOrigin:'top left',transform:'translate('+(rect.x-to.x)+'px,'+(rect.y-to.y)+'px) scale('+rect.width/to.width+','+rect.height/to.height+')',borderRadius:'60px',background:'#ffda32'},{transformOrigin:'top left',transform:'none'}],360)
}
function create(zone?:Zone,title='') {
  if(dialog.value?.open)return
  if (!props.user) return emit('account', false)
  draftKey.value='draft:'+props.user.id
  if(zone){
    try{
      const saved=JSON.parse(localStorage.getItem(draftKey.value)||'null')?.form?.zone
      if((saved&&saved!==zone)||localStorage.getItem(draftKey.value+':zone:'+zone))draftKey.value+=':zone:'+zone
    }catch{}
  }
  wantedTitle.value=title
  publishZone.value=zone
  selected.value = null
  problem.value = ''
  panel.value = 'edit'
  dialog.value?.showModal()
}
const soldId=ref(''),retryId=ref('')
let detailY=0
const trail=ref<string[]>([])
function related(id:string){
  if(!selected.value||selected.value.id===id)return
  trail.value=[...trail.value,selected.value.id].slice(-12)
  void view(id,undefined,1)
}
function detailBack(){
  if(saving.value)return true
  if(selected.value&&['person','book','offline'].includes(panel.value)){
    problem.value=''
    panel.value='preview'
    return true
  }
  if(trail.value.length&&['preview','loading'].includes(panel.value)){
    void view(trail.value.pop()!,undefined,-1)
    return true
  }
  return false
}
function cancelDetail(event:Event){
  if(!event.defaultPrevented&&event.target===dialog.value&&detailBack())event.preventDefault()
}
let edge:{x:number;y:number;time:number}|undefined
function edgeReset(){if(edge)releaseGesture(dialog.value);edge=undefined}
function edgeStart(e:TouchEvent){
  edgeReset()
  if(e.touches.length!==1||e.target instanceof Element&&e.target.closest('input,textarea,select,button,canvas,svg,.qdu-map,dialog dialog'))return
  const t=e.touches[0],bounds=dialog.value?.getBoundingClientRect()
  if(bounds&&!saving.value&&t.clientX>=bounds.left&&t.clientX-bounds.left<=32&&panel.value!=='edit')edge={x:t.clientX,y:t.clientY,time:e.timeStamp}
}
function edgeMove(e:TouchEvent){
  if(!edge||!dialog.value?.open)return
  if(e.touches.length!==1)return edgeReset()
  const t=e.touches[0],dx=t.clientX-edge.x,dy=Math.abs(t.clientY-edge.y)
  if(dy>Math.max(10,dx)||dx< -8)return edgeReset()
  if(dx<5)return
  if(e.cancelable)e.preventDefault()
  followGesture(dialog.value,dx<96?dx:96+80*Math.tanh((dx-96)/80),0)
}
function edgeEnd(e:TouchEvent){
  const start=edge
  edgeReset()
  if(!start||e.touches.length||!dialog.value?.open||saving.value)return
  const t=e.changedTouches[0]
  const dx=t.clientX-start.x,dy=Math.abs(t.clientY-start.y)
  const flick=dx>44&&dx/Math.max(1,e.timeStamp-start.time)>.65
  if((dx>82||flick)&&dy<Math.min(36,dx*.5)&&!detailBack())dialog.value.close()
}
let historyDetail=false
let restoreHistory:(()=>void)|undefined
function backDetail(){
 if(!historyDetail||!dialog.value?.open)return
 if(detailBack()){history.pushState({xyjDetail:true},'',location.href);return}
 historyDetail=false
 dialog.value.close()
}
let sourceCard:HTMLElement|undefined
let sourceTop=0
function expand(id:string,event:MouseEvent){
  if(dialog.value?.open)return
  const photo=previewPhoto.value
  const index=photo?.touch&&photo.id===id?photo.index:0
  if(!index)stopPreview()
  sourceCard=event.currentTarget as HTMLElement
  const b=sourceCard.getBoundingClientRect()
  sourceTop=sourceCard.parentElement?.getBoundingClientRect().top??b.top
  void view(id,undefined,0,index)
}
function collapsing(e:Event){
  if((e as ToggleEvent).newState!=='closed'||panel.value!=='preview'||!sourceCard?.isConnected||!dialog.value)return
  if(selected.value?.id===(sourceCard.dataset.listing??sourceCard.dataset.id)){
    const delta=(sourceCard.parentElement?.getBoundingClientRect().top??sourceTop)-sourceTop
    coverFlight(sourceCard,dialog.value,true,Math.max(-scrollY,delta))
  }
}
function closeDetails(){
  edgeReset()
  if(dialog.value?.open)return
  previewHeight.value=0
  geoAttempt++;locating.value=false;locationNote.value=''
  stopPreview()
  detailVersion++
  relatedDirection=0
  if(historyDetail&&history.state?.xyjDetail)history.back()
  historyDetail=false
  trail.value=[]
  selected.value=null
  const restore=['preview','person','book','loading'].includes(panel.value)&&!trades.value&&!inbox.value
  panel.value='loading'
  if(restore&&sourceCard?.dataset.listing&&sourceCard.isConnected&&!document.querySelector('.cover-flight')&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
    sourceCard.animate([{transform:'scale(.94)',opacity:.6},{transform:'scale(1)',opacity:1}],{duration:240})
  }
  const card=sourceCard,top=sourceTop,y=detailY
  sourceCard=undefined
  if(restore)void nextTick(()=>{
    if(dialog.value?.open)return
    const original=card?.isConnected?card:findCard(card?.dataset.listing)
    original?.focus({preventScroll:true})
    if(original?.dataset.listing&&!quiet())play(original,'return-halo',[{outline:'2px solid #ffcc27'},{outline:'2px solid #ffcc2700'}],700,80)
    window.scrollTo({top:original?scrollY+(original.parentElement??original).getBoundingClientRect().top-top:y,behavior:'instant'})
  })
}
let pendingCover:HTMLImageElement|undefined
function releaseCover(){
  pendingCover?.removeAttribute('src')
  pendingCover=undefined
}
onUnmounted(releaseCover)
function preloadCover(item?:{image:string|null}){
  releaseCover()
  if(quiet()||!item?.image?.startsWith('/api/media/'))return
  const img=pendingCover=new Image()
  img.onload=img.onerror=()=>{if(pendingCover===img)pendingCover=undefined}
  img.fetchPriority='high'
  img.src=item.image
}
const previewHeight=ref(0)
function previewDetails(id:string){
  const from=previewDialog.value?.getBoundingClientRect()
  sourceCard=findCard(id)??undefined
  sourceTop=sourceCard?.parentElement?.getBoundingClientRect().top??0
  previewDialog.value?.close()
  void view(id,from)
}
async function view(id: string,from?:DOMRect,direction=0,photoIndex=0) {
  tight.value=false
  relatedDirection=direction
  previewHeight.value=from?.height??0
  preloadCover([...results.value.items,...spotlight.value].find(i=>i.id===id))
  if(!dialog.value?.open){
    detailY=window.scrollY
    history.pushState({xyjDetail:true},'',location.pathname)
    historyDetail=true
  }
  unavailableWatch.value=false
  soldId.value=retryId.value=''
  const version = ++detailVersion
  selected.value = null
  detailImageFailed.value=zoomImageFailed.value=false
  panel.value = 'loading'
  problem.value = ''
  dialog.value?.showModal()
  try {
    const { item } = await request<{ item: Item }>('/' + encodeURIComponent(id))
    if (version !== detailVersion) return
    if(direction&&dialog.value)dialog.value.scrollTop=0
    selected.value = item
    setTarget(item,item.targetPrice??null)
    previewPic.value=item.gallery?.[photoIndex-1]??item.image??''
    if(props.user?.id!==item.seller.id){
      recording=api<Counts|undefined>('community/visits/'+item.id,'POST',{},3500).then(stats=>{
        if(stats)syncStats(item.id,stats)
        seen.value.add(item.id)
      }).catch(()=>{})
    }
    panel.value = 'preview'
    await nextTick()
    if(direction&&version===detailVersion&&dialog.value?.open&&!quiet()){
      const next=dialog.value.querySelector('.detail:not([inert])')
      if(next)play(next,'related-in',[{translate:direction*55+'px 0',opacity:.2},{translate:'0 0',opacity:1}],280)
    }
    if(from&&version===detailVersion&&dialog.value?.open&&!quiet()){
      const target=dialog.value
      for(const animation of target.getAnimations())if(animation instanceof CSSAnimation)animation.cancel()
      const to=target.getBoundingClientRect()
      if(to.width&&to.height)play(target,'expand-preview',[{transformOrigin:'top left',transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px) scale('+from.width/to.width+','+from.height/to.height+')'},{transformOrigin:'top left',transform:'none'}],300)
    }
    if(!direction&&!from&&version===detailVersion&&dialog.value?.open&&(sourceCard?.dataset.listing??sourceCard?.dataset.id)===item.id)coverFlight(sourceCard,dialog.value)
  } catch (e) {
    if (version !== detailVersion) return
    if(e instanceof ApiError&&e.status===404){soldId.value=id;void discover()}
    else retryId.value=id
    problem.value = (e as Error).message
    load(results.value.page)
  }
}
async function save(data?: Draft) {
  if (saving.value) return
  saving.value = true
  problem.value = ''
  const item = selected.value
  try {
    const revise=item?.status==='OFFLINE'&&!!data
    const path = item ? '/' + encodeURIComponent(item.id) + (revise?'/revise':data ? '' : '/offline') : ''
    const response=await request<{item?:Item}|undefined>(path, data && item && !revise ? 'PATCH' : 'POST', data ?? {})
    checkSubmit(dialog.value?.querySelector('.item-editor'))
    dialog.value?.close()
    void discover()
    if(data&&props.user)try{localStorage.removeItem(item?'draft:'+props.user.id+':'+item.id:draftKey.value)}catch{}
    if(!item&&data){
      const {title,image,category,coverX,coverY}=response?.item??data
      publishedCover.value={title,image,category,coverX,coverY,id:response?.item?.id??'published'}
    }
    notifySuccess(revise?'已保存修改并重新上架':!item ? '商品已发布' : data ? '修改已保存' : '商品已下架',!item&&data?'publish':'')
    if (!item){justPublished=response?.item?.id??'';browse(true)}
    else load()
  } catch (e) { problem.value = (e as Error).message }
  finally { saving.value = false }
}
function online(){
  if(!dialog.value?.open&&!inbox.value&&!trades.value&&!visual.value){void load(1,false,'',results.value.page);void discover()}
}
let stopLive:(()=>void)|undefined
let startY=0
const pulling=ref(0),refreshing=ref(false)
let pullTimer=0
function findCard(id?:string){
  return id?document.querySelector<HTMLElement>('[data-listing="'+CSS.escape(id)+'"]'):null
}
let savedY=0
let savedFeed:FeedState|undefined
function account(){
  remember()
  previousFeed=savedFeed?{owner:props.user?.id??'guest',feed:savedFeed,y:savedY}:undefined
  window.scrollTo(0,0)
  emit('account',false)
}
// Layout offsets stay stable during the entrance and page transitions.
function cardY(card:HTMLElement){
  let y=0
  for(let el:HTMLElement|null=card;el;el=el.offsetParent as HTMLElement|null)y+=el.offsetTop
  return y
}
function remember(){
  if(mine.value||favorites.value||inbox.value||trades.value)return
  savedY=window.scrollY
  const edge=headerHeight.value+(pinned.value?billboard.value?.firstElementChild?.clientHeight??0:0)
  const visible=Array.from(document.querySelectorAll<HTMLElement>('[data-listing]')).find(el=>el.getBoundingClientRect().bottom>edge)
  const anchor=visible&&savedY>edge&&visible.getBoundingClientRect().top<innerHeight?{id:visible.dataset.listing!,top:cardY(visible)-savedY,page:results.value.page}:undefined
  savedFeed={anchor,exact:literalQuery===query.value,explicitSort:explicitSort.value,map:showMap.value,more:moreTools.value,period:period.value,section:section.value,search:search.value,category:category.value,sort:sort.value,filters:{...filters.value},following:following.value,secondary:secondary.value}
}
async function home(){
  if(!savedFeed||(!mine.value&&!favorites.value&&!inbox.value&&!trades.value)){savedFeed=undefined;browse();return}
  await restoreFeed()
}
async function restoreFeed(refresh=false){
  if(!savedFeed)return
  mine.value=favorites.value=inbox.value=trades.value=false
  resetFilters()
  showMap.value=savedFeed.map
  moreTools.value=savedFeed.more
  period.value=savedFeed.period
  section.value=savedFeed.section
  search.value=savedFeed.search
  category.value=savedFeed.category
  explicitSort.value=savedFeed.explicitSort
  sort.value=savedFeed.sort
  filters.value=savedFeed.filters
  following.value=savedFeed.following
  literalQuery=savedFeed.exact?query.value:''
  const target=savedFeed.anchor
  secondary.value=savedFeed.secondary
  savedFeed=undefined
  const y=savedY
  savedY=0
  let restoring=revision+1
  await Promise.all([load(),refresh?discover():undefined])
  await nextTick()
  while(restoring===revision&&(document.documentElement.scrollHeight<y+innerHeight||target&&!findCard(target.id)&&results.value.page<target.page)&&!appending.value&&!loading.value&&!error.value&&results.value.page*results.value.pageSize<results.value.total){
    const page=results.value.page
    restoring++
    await load(page+1,true)
    if(page>=results.value.page)break
    await nextTick()
  }
  await nextTick()
  await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  if(restoring!==revision||mine.value||favorites.value||inbox.value||trades.value)return
  const card=findCard(target?.id)
  window.scrollTo({top:card&&target?cardY(card)-target.top:y,behavior:'instant'})
}
function pressDetail(e:PointerEvent){
  const item=selected.value
  if(!item?.image)return
  beginPhoto(e,item,{index:photos.value.indexOf(previewPic.value),select:n=>{
    if(selected.value===item&&dialog.value?.open)previewPic.value=photos.value[n]
  }})
}
function startPull(e:TouchEvent){
  pulling.value=0
  const inDialog=e.target instanceof Element && e.target.closest('dialog,.showcase,.qdu-map,.gallery-cover,.billboard.searching,.queries,input,textarea,select')
  startY=!inDialog&&window.scrollY===0&&e.touches.length===1?e.touches[0].clientY:0
}
function cancelPull(){
  startY=pulling.value=0
}
function pull(e:TouchEvent){
  if(e.touches.length!==1)return cancelPull()
  if(startY&&scrollY===0&&!dialog.value?.open&&!inbox.value&&!trades.value)
    pulling.value=Math.max(0,Math.min(90,e.touches[0].clientY-startY))
}
function release(){
  if(pulling.value>=75&&!loading.value&&!refreshing.value){
    refreshing.value=true
    const flip=new Promise<void>(done=>{pullTimer=window.setTimeout(done,530)})
    void Promise.allSettled([flip,load(),discover()]).then(()=>refreshing.value=false)
  }
  cancelPull()
}
function next(){
  if(!appending.value&&!loading.value&&results.value.page*results.value.pageSize<results.value.total)
    load(results.value.page+1,true)
}
watch(more,el=>{observer?.disconnect();if(el)observer?.observe(el)})
onMounted(()=>{
  window.addEventListener('online',online)
  document.addEventListener('pointerdown',dismissSearch)
  document.addEventListener('focusin',dismissSearch)
  // Restore the original card position in closeDetails after navigation.
  const scrollMode=history.scrollRestoration
  history.scrollRestoration='manual'
  restoreHistory=()=>{history.scrollRestoration=scrollMode}
  window.addEventListener('popstate',backDetail)
  window.addEventListener('scroll',onScroll,{passive:true})
  window.addEventListener('resize',onScroll)
  if(header.value)headerSize.observe(header.value)
  const dest=props.destination
  const previous=previousFeed
  previousFeed=undefined
  if(previous&&previous.owner===(props.user?.id??'guest')&&!dest){
    savedFeed=previous.feed
    savedY=previous.y
    void restoreFeed(true)
  }else if(dest==='mine'||dest==='favorites')browse(dest==='mine',dest==='favorites')
  else if(dest==='history')switchSection('history')
  else if(dest==='study'){section.value='books';category.value='TEXTBOOK';sort.value='study';load()}
  else if(dest==='trades')showTrades()
  else if(dest==='courier'&&props.user)openCourier()
  else load()
  if(dest){
    if(previous&&previous.owner===props.user?.id){savedFeed=previous.feed;savedY=previous.y}
    emit('consumed')
  }
  if(!previous||previous.owner!==(props.user?.id??'guest')||dest)void discover()
  checkUnread();void loadFolders()
  freshnessTimer=window.setInterval(()=>{freshnessNow.value=Date.now()},30000)
  refreshHot=window.setInterval(()=>{
    hour.value=qduHour()
    if(!document.hidden&&navigator.onLine&&campusChart.value&&!dialog.value?.open)void discover()
  },60000)
  observer=new IntersectionObserver(entries=>{if(entries[0]?.isIntersecting)next()})
  const item=new URLSearchParams(location.search).get('item')
  if(item){history.replaceState(null,'',location.pathname);view(item)}
  if(props.user){
    stopLive=connectLive(()=>emit('account',true))
    window.addEventListener('market-refresh',checkUnread)
    let checkedMinute=Math.floor(Date.now()/60000)
    poll=window.setInterval(()=>{
      const minute=Math.floor(Date.now()/60000)
      if(!live.value||checkedMinute!==minute){checkedMinute=minute;void checkUnread()}
    },6000)
  }
})
onUnmounted(()=>{
  window.removeEventListener('online',online)
  dismissUndo()
  clearInterval(freshnessTimer)
  clearInterval(refreshHot)
  restoreHistory?.()
  window.removeEventListener('popstate',backDetail)
  window.removeEventListener('scroll',onScroll)
  window.removeEventListener('resize',onScroll)
  headerSize.disconnect()
  document.removeEventListener('pointerdown',dismissSearch)
  document.removeEventListener('focusin',dismissSearch)
  clearTimeout(pullTimer);clearTimeout(burstTimer);clearTimeout(debounce);clearInterval(poll);stopLive?.();observer?.disconnect();window.removeEventListener('market-refresh',checkUnread)})
</script>
<template>
  <div class="market bazaar" @touchstart.passive="startPull" @touchmove.passive="pull" @touchend="release" @touchcancel="cancelPull">
    <p class="pull" role="status" v-if="pulling>12||refreshing" :class="{flipping:refreshing}" :style="{top:headerHeight+'px',translate:'-50% '+(refreshing?0:Math.min(0,pulling-72))+'px'}"><Mascot mode="welcome" :key="String(refreshing)" :catching="refreshing"/>{{refreshing?'正在刷新':pulling>=75?'松开刷新':'下拉刷新'}}</p>
    <header ref="header" :class="{'hide-nav':navHidden&&!inbox&&!trades}" @focusin="navHidden=false">
      <div class="brand-area" :class="{'with-return':showTop&&!inbox&&!showMap}">
        <button class="brand" @click="home()" aria-label="校易集">
          <Mascot mode="logo" :reading="focusSearch" :waiting="loading||appending" :thinking="loading&&!!search.trim()" width="42" height="42"/><span>校易集</span>
        </button>
        <button v-show="showTop&&!inbox&&!showMap" class="to-top" ref="topButton" @click="scrollHome" aria-label="回到顶部"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14M12 21V8m-6 6 6-6 6 6"/></svg></button>
      </div>
      <nav aria-label="主导航" :class="{'saved-page':favorites&&!trades&&!inbox}">
        <LiquidNav :page="navIndex"/>
        <button :class="{ active: !mine && !favorites && !trades && !inbox }" @click="tapHome"><svg viewBox="0 0 24 24"><path d="M3 10l9-7 9 7v11H3zM9 21v-7h6v7"/></svg>逛集市</button>
        <button :class="{ active: mine && !trades && !inbox }" @click="browse(true)"><svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM8 9h8m-8 5h5"/></svg>我的发布</button>
        <button data-saved :class="{ active: favorites && !trades && !inbox }" @click="browse(false,true)"><svg viewBox="0 0 24 24"><path d="M12 21C-7 9 7-2 12 7c5-9 19 2 0 14Z"/></svg>我的收藏</button>
        <button class="nav-add" aria-label="发布闲置" aria-haspopup="dialog" :aria-expanded="choosing" @click="pickType"><b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></b>发布</button>
        <button :class="{ active: trades }" :aria-description="tradeCount?tradeCount+' 笔待处理交易':undefined" @click="showTrades"><svg viewBox="0 0 24 24"><path d="M3 7h17l-4-4M21 17H4l4 4"/></svg>我的交易<b class="count" v-if="tradeCount" aria-hidden="true">{{tradeCount>99?'99+':tradeCount}}</b></button>
        <button :class="{active:inbox}" :aria-description="unread?unread+' 条未读消息':undefined" :title="unread?'有 '+unread+' 条未读消息':'消息'" @click="openMessages"><svg viewBox="0 0 24 24"><path d="M3 4h18v14H9l-6 4zM7 9h10m-10 4h6"/></svg>消息<i class="news-dot" v-if="unseen&&!unread" aria-hidden="true"></i><b ref="unreadBadge" class="count" aria-hidden="true" v-if="unread">{{unread>99?'99+':unread}}</b></button>
      </nav>
      <button class="publish" aria-label="发布闲置" @click="publishFrom($event)"><b aria-hidden="true">＋</b> 发布闲置</button>
      <button class="mobile-saved" :aria-pressed="favorites && !inbox && !trades" aria-label="我的收藏" @click="browse(false,true)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C4 15 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-2 7-10 13Z"/></svg>
      </button>
      <Access/>
      <slot />
      <button class="account" :aria-label="user?.displayName||'登录 / 注册'" @click="account()">
        <img v-if="user?.avatar" :src="user.avatar" alt="" class="portrait"/>
        <svg v-else viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg>
        <span v-if="user">{{user.displayName}}</span><span v-else>登录<span class="join-desktop"> / 注册</span></span>
      </button>
    </header>
    <dialog ref="newsBox" class="notice-box" aria-label="消息中心">
      <button class="close" aria-label="关闭" @click="newsBox?.close()">×</button>
      <h2>消息中心</h2><h3>校易集 {{version}} 更新</h3>
      <p>{{announcement}}</p>
      <button @click="emit('read');newsBox?.close()">知道了</button>
      <button class="publish" @click="newsBox?.close();messages()">登录查看私信</button>
    </dialog>
    <dialog ref="rankBox" @close="readingChart=false" class="notice-box" :aria-label="campusChart?'完整榜单':'当前商品列表'">
      <button class="close" aria-label="关闭榜单" @click="rankBox?.close()">×</button>
      <h2>{{showcaseLabel}}{{campusChart?'':' · '+feedTabs[feedOrder]}}</h2>
      <p v-if="!ranking.length" role="status">{{rankError||'正在加载排名…'}}</p>
      <button class="rank-row" v-for="(entry,i) in ranking" :key="entry.id" @click="rankBox?.close();view(entry.id)">
        <b>{{i+1}}</b><ItemArt :item="entry"/><span>{{entry.title}}<small>{{amount(entry)}}</small></span>
        <b v-if="!campusChart&&feedOrder==='saved'">收藏 {{entry.favoriteCount}}</b>
        <b v-else>{{campusChart&&ranked==='rising'?'日增':'热度'}} {{!campusChart||ranked==='hot'?entry.heat:entry.score}}</b>
      </button>
    </dialog>
    <Stroll ref="stroll" :items="results.items" :busy="favoriteBusy" :uid="user?.id" :loading="appending" :error="problem||error"
      :more="results.page*results.pageSize<results.total" @more="next" @favorite="favoriteTap" @view="visitSlide" @login="emit('account',false)"/>
    <PublishMenu ref="launch" @closed="choosing=false" @choose="create"/>
    <Pocket v-if="user&&!servicePage" ref="pocket" :uid="user.id" :word="search" :campus="user.campus" @booked="checkUnread"/>

    <div class="hero-area hot-hero" :class="{'simple-hero':simpleHero}">
    <section ref="billboard" class="billboard" :style="{'--header-height':headerHeight+'px'}" :class="{searching:focusSearch,pinned}">
      <div>
        <div class="sun-label"><DayIcon :light="light"/><span>{{greeting}}{{user?'，'+user.displayName:''}}</span><span v-if="user?.campus" class="campus-name">· {{user.campus}}</span></div>
        <h1 :key="navIndex">{{ inbox ? '我的消息' : trades ? '我的交易' : mine ? '我的发布' : favorites ? '我的收藏' : '逛一逛，淘点好东西' }}</h1>
        <form role="search" @focusout="leaveSearch" @submit.prevent="submitSearch()">
          <button type="button" class="search-switch" :class="{cancel:focusSearch}" :aria-label="focusSearch?'关闭搜索建议':'聚焦搜索'" @mousedown.prevent @click="focusSearch?closeSuggestions():editSearch()"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path :d="focusSearch?'M5 5L19 19M5 19L19 5':'M15 15L21 21M18 18L18 18'"/></svg></button>
          <input ref="searchBox" type="search" enterkeyhint="search" autocomplete="off" v-model="search" @input="delaySearch" @focus="focusSearch=true" @click="focusSearch=true" @keydown.esc.prevent="closeSuggestions" @keydown="navigateSuggestions" aria-autocomplete="list" :aria-activedescendant="suggestionIndex>=0?'match-'+suggestionIndex:undefined" :placeholder="mine?'搜索我的发布':favorites?'搜索我的收藏':'搜商品、描述或地点'" aria-label="搜索商品" maxlength="100" />
          <button v-if="search&&focusSearch" @mousedown.prevent @click="eraseQuery" type="button" aria-label="清空搜索内容" class="erase-query-btn">×</button>
          <input hidden ref="camera" type="file" accept="image/jpeg,image/png,image/webp" @change="byPhoto">
          <button v-if="!mine&&!favorites" class="camera" type="button" aria-label="拍照找相似" title="拍照或选图找相似" @click="camera?.click()"><svg viewBox="0 0 24 24"><path d="M3 6h4l2-3h6l2 3h4v14H3Z"/><circle cx="12" cy="13" r="4"/></svg></button>
          <button type="submit">搜索</button>
        </form>
        <div v-if="focusSearch" class="queries" @touchstart.passive="startQueryTap" @touchmove.passive="queryTap=undefined" @touchcancel="queryTap=undefined" @touchend="finishQueryTap"
          @mousedown.prevent @focusout="leaveSearch" @keydown.esc="closeSuggestions">
          <div v-if="suggestions.length" class="suggestions"><b>匹配商品</b><button v-for="(word,i) in suggestions" :key="word" :id="'match-'+i" :class="{highlight:i===suggestionIndex}" @click="submitSearch(word)"><ItemArt v-if="matches[i]" :item="matches[i]"/>{{word}}<small v-if="matches[i]">{{amount(matches[i])}}</small></button></div>
          <div class="quick-categories" v-if="!mine&&!favorites&&!search.trim()"><b>热门分类</b>
            <button v-for="(label,k) in categories" :key="k" @click="quickCategory(k)"><CategoryIcon :k="k"/>{{label}}</button>
          </div>
          <div v-if="historyItems.length"><b>最近搜索</b><button v-for="word in historyItems" :key="word" @click="submitSearch(word)">{{word}}</button><button class="danger" @click="historyItems=[];localStorageClear()">清空</button></div>
          <div v-if="!suggestions.length&&!historyItems.length&&!hot.length"><b>搜一搜</b><span>试试商品名、课程或青大校内地点</span></div>
          <div><b v-if="hot.length">热门搜索</b><button v-for="word in hot" :key="word" @click="submitSearch(word)">{{word}}</button><button class="fold-queries" @click="closeSuggestions">收起</button></div>
        </div>
      </div>
    </section>
    <HotShowcase v-if="!simpleHero" :period="campusChart?ranked:'feed-'+feedOrder" :local="!campusChart" :label="showcaseLabel"
      :items="showcaseItems" :hint="showcaseHint" :blocked="!!stroll?.opened || readingChart || !!selected || focusSearch || panel==='edit'"
      @open="expand" @ranking="allRanks">
      <div class="rank-tabs" :style="{'--rank-index':rankIndex}">
        <template v-if="campusChart">
          <button v-for="(label,k) in ranks" :key="k" :aria-pressed="period===k" :aria-label="label" @click="period=k;discover()">{{campusTabs[k]}}</button>
        </template>
        <template v-else>
          <button v-for="(label,k) in feedTabs" :key="k" :aria-pressed="feedOrder===k" @click="feedOrder=k">{{label}}</button>
        </template>
      </div>
    </HotShowcase>
    </div>
    <Inbox @order="locateOrder" v-if="inbox&&user" :me="user.id" :start="thread" @view="view" @change="checkUnread" @expired="emit('account',true)" @trades="showTrades">
      <details v-if="announcement" class="message-news" @toggle="($event.target as HTMLDetailsElement).open&&emit('read')">
        <summary>{{unseen?'● ':''}}校易集 {{version}} 更新</summary>{{announcement}}
      </details>
    </Inbox>
    <Trades :campus="user?.campus" :target="target" v-else-if="trades && user" :courier-start="courierStart" :me="user.id" :request="tradeRequest" @view="view" @browse="browse()" @expired="emit('account',true)" />
    <template v-else>
    <div class="explore-strip" v-if="!mine&&!favorites" aria-label="集市工具和专区" role="group" @keydown.esc="closeTools">
      <div class="explore-bar">
        <div class="sections slide-options" v-capsule="section" role="group" aria-label="常用专区">
          <button v-for="key in mainSections" :key="key" :aria-label="sections[key]" :aria-pressed="section===key" @click="switchSection(key);closeTools()">
            <span>{{sections[key]}}</span><span>{{shortSections[key]}}</span>
          </button>
        </div>
        <div class="explore-actions">
          <button class="stroll-start" v-if="results.items.length" @click="stroll?.open()"><svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="m10 8 5 4-5 4Z"/></svg>逛街</button>
          <div class="campus-picker">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-6 9 6H3Zm3 3v6m6-6v6m6-6v6M3 21h18"/></svg>
            <select class="location-switch" aria-label="按交接校区浏览" :value="campuses.find(c=>filters.place?.startsWith(c))||''" @change="choosePlace(($event.target as HTMLSelectElement).value)">
              <option value="">青岛大学</option>
              <option v-for="name in campuses" :key="name">{{name}}</option>
            </select>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>
          </div>
          <button class="delivery-entry map-entry" :aria-pressed="showMap" @click="openCampusMap"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22S4 14 4 9a8 8 0 0 1 16 0q0 5-8 13Z"/><circle cx="12" cy="9" r="2.5"/></svg>青大地图</button>
          <button class="delivery-entry courier-entry" @click="openCourier" aria-label="校园配送">
            <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17H2V5h12v12H9m5-9h4l4 5v4h-1m-4 0h-3M2 9h6"/><circle cx="7" cy="17" r="2"/><circle cx="19" cy="17" r="2"/></svg>
            <span><span class="campus-prefix">校园</span>配送</span>
          </button>
          <button class="pocket-entry cart-entry" @click="user?pocket?.open('cart'):emit('account',false)" aria-label="购物车" :aria-description="pocket?.ids.length?pocket.ids.length+' 件商品':undefined">
            <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4h3l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/></svg>
            购物车<span v-if="pocket?.ids.length" class="cart-count">{{pocket.ids.length>99?'99+':pocket.ids.length}}</span>
          </button>
          <button class="more-tools" ref="moreToggle" :aria-expanded="moreTools" aria-controls="market-tools" @click="moreTools=!moreTools">
            {{moreTools?'收起':'更多'}}<svg class="disclosure" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>
          </button>
        </div>
      </div>
      <div v-if="!moreTools&&extraSections.includes(section)" class="current-zone">
        <button @click="switchSection('')" :aria-label="'退出'+sections[section]">{{sections[section]}}　×</button>
      </div>
      <div v-show="moreTools" id="market-tools" class="explore-panel">
        <div class="tool-row" role="group" aria-label="更多专区">
          <b>更多专区</b>
          <div class="tool-links">
            <button v-for="key in extraSections" :key="key" :aria-pressed="section===key" @click="switchSection(key);closeTools()">{{sections[key]}}</button>
          </div>
        </div>
        <div v-if="user&&moreTools" class="tool-row" role="group" aria-label="校园服务">
          <b>校园服务</b>
          <div class="tool-links">
            <button class="pocket-entry" @click="pocket?.open('wish')">心愿清单</button>
            <Keywords :word="search" @search="submitSearch"/>
          </div>
        </div>
        <div class="tool-row" v-if="campaigns.length" role="group" aria-label="热门专题">
          <b>热门专题</b>
          <div class="tool-links">
            <button v-for="c in campaigns" :key="c.id" :aria-pressed="activeTopic?.id===c.id" @click="topic(c);closeTools()">{{c.title}}</button>
          </div>
        </div>
        <div class="tool-row" v-if="!section||section==='GIFT'" role="group" aria-label="快捷筛选">
          <b>快捷筛选</b>
          <div class="tool-links">
            <button v-for="(name,key) in quickNames" :key="key" :aria-pressed="filters.quick===key" @click="quickFilter(String(key));closeTools()">{{name}}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="market-extras" :class="{compact:!moreTools}" v-if="!mine&&!favorites">
      <Todo v-if="user" @chat="messages" @order="locateOrder"/>
      <details v-if="announcements.length||activity" class="announcements">
        <summary>公告与活动 · {{announcements.length+Number(!!activity)}}</summary>
        <div v-if="activity" class="announcement"><b>活动</b> {{activity}}</div>
        <div class="announcement" v-for="a in announcements" :key="a.id"><b>公告</b> {{a.body}}</div>
      </details>
      <Guide/>
    </div>
    <details v-if="moreTools&&user&&!mine&&!favorites" class="xy-callout">
      <summary>已隐藏商品 · {{hidden.length}}　屏蔽与拉黑 · {{contacts.length}}</summary>
      <div class="xy-line" v-for="c in contacts" :key="c.peer.id">
        <b>{{c.peer.displayName}}</b>
        <button v-if="c.hidden" :disabled="contactBusy" @click="setContact(c.peer.id,'hidden',false)">恢复卖家</button>
        <button v-if="c.blocked" :disabled="contactBusy" @click="setContact(c.peer.id,'blocked',false)">解除拉黑</button>
      </div>
      <p v-if="!hidden.length">长按商品或点卡片上的「···」可隐藏商品。</p>
      <div v-for="r in hidden" :key="r.id" class="xy-line">{{r.title}} <button :disabled="savingHidden" @click="hideItem(r.id,false)">恢复显示</button></div>
      <p role="alert" v-if="toolsError">{{toolsError}}</p>
    </details>
    <div v-if="user&&(mine||favorites)" class="personal-tools" :class="{seller:mine}" role="group" :aria-label="mine?'发布管理':'收藏工具'">
      <SellerTools v-if="mine" @changed="load();discover()"/>
      <button @click="pocket?.open(mine?'time':'wish')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="mine" d="M7 3v4m10-4v4M3 10h18M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm3 10 2 2 5-4"/><path v-else d="M12 21 4 13C-3 6 6 0 12 7 18 0 27 6 20 13Z"/></svg>
        {{mine?'设置可约时段':'心愿清单'}}
      </button>
      <button @click="pocket?.open('cart')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4h3l3 12h11l3-9H6M10 20a1 1 0 1 0-2 0 1 1 0 0 0 2 0m10 0a1 1 0 1 0-2 0 1 1 0 0 0 2 0"/></svg>
        购物车<span v-if="pocket?.ids.length" class="cart-count">{{pocket.ids.length}}</span>
      </button>
    </div>
    <div v-if="visual" class="xy-callout">按封面颜色和轮廓找相似 · 图片仅用于本次检索 <button @click="load()">退出识图</button></div>
    <div v-if="!loading&&results.corrected" class="xy-callout">已为你搜索「{{results.corrected}}」 <button @click="load(1,false,'exact')">仍搜「{{search}}」</button></div>
    <p class="study-note" v-if="activeTopic">{{activeTopic.body}}</p>
    <CampusMap :shared-position="here" :uid="user?.id" v-if="showMap&&!mine&&!favorites" browsing v-slot="{neighbors}" @position="setHere" :campus="user?.campus" :selected="filters.place" @choose="choosePlace">
      <div class="pin-goods" :key="filters.place" :aria-busy="loading" aria-label="选点商品">
        <span v-if="loading" role="status">正在查看该地点…</span>
        <span v-else-if="error">{{error}}</span>
        <template v-else>
          <button v-for="item in results.items.filter(i=>i.location.startsWith(filters.place))" :key="item.id" @click="view(item.id)"><ItemArt :item="item"/><span>{{item.title}}<b>{{amount(item)}}</b></span></button>
          <span v-if="!results.items.length">该地点暂无符合筛选条件的商品</span>
          <NearbyListings v-if="results.total<4&&!feedPending&&!visual" :neighbors="neighbors" :query="loadedQuery" :exclude="results.items.map(i=>i.id)" @view="view"/>
        </template>
      </div>
    </CampusMap>
    <div v-if="mine" class="state-switch slide-options" role="group" aria-label="按发布状态筛选" v-capsule="saleState">
      <button v-for="(name,key) in stateLabels" :key="key" :aria-pressed="saleState===key" :aria-label="name" @click="saleState=key;load()">
        {{name}}<RollingText :text="loadedFeed==='mine'&&!error?String(stateCounts[key]??0):'—'"/>
      </button>
    </div>
    <div v-if="favorites&&names.length" v-capsule="filters.folder" class="qdu-quick slide-options">
      <button :aria-pressed="!filters.folder" @click="filters.folder='';load()">全部收藏</button>
      <button v-for="name in names" :key="name" :aria-pressed="filters.folder===name" @click="filters.folder=name;load()">{{name}}</button>
    </div>
    <div v-if="section==='GRAD'" class="xy-callout"><b>毕业季 · 搬宿舍专区</b>　按清单拆卖，也可同店一起预约。 <button @click="create()">发布搬宿舍清单</button></div>
    <div class="feed-tabs">
      <div class="sort-group" v-capsule="section==='FOUND'?String(secondary):sort" role="group" aria-label="浏览顺序">
        <template v-if="section==='FOUND'">
          <button :aria-pressed="!secondary" @click="secondary=false;load()">捡到物品</button>
          <button :aria-pressed="secondary" @click="secondary=true;load()">寻物启事</button>
        </template>
        <template v-else-if="!['history','suggest'].includes(section)">
          <button v-for="(label,key) in (favorites?{new:'最新发布',drops:'降价优先',hot:'人气榜'}:{new:'最新发布',picks:'精选好物',hot:'人气榜'})" :key="key" :aria-pressed="sort===key||(key==='new'&&sort==='local')" @click="explicitSort=true;sort=key;load()">{{label}}</button>
        </template>
        <b v-else>{{sections[section]}}</b>
      </div>
      <span class="result-line" :aria-busy="loading" role="status" :title="loading?'加载中':'共 '+results.total+' 件商品'">{{loading||error?'—':results.total}} 件</span>
      <button class="toggle-filters" aria-label="筛选" :aria-description="badges.length?'已选 '+badges.length+' 项':undefined" :aria-expanded="expanded" @click="expanded=!expanded">筛选<span v-if="badges.length" class="filter-number" aria-hidden="true"><RollingText :text="String(badges.length)"/></span><svg v-else class="disclosure" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></button>
      <button class="card-mode" type="button" :aria-label="cardMode==='compact'?'舒适卡片':'紧凑卡片'" :aria-pressed="cardMode==='compact'" @click="cardMode=cardMode==='compact'?'comfortable':'compact'"><svg class="density-icon" aria-hidden="true" viewBox="0 0 24 24"><path :d="cardMode==='compact'?'M3 4h18v6H3zM3 14h18v6H3z':'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z'"/></svg><span>{{cardMode==='compact'?'舒适卡片':'紧凑卡片'}}</span></button>
    </div>
    <form v-if="expanded" class="filter-panel listing-form" @submit.prevent="applyFilters">
      <label>学校<input v-model="filters.school" placeholder="已认证的学校" maxlength="100"></label>
      <label>校区<input list="qdu-campuses" v-model="filters.campus" maxlength="80"></label>
      <label for="price-min">最低价<input id="price-min" aria-label="最低价" v-model.trim="filters.min" inputmode="decimal" v-bind="prices.field('min')">
        <small class="field-error" :id="prices.id('min')" role="alert">{{prices.messages.min}}</small>
      </label>
      <label for="price-max">最高价<input id="price-max" aria-label="最高价" v-model.trim="filters.max" inputmode="decimal" v-bind="prices.field('max')">
        <small class="field-error" :id="prices.id('max')" role="alert">{{prices.messages.max}}</small>
      </label>
      <label>成色<select v-model="filters.condition"><option value="">全部成色</option><option v-for="(label,key) in conditions" :key="key" :value="key">{{label}}</option></select></label>
      <template v-if="category==='TEXTBOOK'">
        <label>学期<select v-model="filters.semester"><option value="">不限</option><option>春季</option><option>秋季</option></select></label>
        <label>专业<input v-model="filters.major"></label>
        <label>年级<input v-model="filters.grade"></label>
        <label>课程<input v-model="filters.course"></label>
      </template>
      <button v-if="user&&!mine" type="button" v-fit-label="following" :aria-pressed="following" @click="following=!following;load()">{{following?'✓ ':''}}仅看关注</button>
      <FilterPreview :query="query" :path="mine?'/mine':favorites?'/favorites':''" :label="filterLabel" :logged-in="!!user" @login="emit('account',false)"/>
      <div class="filter-actions">
        <button type="button" @click="saleState='';filters=defaults();following=false;load()">重置</button>
        <button class="publish">应用筛选</button>
      </div>
      <div class="presets" v-if="!mine&&!favorites">
        <div class="xy-line"><input v-model="presetName" maxlength="18" placeholder="筛选组合名称" aria-label="筛选组合名称"><button type="button" @click="storePreset()">保存组合</button></div>
        <small role="status">{{presetMessage}}</small>
        <div class="xy-line"><span v-for="p in presets" :key="p.name"><button type="button" @click="applyPreset(p)">{{p.name}}</button><button class="danger" type="button" :aria-label="'删除组合 '+p.name" @click="storePreset(p.name)">×</button></span></div>
      </div>
    </form>
    <div class="filters" :class="{compact:!expanded&&!mine&&!favorites&&!section}">
      <div v-if="section!=='books'" v-capsule="category" class="chips" aria-label="商品分类">
        <button v-for="(name,key) in { '': '全部', ...categories }" :key="key" :aria-pressed="category === key" @click="category = key; filters.major=filters.grade=filters.course=filters.semester='';load()"><CategoryIcon v-if="key" :k="key"/>{{ name }}</button>
      </div>
      <button v-if="section==='history'&&results.total" class="clean danger" :aria-busy="historyBusy" :disabled="historyBusy" @click="clearHistory">{{clearing?'确认清空记录':'清空记录'}}</button>
      <small v-else-if="section==='suggest'">根据浏览、收藏和交易意向推荐</small>
      <select v-else-if="section!=='history'" aria-label="排序方式" v-model="sort" @change="explicitSort=true;load()">
        <option v-if="favorites" value="drops">降价优先</option>
        <option value="local" v-if="user&&!mine">同校优先</option>
        <option value="study" v-if="user&&section==='books'">教材匹配</option>
        <option value="new">按时间排序</option><option value="hot">人气排序</option><option value="picks">精选优先</option><option value="low">价格从低到高</option><option value="high">价格从高到低</option>
      </select>
    </div>
    <p v-if="sort==='study'" class="study-note">{{user?.semester||user?.studyCourse||user?.studyMajor||user?.studyGrade?'优先匹配 '+[user?.studyCourse,user?.studyMajor,user?.studyGrade,user?.semester].filter(Boolean).join(' · '):'在个人中心填课程、专业或年级，可优先显示匹配教材。'}}</p>
    <TransitionGroup tag="div" class="filter-tags" name="tag" @before-leave="freezeTag" aria-label="当前筛选条件">
      <button v-for="tag in badges" :key="tag.key" type="button" @click="tag.clear">{{tag.label}} ×</button>
      <button v-if="badges.length" key="reset" class="clear-all" type="button" @click="clearSearchFilters">清除全部</button>
    </TransitionGroup>
    <div v-if="loading&&(!results.total||loadedFeed!==feedKey)" class="products listing-grid skeleton" role="status" aria-label="正在加载商品">
      <div class="product-wrap" v-for="n in 12" :key="n" aria-hidden="true">
        <div class="product ghost"><span class="cover"></span><div class="info">
          <strong></strong><div class="cost"><b class="price">¥ 00</b></div>
          <div class="annotations"></div><div class="metrics mini"></div>
          <div class="place-block"></div><div class="seller-row"></div>
        </div></div>
      </div>
    </div>
    <div v-else-if="error" class="empty" role="alert"><Mascot mode="confused"/>{{ error }}<button @click="load(results.page)">重试</button></div>
    <div v-else-if="!results.total" class="empty">
      <Mascot :mode="favorites&&!hasFilters?'hug':'search'"/>
      <strong>{{emptyMessage}}</strong>
      <small v-if="hasFilters">清除部分条件，继续看看校园好物。</small>
      <div class="empty-actions">
        <button v-if="hasFilters" @click="clearSearchFilters">清除搜索与筛选</button>
        <button v-if="search.trim()" @click="editSearch">修改关键词</button>
        <button v-if="search.trim()&&!mine&&!favorites" class="publish" @click="startWanted">发布求购</button>
        <button v-if="!hasFilters&&(favorites||section==='history')" @click="browse()">去逛集市</button>
        <button v-if="!hasFilters&&!favorites&&section!=='history'" @click="create()">发布闲置</button>
      </div>
      <div class="related-empty" v-if="!loading&&results.related?.length">
        <strong>看看相关在售商品</strong>
        <button v-for="row in results.related" :key="row.id" @click="view(row.id)"><span>{{row.title}}</span><b>{{amount(row)}}</b></button>
      </div>
    </div>
    <TransitionGroup tag="section" name="grid" v-else class="products listing-grid" :aria-busy="loading" aria-label="商品列表">
      <div class="product-wrap" v-for="item in results.items" :key="item.id">
      <button class="product" @pointerenter="hoverPhoto($event,item)" @pointerleave="leavePhoto" @pointerdown="pressCard($event,item)" @pointermove="moveCard" @pointerup="releaseCard" @pointercancel="releaseCard" @click.capture="guardSwipe" :data-listing="item.id" v-hold="(target:Element)=>preview(item,!!target.closest('.info>strong'))" @click="expand(item.id,$event)">
        <span class="cover" :class="{'gallery-cover':(item.imageCount??0)>1}"><ItemArt :item="item" skeleton/><img v-if="previewPhoto?.id===item.id" :key="previewPhoto.url" class="second-shot" :class="{'hover-preview':!previewPhoto.touch}" :src="previewPhoto.url" alt=""><span v-if="item.viewed||seen.has(item.id)" class="viewed">已浏览</span>
          <span class="picture-count" v-if="(item.imageCount??0)>1">{{previewPhoto?.id===item.id?(previewPhoto.index+1)+'/'+item.imageCount:item.imageCount+' 张'}}</span>
        </span>
        <span v-if="item.status!=='AVAILABLE'" class="state-flag" :class="{stamp:item.status==='SOLD'}">{{statuses[item.status]}}</span>
        <span v-else class="tag" :class="{folded:!mine&&item.zone==='SALE'}">{{item.featured?'★ 精选 · ':''}}{{ mine ? statuses[item.status] : item.zone==='SALE'?conditions[item.condition]:zones[item.zone] }}</span>
        <div class="info">
          <strong :title="item.title">{{ item.title }}</strong>
          <div class="cost" :class="{discount:discounted(item)}"><b class="price"><ListingAmount :item="item"/></b>
            <del v-if="discounted(item)" aria-label="原价">¥{{item.previousPrice}}</del>
            <small v-else-if="item.zone!=='SALE'||mine">{{conditions[item.condition]}}</small>
          </div>
          <div class="annotations">
            <small v-if="favorites&&folders[item.id]" class="folder-tag">{{folders[item.id]}}</small>
            <small v-if="favorites&&targets[item.id]" class="why">{{Number(item.price)<=Number(targets[item.id])?'已到价':'期望价'}} ¥{{targets[item.id]}}</small>
            <small v-if="item.reason" class="why">{{item.reason}}</small>
            <small v-if="mine&&item.staleNoticeAt&&item.status==='AVAILABLE'">待确认在售</small>
            <div class="flags">
              <span v-for="badge in cardBadges(item)" :key="badge.className" :class="badge.className">{{badge.label}}</span>
            </div>
            <small v-if="difference(item)" class="change-price">{{difference(item)}}</small>
          </div>
          <HeatStats :item="item" compact/>
          <div class="place-block">
            <div class="meta">
              <svg viewBox="0 0 24 24"><path d="M12 22S4 14 4 9a8 8 0 1 1 16 0q0 5-8 13Z"/><circle cx="12" cy="9" r="2.5"/></svg>
              <span class="card-place" :title="item.location"><span v-for="(part,n) in cardLocation(item)" :key="n">{{part}}</span></span>
            </div>
            <small class="xy-distance" v-if="item.packId||item.semester||away(item.location)">
              <span v-if="item.packId">搬宿舍 · 可单买</span><span v-if="item.semester">{{item.semester}}</span><span v-if="away(item.location)">{{away(item.location)}}</span>
            </small>
          </div>
          <div class="seller-row"><img v-if="item.seller.avatar" :src="item.seller.avatar" alt="" loading="lazy"><b v-else :style="avatarTone(item.seller.displayName)">{{Array.from(item.seller.displayName)[0]}}</b>
            <span>{{item.seller.displayName}}</span><time :datetime="item.createdAt">{{published(item.createdAt)}}</time>
          </div>
        </div>
      </button>
      <button class="peek" :class="{chosen:included(item.id)}" :aria-label="'快速预览 '+item.title" @click="preview(item)">{{included(item.id)?'✓':'···'}}</button>
      <button v-if="item.seller.id !== user?.id" class="heart" :class="{saved:item.favorite,burst:burst===item.id}" :aria-label="item.favorite ? '取消收藏' : '收藏商品'" :aria-pressed="item.favorite" :aria-busy="favoriteId===item.id&&!selected" :disabled="favoriteBusy" @click="favoriteTap(item,$event)">
        <svg viewBox="0 0 24 24"><path d="M12 21C4 15 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-2 7-10 13Z"/></svg>
      </button>
      </div>
    </TransitionGroup>
    <button v-if="compared.length" class="compare-btn publish" @click="openComparison">对比 {{compared.length}} / 4</button>
    <dialog v-sheet class="xy-popup quick-peek" ref="previewDialog" aria-label="快速预览">
      <template v-if="previewItem">
        <div class="xy-line"><b>快速预览</b><button class="peek-close" @click="previewDialog?.close()">关闭</button></div>
        <h3 v-if="titleHeld" class="full-title">{{previewItem.title}}</h3>
        <ItemArt :item="previewItem" retryable/>
        <h3 v-if="!titleHeld" class="full-title">{{previewItem.title}}</h3>
        <b class="price"><ListingAmount :item="previewItem"/></b> · {{conditions[previewItem.condition]}}
        <form v-if="favorites" class="quick-folder" @submit.prevent="assignFolder(previewItem.id,quickFolder)">
          <input v-model.trim="quickFolder" list="saved-folders" aria-label="快速分组" maxlength="24" placeholder="选择或新建分组" :disabled="assigningFolder">
          <datalist id="saved-folders"><option v-for="name in names" :key="name">{{name}}</option></datalist>
          <button class="publish" :disabled="assigningFolder">保存分组</button>
          <small v-if="folderStatus" role="alert">{{folderStatus}}</small>
        </form>
        <p>{{previewItem.location}} {{away(previewItem.location)}}</p>
        <p>{{previewItem.description.slice(0,160)}}{{previewItem.description.length>160?'…':''}}</p>
        <div class="xy-line">
          <button class="publish" @click="previewDetails(previewItem.id)">查看详情</button>
          <button data-reason="最多对比 4 件，请先移出一件" :disabled="!included(previewItem.id)&&compared.length>=4" @click="compare(previewItem)">{{included(previewItem.id)?'移出对比':compared.length>=4?'已选满 4 件':'加入对比'}}</button>
          <button v-if="user&&section==='history'" class="danger" :disabled="historyBusy" :aria-busy="historyBusy" @click="removeVisit(previewItem.id)">移除浏览记录</button>
          <button v-if="user&&user.id!==previewItem.seller.id&&!favorites&&section!=='history'" :disabled="savingHidden" @click="hideItem(previewItem.id,true)">不感兴趣</button>
        </div>
        <p v-if="toolsError" role="alert">{{toolsError}}</p>
      </template>
    </dialog>
    <dialog v-sheet class="xy-popup compare-sheet" ref="compareDialog" aria-label="商品对比">
      <div class="xy-line"><h3>商品对比</h3><button class="peek-close" @click="compareDialog?.close()">继续挑选</button></div>
      <small>{{compared.length<2?'再选一件，最多可比较 4 件。':'以下为加入时的信息，成交前请核对详情。'}} {{here?'':'在青大地图标记当前位置后可比较距离。'}}</small>
      <div class="comparison">
        <div v-for="i in compared" :key="i.id">
          <ItemArt :item="i"/>
          <button @click="compareDialog?.close();view(i.id)">{{i.title}}</button>
          <b class="price"><ListingAmount :item="i"/></b>
          <span>{{conditions[i.condition]}}</span>
          <span>{{i.location}}</span>
          <small>{{away(i.location)||'距离未知'}}</small>
          <button @click="compare(i)">移出对比</button>
        </div>
      </div>
    </dialog>
    <div v-if="results.page*results.pageSize<results.total&&!error&&!loading" class="pages">
      <button ref="more" :disabled="appending" :aria-busy="appending" @click="next">加载更多</button>
    </div>
    </template>
    <dialog ref="zoom" class="zoom" @beforetoggle="closePhoto" @close="resetZoom()" @keydown.left.prevent="stepPhoto(-1)" @keydown.right.prevent="stepPhoto(1)">
      <button class="close" aria-label="关闭大图" @click="zoom?.close()">×</button>
      <div class="zoom-area gesture" @touchstart.passive="touchPhoto" @touchmove.prevent="movePhoto" @touchend="endPhoto" @touchcancel="movingPhoto=zoomed=false" :class="{moving:movingPhoto}">
        <img v-if="!zoomImageFailed" :style="{transform:'translate('+panX+'px,'+panY+'px) scale('+scale+')'}" @click="tapPhoto" @error="zoomImageFailed=true" :src="previewPic||undefined" decoding="async" alt="商品大图">
        <ItemArt v-else-if="selected" :item="{...selected,image:previewPic}" retryable/>
      </div>
      <div class="pair zoom-tools">
        <button v-if="results.items.some(i=>i.id===selected?.id)" @click="stroll?.open(selected?.id)">连续看商品</button>
        <button v-if="photos.length>1" @click="stepPhoto(-1)">上一张</button>
        <button @click="zoomed=!zoomed">{{zoomed?'还原':'放大'}}<span v-if="photos.length>1"> · {{photos.indexOf(previewPic)+1}}/{{photos.length}}</span></button>
        <button v-if="photos.length>1" @click="stepPhoto(1)">下一张</button>
      </div>
    </dialog>
    <dialog v-sheet ref="dialog" :class="{immersive:panel==='preview',tight}" @scroll="tight=($event.target as HTMLElement).scrollTop>86" :style="previewHeight&&panel==='loading'&&!problem?{minHeight:'min('+previewHeight+'px, 85dvh)'}:undefined" @beforetoggle="collapsing" @close="closeDetails" @cancel="cancelDetail" @touchstart.passive="edgeStart" @touchmove="edgeMove" @touchend.passive="edgeEnd" @touchcancel="edgeReset" aria-label="商品信息">
      <button v-if="['person','book'].includes(panel)||trail.length&&(panel==='preview'||panel==='loading')" class="detail-back" type="button" :disabled="saving" @click="detailBack">‹ 返回商品</button>
      <button class="close" :disabled="saving" aria-label="关闭" @click="dialog?.close()">×</button>
      <Transition :css="false" @leave="retreat">
      <Person v-if="panel==='person'&&selected" :id="selected.seller.id" @item="related"/>
      <ListingForm :initial-title="publishZone==='WANTED'?wantedTitle:''" :campus="user?.campus" v-else-if="panel === 'edit'" :uid="user!.id" :zone="publishZone??newZone" :draft-id="draftKey" :item="selected" :saving="saving" @save="save"/>
      <form v-else-if="panel === 'book' && selected" class="listing-form booking" novalidate @submit.prevent="reserve">
        <h2>预约交易</h2>
        <h3>{{ selected.title }} · {{selected.zone==='RENT'?'日租金':'约定价'}} ¥{{ selected.agreedPrice??selected.price }}</h3>
        <p class="booking-context">与 <strong>{{ selected.seller.displayName }}</strong> 在「<strong>{{ selected.location }}</strong>」见面</p>
        <p v-if="['SALE','GRAD','GIFT'].includes(selected.zone)" class="booking-context booking-note">同校区可选校园配送。卖家接受后，到「我的交易」申请，见面时间即取件时间。</p>
        <details v-if="extras.length" class="xy-entry" :open="!!selected.packId">
          <summary>同店一起约 · 另有 {{extras.length}} 件可选</summary>
          <label v-for="r in extras" :key="r.id" class="join-line">
            <input type="checkbox" v-model="chosen" :value="r.id" :disabled="chosen.length>=11&&!chosen.includes(r.id)">
            {{r.sibling?'同套 · ':''}}{{r.title}} ¥{{r.price}} · {{r.location}}
          </label>
        </details>
        <small v-if="togetherError">{{togetherError}}</small>
        <p v-if="combined.length" class="xy-callout">共 {{combined.length+1}} 件，合计 ¥{{sum}}。请与卖家确认统一交接点，逐件验货。合并预约不参与候补。</p>
        <TimeChoice v-model="scheduled" :slots="selected.tradeSlots" :input-attrs="booking.field('time')"/>
        <small class="field-error" :id="booking.id('time')" role="alert">{{booking.messages.time}}</small>
        <Schedule :time="scheduled" :locations="[selected.location,...combined.map(i=>i.location)]"/>
        <template v-if="selected.zone==='RENT'"><label>预计归还时间<input type="datetime-local" v-model="returnAt" v-bind="booking.field('returnAt')" required></label>
          <small class="field-error" :id="booking.id('returnAt')" role="alert">{{booking.messages.returnAt}}</small>
          <Schedule :time="returnAt" :locations="[selected.location]"/><p>{{rentTotal}}</p></template>
        <template v-if="['SWAP','RENT'].includes(selected.zone)"><label>{{selected.zone==='RENT'?'归还地点和验收约定':'用来交换的物品'}}<input required v-model="terms" v-bind="booking.field('terms')" maxlength="500"></label>
          <small class="field-error" :id="booking.id('terms')" role="alert">{{booking.messages.terms}}</small>
        </template>
        <label>给卖家留言（选填）<textarea rows="3" v-model="message" maxlength="500" placeholder="可以补充碰面地点或其他细节"></textarea></label>
        <label v-if="!combined.length" class="join-line"><input type="checkbox" v-model="waitlist">若已有买家，保留候补至见面时间</label>
        <div class="booking-footer">
          <small>{{scheduled?new Date(scheduled).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'请选择时间'}} · {{selected.location}}</small>
          <button class="primary" :disabled="saving" :aria-busy="saving"><span class="submit-text">提交预约</span></button>
        </div>
      </form>
      <div v-else-if="selected && panel === 'offline'" class="confirm">
        <h2>确认下架？</h2>
        <p>下架后，「{{ selected.title }}」将从集市移除，你仍可在「我的发布」中查看记录。</p>
        <div class="pair">
          <button :disabled="saving" @click="panel = 'preview'; problem = ''">取消</button>
          <button class="danger" :disabled="saving" :aria-busy="saving" @click="save()"><span class="submit-text">确认下架</span></button>
        </div>
      </div>
      <div v-else-if="selected" :key="selected.id" class="detail">
        <button class="look-across" v-if="results.items.length>1&&results.items.some(i=>i.id===selected?.id)" @click="stroll?.open(selected.id)">连续看商品 ↔</button>
        <template v-if="selected.image">
          <button v-if="!detailImageFailed" class="enlarge" title="点击放大，左右滑动切换照片" @pointerdown="pressDetail" @pointermove="moveCard" @pointerup="releaseCard" @pointercancel="releaseCard" @click.capture="guardSwipe" @click="showPhoto()"><img class="art real" decoding="async" fetchpriority="high" :src="previewPic" @load="tintDetail" @error="detailImageFailed=true" alt="放大商品照片"><span v-if="photos.length>1" class="photo-index">{{photos.indexOf(previewPic)+1}} / {{photos.length}}</span>
            <span v-if="photos.length>1" class="photo-pages" aria-hidden="true"><i v-for="(_,n) in photos" :key="n" :class="{current:n===photos.indexOf(previewPic)}"/></span></button>
          <ItemArt v-else :item="{...selected,image:previewPic}" retryable/>
          <small class="photo-hint">{{photos.length>1?'左右滑动切换，点击图片放大':'点击图片查看大图'}}</small>
          <div class="thumbs" v-if="selected.gallery.length">
            <button v-for="(pic,i) in [selected.image,...selected.gallery]" :key="i" :aria-pressed="previewPic===pic" @click="previewPic=pic"><img loading="lazy" decoding="async" :src="pic?.startsWith('/api/media/')?pic+'?size=small':pic" :alt="'商品照片 '+(i+1)"></button>
          </div>
        </template>
        <ItemArt v-else :item="selected"/>
        <h2 class="detail-title" :title="selected.title">{{ selected.title }}</h2>
        <div class="detail-price" :class="{discount:discounted(selected)}"><b class="price"><ListingAmount :item="selected"/></b><del v-if="discounted(selected)">原价 ¥{{selected.previousPrice}}</del><strong v-if="selected.agreedPrice">约定价 ¥{{selected.agreedPrice}}</strong><span class="state-flag" role="status" :class="{stamp:selected.status==='SOLD'}">{{selected.zone==='WANTED'&&selected.status==='AVAILABLE'?'求购中':statuses[selected.status]}}</span></div>
        <div class="detail-summary" aria-label="商品关键信息">
          <span><b>{{conditions[selected.condition]}}</b><small>成色</small></span>
          <span><b>{{selected.location}}</b><small>交易地点{{away(selected.location)?' · '+away(selected.location):''}}</small></span>
          <span v-if="selected.rating"><b>★ {{selected.rating.toFixed(1)}}</b><small>{{selected.reviewCount||0}} 条评价</small></span>
        </div>
        <div v-if="pointOf(selected.location)?.position" class="xy-line walking">
          <button v-if="!here" :disabled="locating" @click="locateDetail">{{locating?'定位中…':'用当前位置估算步行时间'}}</button>
          <template v-else><small>按直线距离估算，实际用时受校门和道路影响。</small><button @click="setHere()">清除当前位置</button></template>
          <small role="status" v-if="locationNote">{{locationNote}}</small>
        </div>
        <p v-if="stale(selected)" class="risk">卖家已超过 23 天未确认在售，商品可能已售出。预约前请先私聊确认。</p>
        <HeatStats :item="selected"/>
        <section class="seller-panel" aria-label="卖家信息">
          <button class="seller-row vendor" @click="panel='person'">
            <img v-if="selected.seller.avatar" :src="selected.seller.avatar" alt=""><b v-else :style="avatarTone(selected.seller.displayName)">{{Array.from(selected.seller.displayName)[0]}}</b>
            <span><strong>{{selected.seller.displayName}}</strong><small>{{selected.seller.campus}}</small></span><time>查看主页 ›</time>
          </button>
          <SellerTrust :id="selected.seller.id"/>
          <div class="detail-extras">
            <Poster :item="selected" @shared="syncStats(selected!.id,$event)" :key="selected.id"/>
            <button v-if="selected.seller.id!==user?.id" :disabled="followingSeller" :aria-busy="followingSeller" v-fit-label="!!selected.following" :aria-pressed="!!selected.following" @click="follow">
              <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path class="follow-glyph" :d="selected.following?'M4 12L9 17M9 17L20 6':'M5 12L19 12M12 5L12 19'"/></svg>{{selected.following?'取消关注':'关注卖家'}}
            </button>
          </div>
          <div class="seller-safety" v-if="user&&selected.seller.id!==user.id">
            <ReportButton :listing-id="selected.id" :name="selected.title" @expired="emit('account',true)">举报商品</ReportButton>
            <ReportButton :target-user-id="selected.seller.id" :name="selected.seller.displayName" @expired="emit('account',true)">举报卖家</ReportButton>
            <button :disabled="contactBusy" :aria-pressed="!!selected.contact?.hidden" @click="setContact(selected.seller.id,'hidden',!selected.contact?.hidden)">{{selected.contact?.hidden?'恢复卖家':'屏蔽卖家'}}</button>
            <button :disabled="contactBusy" :aria-pressed="!!selected.contact?.blocked" @click="setContact(selected.seller.id,'blocked',!selected.contact?.blocked)">{{selected.contact?.blocked?'解除拉黑':'拉黑卖家'}}</button>
          </div>
        </section>
        <div v-if="pocket&&user&&selected.status==='AVAILABLE'&&selected.seller.id!==user.id&&['SALE','GRAD','GIFT'].includes(selected.zone)" class="xy-line">
          <button :class="{danger:pocket.ids.includes(selected.id)}" @click="pocket.toggle(selected.id)" v-fit-label="pocket.ids.includes(selected.id)" :aria-pressed="pocket.ids.includes(selected.id)">{{pocket.ids.includes(selected.id)?'移出购物车':'＋ 加入购物车'}}</button>
          <button @click="pocket.open('cart')">查看购物车 · {{pocket.ids.length}}</button>
        </div>
        <div class="xy-callout" v-if="user?.id===selected.seller.id&&selected.status==='AVAILABLE'&&['SALE','GRAD'].includes(selected.zone)">
          <p v-if="selected.staleNoticeAt">请于 {{new Date(Date.parse(selected.staleNoticeAt)+604800000).toLocaleDateString()}} 前确认，逾期自动下架。</p>
          <small v-else>最近确认 {{new Date(selected.confirmedAt||selected.createdAt).toLocaleDateString()}} · 23 天未更新将提醒</small>
          <button :disabled="confirmingSale" :aria-busy="confirmingSale" @click="confirmSale(selected)">确认仍在出售</button>
        </div>
        <p v-for="risk in selected.risk" :key="risk" class="risk">{{risk}}</p>
        <p class="change-price" v-if="difference(selected)">{{difference(selected)}}</p>
        <PriceChart v-if="selected.prices?.length&&Number(selected.price)" :prices="selected.prices" :target="selected.targetPrice"/>
        <p v-if="selected.purpose">{{selected.purpose}}</p>
        <TargetPrice v-if="selected.favorite&&selected.status==='AVAILABLE'&&['SALE','GRAD','RENT'].includes(selected.zone)" :key="selected.id" :id="selected.id" :price="selected.price" :rent="selected.zone==='RENT'" :target="selected.targetPrice" @saved="setTarget(selected,$event)"/>
        <form v-if="selected.favorite" class="folder-form listing-form" @submit.prevent="assignFolder(selected.id,draftFolder)">
          <label>收藏分组<input v-model.trim="draftFolder" :disabled="assigningFolder" maxlength="24" list="folder-list" placeholder="选择或新建，留空取消分组"></label>
          <datalist id="folder-list"><option v-for="name in names" :key="name">{{name}}</option></datalist>
          <button class="publish" :class="{confirmed:checked}" :disabled="assigningFolder" :aria-busy="assigningFolder"><span class="submit-text">保存分组</span></button>
          <small role="status" v-if="folderStatus">{{folderStatus}}</small>
        </form>
        <div class="flags">
          <span v-if="selected.deal" class="deal-tag">{{selected.deal}}</span>
          <span class="drop-tag" v-if="!difference(selected)&&selected.previousPrice&&discounted(selected)">降 ¥{{+(+selected.previousPrice- +selected.price).toFixed(2)}}</span>
          <span v-if="selected.expiresAt">求购截止 {{new Date(selected.expiresAt).toLocaleString('zh-CN')}}</span>
        </div>
        <p v-if="selected.isbn||selected.publisher">{{selected.publisher}} {{selected.isbn?'ISBN '+selected.isbn:''}}</p>
        <p class="description">{{ selected.description }}</p>
        <dl class="detail-facts">
          <div><dt>分类与成色</dt><dd>{{ categories[selected.category] }} · {{ conditions[selected.condition] }}</dd></div>
          <div v-if="selected.category==='TEXTBOOK'&&(selected.major||selected.course||selected.grade||selected.semester)"><dt>教材信息</dt><dd>{{[selected.major,selected.grade,selected.course,selected.semester].filter(Boolean).join(' · ')}}</dd></div>
          <div v-if="selected.exchange"><dt>想换</dt><dd>{{selected.exchange}}</dd></div>
          <div v-if="selected.bundle"><dt>打包清单</dt><dd>{{selected.bundle}}</dd></div>
          <div><dt>交易地点</dt><dd>{{ selected.location }} {{away(selected.location)}}</dd></div>
          <div v-if="selected.packId"><dt>毕业季</dt><dd>支持单买，在预约页可以勾选同套其他商品</dd></div>
          <div v-if="selected.zone==='GRAD'&&selected.bundle"><dt>交易方式</dt><dd>按总价整包交接</dd></div>
          <div v-if="selected.rating"><dt>用户评分</dt><dd>★ {{ selected.rating.toFixed(1) }} · {{ selected.reviewCount }} 条评价</dd></div>
          <div><dt>发布时间</dt><dd>{{ new Date(selected.createdAt).toLocaleDateString('zh-CN') }}</dd></div>
        </dl>
        <CampusMap :shared-position="here" :uid="user?.id" @position="setHere" v-if="selected.location.includes('校区 · ')" :selected="selected.location" @choose="dialog?.close();browse();showMap=true;choosePlace($event)"/>
        <div v-if="user&&selected.seller.id!==user.id" class="xy-line"><button v-fit-label="!!selected.watching" :aria-pressed="!!selected.watching" :disabled="saving" :aria-busy="saving" @click="subscribe(selected.id,!selected.watching)">{{selected.watching?'已订阅 · 取消上架提醒':'重新上架时提醒我'}}</button></div>
        <Similar v-if="selected.seller.id!==user?.id" :id="selected.id" :exclude="trail" @open="related"/>
        <div class="pair sticky-actions" v-if="selected.seller.id !== user?.id">
          <small v-if="!['WANTED','FOUND','LOST'].includes(selected.zone)" class="meet-hint" :title="selected.location">{{nextTime}} · {{selected.location}}</small>
          <button :class="{burst:burst===selected.id}" :disabled="favoriteBusy" :aria-busy="favoriteId===selected.id" :aria-pressed="selected.favorite" @click="favoriteTap(selected,$event)">
            <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C4 15 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-2 7-10 13Z"/></svg>{{ selected.favorite ? '取消收藏' : '收藏商品' }}
          </button>
          <button class="talk" :data-reason="selected.contact?.blocked?'请先解除拉黑，再发起私聊':undefined" :disabled="saving||selected.contact?.blocked" :aria-busy="openingChat" @click="chat">
            <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 18l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3ZM8 9h8m-8 4h5"/></svg>{{selected.zone==='WANTED'?'我有此物':'私聊'}}
          </button>
          <button v-if="!['WANTED','FOUND','LOST'].includes(selected.zone)" class="publish" :data-reason="selected.status!=='AVAILABLE'?'商品当前不可预约':'请先解除拉黑，再预约交易'" :disabled="selected.status!=='AVAILABLE'||selected.contact?.blocked" @click="book">
            <svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4"/></svg>{{selected.status==='AVAILABLE'?'预约交易':statuses[selected.status]}}
          </button>
        </div>
        <div class="pair" v-if="selected.seller.id===user?.id&&selected.status==='OFFLINE'&&!selected.moderated">
          <button :disabled="saving" @click="panel='edit'">修改后上架</button>
          <button class="publish" :disabled="saving" @click="relist" :aria-busy="saving"><span class="submit-text">重新上架</span></button>
        </div>
        <div class="pair" v-if="selected.seller.id === user?.id && selected.status === 'AVAILABLE'">
          <button class="danger" @click="panel = 'offline'">下架商品</button>
          <button class="publish" @click="panel = 'edit'">编辑商品</button>
        </div>
      </div>
      <div v-else-if="!problem" class="xy-load" role="status" aria-label="正在加载详情"><i/><i/><i/></div>
      </Transition>
      <button v-if="soldId&&!selected&&user" :disabled="saving" @click="subscribe(soldId,!unavailableWatch)">{{unavailableWatch?'取消上架提醒':'重新上架时提醒我'}}</button>
      <div v-if="undoLabel&&selected&&panel==='preview'" class="undo inline-undo" role="status"><i aria-hidden="true" :key="undoAt" class="undo-time" @vue:mounted="undoDelay($event.el as Element)"/><span aria-hidden="true">✓</span>{{undoLabel}}<button :disabled="favoriteBusy" @click="undo">撤销</button></div>
      <div v-if="problem&&!selected&&retryId&&panel==='loading'" class="empty" role="alert">
        <Mascot mode="confused"/>{{problem}}<button @click="view(retryId)">重试</button>
      </div>
      <p v-else-if="problem" role="alert">{{ problem }}</p>
      <Similar sold v-if="soldId&&!selected" :id="soldId" @open="view"/>
    </dialog>
    <div v-if="undoLabel&&!selected" class="undo floating-undo" role="status"><i aria-hidden="true" :key="undoAt" class="undo-time" @vue:mounted="undoDelay($event.el as Element)"/><span aria-hidden="true">✓</span>{{undoLabel}}<button :disabled="favoriteBusy" @click="undo">撤销</button></div>
  </div>
</template>
