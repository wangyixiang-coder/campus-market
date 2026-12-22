import { createApp } from 'vue'
import App from './App.vue'
import {vSheet} from './sheet'
import './style.css'
import './sun.css'
import './experience.css'
import './feature.css'
import './details.css'
import './controls.css'
import './finishing.css'
import './marketFlow.css'
import {followKeyboard} from './viewport'

import './motion.css'
import './interactions.css'
import './transitions.css'
import {installMotion} from './motion'
import './campusUpgrade.css'
import './layout.css'
installMotion()
followKeyboard()

createApp(App).directive('sheet',vSheet).mount('#app')

if ('serviceWorker' in navigator && document.querySelector('script[src^="/assets/"]')) {
  window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{})})
}
