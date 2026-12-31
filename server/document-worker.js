import {parentPort} from 'node:worker_threads'
import {parseFile} from './documents.js'

parentPort.on('message', async ({name,bytes,includeFiles})=>{
  try{
    const result=await parseFile(name,Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),includeFiles)
    parentPort.postMessage({result})
  }catch(e){
    parentPort.postMessage({error:e.status===422?e.message:'附件解析失败，请检查文件'})
  }
})
