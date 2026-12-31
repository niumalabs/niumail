import {createApp} from 'vue'
import {pinia} from './core/store'
import App from './App.vue'
import './style.css'
import {initialize} from './local'

initialize().then(initial=>createApp(App,{initial}).use(pinia).mount('#app')).catch(e=>{
  document.getElementById('app').textContent='工作台加载失败，请检查本地服务后刷新。'+e.message
})
