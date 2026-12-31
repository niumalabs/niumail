export interface Account {id:string; box:string; user:string; provider:string; sendEnabled:boolean; manageEnabled?:boolean; remember:boolean}
export interface MailSource {
  id:string; mailbox:string; box:string; title:string; from:string; date:string; stamp?:number;
  folder?:string; messageId?:string; thread?:string; to?:string
}
export interface Task extends MailSource {
  state:''|'待处理'|'等回复'|'已完成'; body:string; star?:boolean; later?:number; due?:string
}
export interface Report {
  id:string; date:string; product:string; body:string; user:true; mailbox?:string;
  items:Array<{text:string;stage:string;start?:number;source?:string}>
}
export interface Draft {matterIds?:string[];purpose?:string;id?:string; to:string; cc?:string; bcc?:string; pending?:string[]; title:string; body:string; mailbox?:string; reply?:string; box?:string; originalMailbox?:string}
export interface Rule {id:string; sender:string; subject:string; mailbox:string; action:string; tag:string; enabled:boolean}
export interface FileInfo {id:string; name:string; mailbox:string; title:string; day:string; size:number}
export interface Contact {id:string; name:string; email:string}
export interface Signature {id:string; mailbox:string; body:string}
export interface Watch {id:string; name:string; terms:string; line:string; events:string[]; mute:boolean}
export interface Center {version:number; title:string; entries:Array<{id:string; layout:string; name:string; visible:boolean; sender?:string; mailbox?:string; terms?:string; collect?:boolean}>}
export interface Matter {id:string;box:string;mailbox:string;role:string;expected:string;revision:number;updated:number;seen:number}
export interface Desk {id:string;box:string;mailbox:string;aliases:string;sent:boolean;revision:number}
export interface Work {
  matters:Matter[]; desk:Desk[];
  center:Center; projects:Watch[]; watches:Watch[]; capabilities:Watch[]; drafts:Draft[];
  tasks:Task[]; rules:Rule[]; files:FileInfo[]; contacts:Contact[]; signatures:Signature[]
}
export const collections={matter:'matters',desk:'desk',project:'projects',draft:'drafts',task:'tasks',rule:'rules',file:'files',contact:'contacts',signature:'signatures'} as const
type DeltaKind=keyof typeof collections
export type Change={[K in DeltaKind]:{kind:K;id:string;value:Work[typeof collections[K]][number]|null}}[DeltaKind]
export type WorkResponse={cursor:string;snapshot:Work}|{cursor:string;changes:Change[]}

// Report edits always replace the changed record, never mutate the saved one.
export function reportPatch<T extends {id:string}>(before:T[],next:T[],revision:number,subscriptions:string[]){
  const old=new Map(before.map(r=>[r.id,r]))
  const upserts=next.filter(r=>{
    const changed=old.get(r.id)!==r
    old.delete(r.id)
    return changed
  })
  return {revision,subscriptions,upserts,removals:[...old.keys()]}
}
