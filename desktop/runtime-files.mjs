// Only the server resolves these packages at runtime. Client dependencies
// have already been compiled into the WebView assets by Vite.
export function runtimeFile(path){
  const name=path.replaceAll('\\','/').replace(/^.*node_modules\//,'')
  if(/(?:^|\/)(?:__tests__|tests?|fixtures?|demo|examples?|benchmarks?)(?:\/|$)/i.test(name))return false
  if(/(?:^|\/)(?:test|demo|smoke|example|benchmark)\.[cm]?js$|\.(?:test|spec)\.[cm]?[jt]s$/i.test(name))return false
  if(/\.(?:map|d\.[cm]?ts)$/i.test(name))return false
  if(/^(?:vue|lucide-vue-next|@vue\/[^/]+)(?:\/|$)/.test(name))return false
  if(/^exceljs\/dist(?:\/|$)/.test(name))return false
  if(/^docx\/dist\/.+\.(?:cjs|js)$/.test(name))return false
  if(/^pdf-parse\/dist\/(?:worker|pdf-parse\/(?:web|cjs|browser))(?:\/|$)/.test(name))return false
  if(/^pdfjs-dist\/(?:build|web|legacy\/web|types)(?:\/|$)/.test(name))return false
  if(/^better-sqlite3-multiple-ciphers\//.test(name)){
    const rel=name.split('/').slice(1).join('/')
    return /^(?:package\.json|LICENSE|lib(?:\/.*)?|prebuilds(?:\/darwin-arm64\.node)?)$/.test(rel)
  }
  return true
}
