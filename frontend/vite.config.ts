import {defineConfig} from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  plugins:[vue()],
  cacheDir:process.env.CAMPUS_MODE==='dev'?'../.campus-dev/vite':undefined,
  server:{
    host:'127.0.0.1',port:Number(process.env.CAMPUS_WEB_PORT||5183),strictPort:true,
    proxy:{'/api':{target:'http://127.0.0.1:'+(process.env.PORT||3010),ws:true,changeOrigin:false}}
  }
})
