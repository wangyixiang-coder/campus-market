<script setup lang="ts">
import RollingText from './RollingText.vue'
import {vCapsule} from './motion'
import {useConfirmation} from './feedback'
import {ref,watch} from 'vue'
import {useFormErrors} from './formErrors'
import {api,ApiError} from './api'
import PasswordInput from './PasswordInput.vue'
import Feedback from './Feedback.vue'
import Ledger from './Ledger.vue'
import {photo,type User} from './listings'
import Privacy from './Privacy.vue'
import Devices from './Devices.vue'
import Person from './Person.vue'
const showcase=ref<{credit:number;completed:number;level:string;honors:string[]}>()
const activeCount=ref<number>(),saved=ref<number>()
const props=defineProps<{user:User;message:string;busy:boolean}>()
const emit=defineEmits<{go:[section:'mine'|'favorites'|'history'|'trades'|'study'];back:[];dashboard:[tab:'mine'|'admin'];update:[u:User];expired:[];logout:[]}>()
async function verified(){
  try{emit('update',(await api<{user:User}>('auth/me')).user)}
  catch{emit('update',{...props.user,emailVerified:true})}
}
const labels={edit:'编辑资料',verify:'校园认证',password:'修改密码',safety:'账号安全',privacy:'隐私与通知',feedback:'意见反馈'}
const tab=ref<keyof typeof labels>('edit')
const settings=ref<HTMLElement>()
function focusSettings(){
  settings.value?.focus({preventScroll:true})
  settings.value?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
const {displayName,campus,bio,avatar}=props.user
const form=ref({displayName,campus,bio,avatar,semester:props.user.semester||'',studyMajor:props.user.studyMajor??'',studyGrade:props.user.studyGrade??'',studyCourse:props.user.studyCourse??''})
const links={mine:'我的发布',favorites:'我的收藏',history:'浏览足迹',trades:'我的交易',study:'匹配教材'} as const
const school=ref(props.user.school??'青岛大学')
const current=ref(''),password=ref(''),repeat=ref('')
const pending=ref(false),error=ref('')
const {checked,confirmAction}=useConfirmation()
const revision=ref(0)
const errors=useFormErrors()
watch([password,repeat],()=>errors.clear('repeat'))
function clear(){
  checked.value=false
  errors.clear()
  current.value=password.value=repeat.value=error.value=''
}
async function choose(e:Event){
  const input=e.target as HTMLInputElement,file=input.files?.[0]
  if(!file)return
  input.value=''
  pending.value=true
  clear()
  try{form.value.avatar=await photo(file,true)}
  catch(e){error.value=(e as Error).message}
  finally{pending.value=false}
}
async function save(){
  if(pending.value)return
  pending.value=true
  error.value=''
  try{
    if(tab.value==='edit'){
      const {user}=await api<{user:User}>('auth/profile','PATCH',form.value)
      form.value.avatar=user.avatar
      emit('update',user)
      revision.value++
      confirmAction('资料已保存')
    }else if(tab.value==='password'){
      if(!errors.check({repeat:password.value!==repeat.value && '两次输入的新密码不一致'}))return
      await api('auth/password','POST',{current:current.value,password:password.value})
      clear()
      confirmAction('密码已更新，其他设备已退出登录')
    }else{
      await api('community/verify','POST',{school:school.value})
      emit('update',(await api<{user:User}>('auth/me')).user)
      confirmAction('已提交申请')
    }
  }catch(e){
    if(e instanceof ApiError && e.status===401)emit('expired')
    else error.value=(e as Error).message
  }finally{pending.value=false}
}
</script>
<template>
  <div class="market center">
    <header><button class="brand" aria-label="返回集市" @click="emit('back')">← 返回集市</button><button :aria-busy="busy" :disabled="busy||pending" @click="emit('logout')">退出登录</button><slot/></header>
    <section class="shop-head">
      <div class="shop-identity">
        <div><h2>我的校园小店</h2><p>{{user.school || user.campus}} · {{user.displayName}}</p></div>
        <button class="jump-settings" @click="focusSettings">个人设置
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
      </div>
      <div class="trophy" aria-label="我的数字展柜">
        <strong>我的数字展柜 <small v-if="showcase">{{showcase.level}}</small></strong>
        <div v-for="(value,label) in {'在售':activeCount,'已成交':showcase?.completed,'信用分':showcase?.credit,'议价节省':saved===undefined?undefined:'¥'+saved.toFixed(2)}" :key="label">{{label}}<b><RollingText :text="String(value??'—')"/></b>
          <meter v-if="label==='信用分'&&showcase" min="0" max="100" :value="showcase.credit" aria-label="信用分，满分 100"/>
          <small v-else>{{label==='已成交'?'买入和卖出':label==='在售'?'当前可交易':label==='议价节省'?'已完成的买入':''}}</small></div>
        <span v-for="name in showcase?.honors" :key="name">✦ {{name}}</span>
      </div>
      <nav aria-label="小店快捷入口"><button v-for="(name,key) in links" :key="key" @click="emit('go',key)">{{ name }} ↗</button></nav>
    </section>
    <div class="columns">
      <section class="card">
        <Ledger @totals="(n,s)=>{activeCount=n;saved=s}"/>
        <Person :id="user.id" @profile="showcase=$event" compact :key="revision"/>
        <dl><div><dt>登录邮箱</dt><dd>{{user.email}}</dd></div><div><dt>身份</dt><dd>{{user.role==='ADMIN'?'管理员':'学生'}}</dd></div></dl>
        <div class="pair"><button @click="emit('dashboard','mine')">我的举报</button><button class="publish" v-if="user.role==='ADMIN'" @click="emit('dashboard','admin')">管理后台</button></div>
      </section>
      <section class="card">
        <h2 ref="settings" tabindex="-1">个人中心</h2>
        <div class="chips slide-options" v-capsule="tab"><button v-for="(label,key) in labels" :key="key" :disabled="pending" :aria-pressed="tab===key" @click="tab=key;clear()">{{label}}</button></div>
        <Feedback v-if="tab==='feedback'" :me="user.id"/>
        <Privacy v-else-if="tab==='privacy'" @saved="revision++"/>
        <Devices v-else-if="tab==='safety'" :uid="user.id" :admin="user.role==='ADMIN'" :verified="user.emailVerified" :email="user.email" @verified="verified"/>
        <form v-else class="listing-form" @submit.prevent="save">
          <template v-if="tab==='edit'">
            <div class="upload">
              <img v-if="form.avatar" :src="form.avatar" alt="新头像"/>
              <label>更换头像<input type="file" accept="image/jpeg,image/webp,image/png" @change="choose" :disabled="pending"></label>
              <button v-if="form.avatar" type="button" class="danger" @click="form.avatar=null">移除</button>
            </div>
            <label>昵称<input v-model="form.displayName" required maxlength="40"></label>
            <label>校区<input v-model="form.campus" list="qdu-campuses" required maxlength="80"></label>
            <p v-if="user.verification!=='NONE'&&user.campus!==form.campus">修改校区后需重新申请校园认证。</p>
            <label>个人简介<textarea rows="3" v-model="form.bio" maxlength="180" placeholder="告诉同学你常在哪个校区交易"></textarea></label>
            <fieldset><legend>教材偏好</legend>
              <p>仅用于匹配教材，其他同学看不到。可按课程、专业或年级填写。</p>
              <label>学期<select v-model="form.semester"><option value="">不限</option><option>春季</option><option>秋季</option></select></label>
              <label>专业<input v-model="form.studyMajor" maxlength="60"></label>
              <label>年级<input v-model="form.studyGrade" maxlength="40"></label>
              <label>课程<input v-model="form.studyCourse" maxlength="80"></label>
            </fieldset>
          </template>
          <template v-if="tab==='password'">
            <PasswordInput label="当前密码" v-model="current"/>
            <PasswordInput label="新密码" fresh meter v-model="password"/>
            <PasswordInput label="确认新密码" fresh v-model="repeat" :input-attrs="errors.field('repeat')"/>
            <small class="field-error" :id="errors.id('repeat')" role="alert">{{errors.messages.repeat}}</small>
            <p>修改成功后其他设备将退出登录。</p>
          </template>
          <template v-if="tab==='verify'">
            <h3>{{ {NONE:'申请认证',PENDING:'等待核验',VERIFIED:'已通过校园认证',REJECTED:'请重新申请'}[user.verification] }}</h3>
            <p v-if="user.emailVerified&&user.email?.endsWith('@qdu.edu.cn')">青大邮箱已验证。学生身份以校园认证结果为准。</p>
            <p>请向管理员当面出示校园证件并核对登录邮箱和校区。通过后公开显示学校名称，无需上传证件。</p>
            <p v-if="user.checkNote">审核意见 · {{user.checkNote}}</p>
            <label>学校全称<input :disabled="['PENDING','VERIFIED'].includes(user.verification)" required v-model="school" maxlength="100"></label>
          </template>
          <p v-if="error||message" role="alert">{{error||message}}</p>
          <button class="primary" :class="{confirmed:checked}" v-if="tab!=='verify'||!['PENDING','VERIFIED'].includes(user.verification)" :disabled="pending" :aria-busy="pending"><span class="submit-text">{{tab==='verify'?'提交申请':tab==='password'?'更新密码':'保存资料'}}</span></button>
        </form>
      </section>
    </div>
  </div>
</template>
<style scoped>
.shop-head{border-radius:24px;background:linear-gradient(115deg,#ffda32,#fff1a2);padding:24px;margin:20px 0;overflow-wrap:anywhere}
html[data-skin] .shop-head :is(h2,p,button){color:#322506}
.shop-head p{margin-top:8px}
.shop-head nav{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 0}
.shop-head nav button{padding:10px 13px;background:#fff9;border:0;border-radius:12px;font-size:14px}
fieldset{border:1px solid var(--line);border-radius:16px;margin:22px 0 0;min-width:0}
legend{font-weight:700}
@media(max-width:660px){.shop-head{padding:16px}.shop-head nav button{font-size:12px;padding:9px}}
.center{max-width:960px;margin:auto}
.columns{display:grid;grid-template-columns:1fr 1.15fr;gap:20px;align-items:start}
.card{padding:28px}
.chips{margin:20px 0;flex-wrap:wrap}
.chips button{padding:9px 12px}
.listing-form p{line-height:1.7;margin-top:12px}
[role=status]{color:#5d5d5d}
@media(max-width:800px){.columns{grid-template-columns:1fr}.card{padding:18px}.chips button{flex:1;font-size:14px;padding:8px 1px}}
</style>
