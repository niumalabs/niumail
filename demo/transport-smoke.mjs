// A loopback-only TLS mail server. No upstream transport and no real credentials.
// A ZIP path or --stdin (one raw EML) sets an in-memory IMAP source.
import {proposals} from '../executive.js'
import {refOf} from '../briefing.js'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {createServer} from 'node:tls'
import {ImapFlow} from 'imapflow'
import {createTransport} from 'nodemailer'
import {simpleParser} from 'mailparser'
import JSZip from 'jszip'
import {operate} from '../server/accounts.js'
import {openStore} from '../server/store.js'

const user='self@example.invalid'
let raw=Buffer.from('Subject: Incoming\r\nFrom: team@example.invalid\r\nContent-Type: text/plain\r\n\r\nOffline content')
if(process.argv[2]==='--stdin'){
  raw=readFileSync(0)
  assert.ok(raw.length&&raw.length<=1000000)
}else if(process.argv[2]){
  const zip=await JSZip.loadAsync(readFileSync(process.argv[2]))
  const files=Object.values(zip.files).filter(e=>/\.eml$/i.test(e.name)&&!/(?:^|\/)(?:__MACOSX\/|\._)/.test(e.name))
  for(const f of files){
    const bytes=await f.async('nodebuffer')
    if(bytes.length<1000000&&bytes.length>10000){raw=bytes;break}
  }
  assert(raw.length>10000)
}
const dir=mkdtempSync(join(tmpdir(),'nm-internal-'))
const db=openStore(':memory:'),servers=[],sockets=new Set(),commands=new Set(),mail=[]
const session={store:db.sync,accounts:new Map()}
const input={user,password:'local-only',provider:'custom',host:'imap.example.invalid',smtpHost:'smtp.example.invalid',sendEnabled:true}
try{
  const certFile=join(dir,'server.crt'),keyFile=join(dir,'server.key')
  execFileSync('openssl',['req','-new','-x509','-newkey','rsa:2048','-nodes','-keyout',keyFile,'-out',certFile,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'ignore'})
  const cert=readFileSync(certFile),key=readFileSync(keyFile)
  async function host(greeting,handler){
    const server=createServer({cert,key},socket=>{
      sockets.add(socket)
      socket.on('close',()=>sockets.delete(socket))
      socket.on('error',()=>{})
      const reply=s=>socket.write(s+'\r\n')
      const line=handler(reply,socket)
      let buffer=''
      socket.setEncoding('utf8')
      socket.on('data',s=>{
        buffer+=s
        while(buffer.includes('\r\n')){
          const i=buffer.indexOf('\r\n')
          line(buffer.slice(0,i));buffer=buffer.slice(i+2)
        }
      })
      reply(greeting)
    })
    servers.push(server)
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    return server.address().port
  }
  const smtp=await host('220 localhost ESMTP ready',reply=>{
    let data=null
    return s=>{
      if(data!==null){
        if(s!=='.'){data.push(s.replace(/^\.\./,'.'));return}
        mail.push(Buffer.from(data.join('\r\n')));data=null;return reply('250 queued locally')
      }
      const op=s.split(' ')[0]
      if(op==='EHLO')return reply('250-localhost\r\n250 AUTH PLAIN')
      if(op==='AUTH')return reply('235 OK')
      if(op==='RCPT')assert.equal(s,'RCPT TO:<'+user+'>')
      if(op==='DATA'){data=[];return reply('354 go')}
      if(op==='QUIT')return reply('221 bye')
      reply('250 OK')
    }
  })
  const imap=await host('* OK local IMAP ready',(reply,socket)=>{
    let sent=false
    return s=>{
      const [tag,op,sub]=s.split(' ')
      commands.add(op==='UID'?op+' '+sub:op)
      const ok=()=>reply(tag+' OK done')
      if(op==='CAPABILITY')reply('* CAPABILITY IMAP4rev1')
      else if(op==='LIST')reply('* LIST (\\HasNoChildren \\Sent) "/" "Sent"')
      else if(op==='EXAMINE'){
        sent=s.includes('Sent')
        reply('* FLAGS (\\Seen)');reply('* '+(sent?0:1+mail.length)+' EXISTS')
        reply('* OK [UIDVALIDITY 10] stable');reply('* OK [UIDNEXT '+(mail.length+2)+'] next')
        return reply(tag+' OK [READ-ONLY] done')
      }else if(op==='UID'&&sub==='SEARCH'){
        const q=s.includes('SUBJECT')
        reply('* SEARCH'+(sent?'':q?(mail.length?' 2':''):' 1'))
      }else if(op==='UID'&&sub==='FETCH'){
        const id=Number(s.split(' ')[3])
        const bytes=id===1?raw:mail[0]
        if(s.includes('BODY.PEEK[]')){
          socket.write('* '+id+' FETCH (UID '+id+' BODY[] {'+bytes.length+'}\r\n')
          socket.write(bytes);reply(')')
        }else{
          const title=id===1?'Incoming':bytes.toString().match(/^Subject: (.+)/mi)[1].trim()
          const who=id===1?'team':'self'
          const addr='((NIL NIL "'+who+'" "example.invalid"))'
          reply('* '+id+' FETCH (UID '+id+' FLAGS () RFC822.SIZE '+bytes.length+' INTERNALDATE "01-Jan-2026 10:00:00 +0000" ENVELOPE (NIL "'+title+'" '+addr+' '+addr+' '+addr+' NIL NIL NIL NIL "<test@example.invalid>"))')
        }
      }else if(!['LOGIN','NOOP','NAMESPACE','LSUB','LOGOUT'].includes(op))return reply(tag+' BAD unsupported')
      ok()
    }
  })
  const local={host:'127.0.0.1',secure:true,tls:{servername:'localhost',ca:cert},connectionTimeout:3000,socketTimeout:4000}
  const create=o=>new ImapFlow({...o,...local,port:imap})
  const factory=o=>createTransport({...o,...local,port:smtp})
  const call=(action,opts={})=>operate(session,action,opts,'',{},create,factory)
  const {id}=await call('connect',input)
  assert.equal(mail.length,0)
  const diagnostics=await call('diagnose',{id})
  assert(diagnostics.folders.every(f=>f.ok))
  assert.equal(mail.length,0)
  const list=await call('list',{id})
  assert.equal(list.messages.length,1)
  const result=await call('read',{id,key:list.key,ids:['1'],preview:true})
  const parsed=await simpleParser(raw,{skipHtmlToText:true,skipImageLinks:true})
  assert.equal(result.parts[0]?.title===parsed.subject,true)
  assert.ok(result.parts[0].body.length)
  assert.equal(commands.has('SELECT'),false)
  assert(commands.has('EXAMINE'))
  assert.equal((await call('probeSend',{id,confirm:true,mailbox:user})).state,'accepted')
  assert.equal((await call('probeCheck',{id})).state,'received')
  await assert.rejects(call('probeSend',{id,confirm:true,mailbox:user}))
  assert.equal(mail.length,1)
  const work=db.sync.work
  const original={...list.messages[0].origin,body:result.parts[0].body,title:result.parts[0].title}
  const items=proposals(original)
  assert.ok(items.length)
  work.change({op:'matter',item:items.map(i=>({...i,action:'create',origin:refOf(original,i)}))})
  const saved=work.read().matters
  assert.equal(saved.length,items.length)
  assert.ok(saved.every(i=>i.origin.start<0||original.body.slice(i.origin.start,i.origin.start+i.origin.quote.length)===i.origin.quote))
  const target=saved[0]
  work.change({op:'draft',item:{mailbox:user,box:target.box,purpose:'follow',matterIds:[target.id],title:'Local reply',body:'本机回信',to:user,reply:'<test@example.invalid>',pending:['note.txt']}})
  const draft=work.read().drafts[0]
  const payload={...draft,id,draftId:draft.id,from:user,confirm:true,pending:[],attachments:[{name:'note.txt',data:'MTIz'}]}
  assert.deepEqual((await call('send',payload)).accepted,[user])
  assert.equal(work.read().drafts.length,0)
  const tracked=work.read().matters.find(i=>i.id===target.id)
  assert.ok(tracked.events.some(e=>e.action==='sent'&&!!e.messageId))
  assert.ok(!tracked.events.some(e=>e.action==='verify'))
  await assert.rejects(call('send',payload),/草稿/)
  assert.equal(mail.length,2)
  const reply=await simpleParser(mail[1])
  assert.equal(reply.inReplyTo,draft.reply)
  assert.equal(reply.text.trim(),draft.body)
  assert.equal(reply.attachments[0].content.toString(),'123')
  await call('disconnect',{id})
  assert.equal((await call('status')).accounts.length,0)
  console.log('TLS IMAP + SMTP loopback passed',{sourceBytes:raw.length,bodyChars:result.parts[0].body.length,localDeliveries:mail.length,followed:items.length})
}finally{
  for(const socket of sockets)socket.destroy()
  for(const server of servers)server.close()
  db.close()
  rmSync(dir,{recursive:true,force:true})
}
