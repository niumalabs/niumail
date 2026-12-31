import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

// Run only on generated web assets or the staged application, never on a user's workspace.
const forbidden=/(?:^|\/)(?:demo|fixtures?|__tests__|tests?|\.niumail)(?:\/|$)|(?:^|\/)(?:smoke|demo)\.m?js$|\.(?:spec|test)\.[cm]?[jt]s$|\.(?:nmbackup(?:\.tmp)?|sqlite(?:3)?(?:[-.].*)?|eml|mbox|db|env)$|(?:^|\/)\.env(?:\.|$)/i
const sample=/华东政务云项目|云枢平台（演示）|南区试点项目|星河数据中心二期|填入示例|fixture@example\.invalid/
export function checkRelease(root,relative=''){
  for(const file of readdirSync(join(root,relative),{withFileTypes:true})){
    const path=relative?relative+'/'+file.name:file.name
    if(forbidden.test(path)||file.isSymbolicLink())throw Error('发布目录含测试文件、链接或本地资料：'+path)
    if(file.isDirectory())checkRelease(root,path)
    else if(/\.(?:js|mjs|json|html|map)$/i.test(path)&&sample.test(readFileSync(join(root,path),'utf8'))){
      throw Error('发布内容含测试数据：'+path)
    }
  }
}
