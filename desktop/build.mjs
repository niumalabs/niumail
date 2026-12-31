import {cpSync,mkdirSync,readFileSync,existsSync,writeFileSync,mkdtempSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {runtimeFile} from './runtime-files.mjs'
import {checkRelease} from './release-check.mjs'

const run=(cmd,...args)=>execFileSync(cmd,args,{stdio:'inherit'})
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('请在 Apple Silicon Mac 上构建')
const runtime='.niumail/runtime'
mkdirSync(runtime,{recursive:true})
const archive='node-v24.14.0-darwin-arm64.tar.gz'
const tar=runtime+'/'+archive
if(!existsSync(tar))run('curl','-fsSL','https://nodejs.org/dist/v24.14.0/'+archive,'-o',tar)
if(createHash('sha256').update(readFileSync(tar)).digest('hex')!=='a1a54f46a750d2523d628d924aab61758a51c9dad3e0238beb14141be9615dd3')throw Error('运行时校验未通过')
run('tar','-xzf',tar,'-C',runtime,'--strip-components','1',archive.slice(0,-7)+'/bin/node',archive.slice(0,-7)+'/LICENSE')
const root=mkdtempSync('.niumail/build-')
const app=root+'/NiuMail.app'
const resources=app+'/Contents/Resources'
mkdirSync(resources,{recursive:true})
mkdirSync(app+'/Contents/MacOS')
const copy=(src,dest=src,filter)=>cpSync(src,resources+'/'+dest,{recursive:true,filter})
for(const name of ['dist','executive.js','briefing.js','insights.js','mail.js','report.js','organize.js','intelligence.js','projects.js','timeline.js','providers.js','package.json'])copy(name)
copy('desktop/server.mjs','server.mjs')
copy('server','server',p=>resolve(p)===resolve('server')||p.endsWith('.js')&&!p.endsWith('.test.js'))
mkdirSync(root+'/NiuMail.iconset')
run('swift','-module-cache-path','/tmp/niumail-swift','desktop/icon.swift',root+'/NiuMail.iconset')
run('iconutil','-c','icns',root+'/NiuMail.iconset','-o',resources+'/NiuMail.icns')
copy(runtime+'/bin/node','node')
copy(runtime+'/LICENSE','NODE-LICENSE')
const {packages}=JSON.parse(readFileSync('package-lock.json'))
for(const [path,pkg] of Object.entries(packages)){
  if(!path||pkg.dev||!existsSync(path))continue
  if(runtimeFile(path))copy(path,path,p=>!p.endsWith('/node_modules')&&runtimeFile(p))
}
checkRelease(resources)
writeFileSync(app+'/Contents/Info.plist',`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>NiuMail</string>
<key>CFBundleIconFile</key><string>NiuMail.icns</string>
<key>CFBundleIdentifier</key><string>local.niumail.desktop</string>
<key>CFBundleVersion</key><string>6</string>
<key>CFBundleShortVersionString</key><string>0.8.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>NiuMail</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>`)
run('swiftc','-swift-version','5','-module-cache-path','/tmp/niumail-swift','-target','arm64-apple-macosx14.0','desktop/main.swift','-o',app+'/Contents/MacOS/NiuMail')
run('swiftc','-swift-version','5','-module-cache-path','/tmp/niumail-swift','-target','arm64-apple-macosx14.0','desktop/ocr.swift','-o',resources+'/NiuMailOCR')
run('codesign','--force','--deep','-s','-',app)
run('codesign','--verify','--deep','--strict',app)
run('ditto','-c','-k','--keepParent',app,'NiuMail-arm64.zip')
console.log(resolve(app))
