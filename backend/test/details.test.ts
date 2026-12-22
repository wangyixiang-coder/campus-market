import {test} from 'node:test'
import assert from 'node:assert/strict'
import {diversify} from '../src/heat.js'
import {settings,reminderFlags} from '../src/preferences.js'

test('热榜尽量错开卖家和分类，保留手动置顶和全部候选',()=>{
  const a={sellerId:'甲',category:'书'}
  const b={sellerId:'乙',category:'鞋'}
  const c={sellerId:'甲',category:'鞋'}
  assert.deepEqual(diversify([a,c,b]),[a,b,c])
  assert.deepEqual(diversify([c,b],[a]),[a,b,c])
  assert.deepEqual(diversify([a,a,a]),[a,a,a])
})
test('青岛时间免打扰覆盖午夜和结束边界，分组分别生效',()=>{
  const input={publicProfile:true,shareOnline:false,shareMajor:false,shareGrade:false,alerts:{quiet:true,drop:false,chat:false}}
  const a=settings.parse(input).alerts
  const at=(t:string)=>reminderFlags(a,Date.parse('2026-12-19T'+t+':00+08:00'))
  assert(at('22:00').silent)
  assert(at('00:10').silent)
  assert(!at('07:00').silent)
  assert.equal(at('11:00').chat,false)
  assert.deepEqual(at('18:00').excluded,['drop'])
  assert(!settings.safeParse({...input,alerts:{quiet:true,start:'05:00',end:'05:00'}}).success)
})
