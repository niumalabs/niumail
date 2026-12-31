import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'

const installed=fileURLToPath(new URL('../NiuMailOCR',import.meta.url))
const cache=fileURLToPath(new URL('../node_modules/.cache/niumail-swift',import.meta.url))
const source=fileURLToPath(new URL('../desktop/ocr.swift',import.meta.url))
const problem=message=>Object.assign(Error(message),{status:422})
export function recognize(buffer){
  if(process.platform!=='darwin')throw problem('本机图片识别目前仅支持 macOS')
  const native=existsSync(installed)
  if(!native&&!existsSync(source))throw problem('未安装本机图片识别组件')
  return new Promise((resolve,reject)=>{
    const child=execFile(native?installed:'/usr/bin/swift',native?[]:['-module-cache-path',cache,source],{
      env:{PATH:'/usr/bin:/bin'},maxBuffer:1024*1024,timeout:native?25000:75000,killSignal:'SIGKILL'
    },(error,text)=>{
      if(error)reject(problem(error.code===2?'图片格式无效或超过 2400 万像素':error.killed?'图片识别超时':'本机图片识别不可用，请检查系统和开发工具'))
      else if(!text.trim())reject(problem('图片未识别到文字'))
      else resolve(text.trim())
    })
    child.stdin.on('error',()=>{}) // Process may exit before consuming the entire stream.
    child.stdin.end(buffer)
  })
}
