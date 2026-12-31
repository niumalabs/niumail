import vue from '@vitejs/plugin-vue'
import {install} from './server/api.js'
import {checkRelease} from './desktop/release-check.mjs'
const local={name:'niumail-local',configureServer:install,configurePreviewServer:install}
const cleanRelease={name:'niumail-clean-release',apply:'build',writeBundle({dir}){checkRelease(dir)}}
export default {
  optimizeDeps:{include:['jszip']},
  plugins:[vue(),local,cleanRelease],base:'./',
  server:{host:'127.0.0.1',cors:false,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.niumail/**','**/*.sqlite*','**/*.nmbackup*']},watch:{ignored:['**/.niumail/**']}},
  preview:{host:'127.0.0.1',cors:false}
}
