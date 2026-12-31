// Exercise the same inclusion rules without creating or signing an app.
import {registerHooks} from 'node:module'
import {fileURLToPath} from 'node:url'
import {runtimeFile} from './runtime-files.mjs'
registerHooks({load(url,ctx,next){
  if(url.startsWith('file:')&&url.includes('/node_modules/')&&!runtimeFile(fileURLToPath(url)))
    throw Error('桌面依赖规则遗漏 '+url)
  return next(url,ctx)
}})
