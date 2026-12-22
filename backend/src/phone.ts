import type {RequestHandler} from 'express'
import {publicUrl} from './hosting.js'

export const phoneInfo:RequestHandler=(_req,res)=>{
  res.set('Cache-Control','no-store')
  const configured=publicUrl()
  const url=configured&&/^https:\/\/[a-z\d.-]+(:\d+)?\/?$/i.test(configured)?new URL(configured).origin+'/':null
  res.json({url})
}
