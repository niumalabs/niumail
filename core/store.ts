import {createPinia,defineStore} from 'pinia'
import {collections,type Work,type WorkResponse} from './records'
import {defaultCenter} from '../intelligence.js'
export const pinia=createPinia()
export const useWork=defineStore('work',{
  state:():Work&{error:string;cursor:string}=>({
    matters:[],desk:[],center:defaultCenter(),projects:[],watches:[],capabilities:[],drafts:[],tasks:[],rules:[],files:[],
    contacts:[],signatures:[],error:'',cursor:''
  }),
  actions:{
    apply(data:WorkResponse){
      if('snapshot' in data)Object.assign(this,data.snapshot)
      else for(const change of data.changes){
        const list:Array<{id?:string}>=this[collections[change.kind]]
        const index=list.findIndex(item=>item.id===change.id)
        if(change.value){
          if(index>=0)list.splice(index,1,change.value)
          else list.unshift(change.value)
        }else if(index>=0)list.splice(index,1)
      }
      this.cursor=data.cursor
      this.error=''
    }
  }
})
