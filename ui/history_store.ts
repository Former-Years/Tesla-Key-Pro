import { appendSample, emptyHistory, pruneHistory, clearAllHistory, dailyRecords, mergeDaily, type Sample, type HistoryData } from "../core/history"
const KEY="tesla_key.history.samples.v1"
// Existing arrays migrate in-place on the next successful atomic write; no separate destructive migration.
let current:HistoryData|undefined
const listeners=new Set<()=>void>()
export function history():HistoryData{
 if(current)return current
 try{const a=Storage.get<Sample[]|HistoryData>(KEY);current=Array.isArray(a)?{samples:a,daily:[]}:a&&Array.isArray(a.samples)&&Array.isArray(a.daily)?a:emptyHistory()}catch{current=emptyHistory()}
 return current
}
function save(next:HistoryData){Storage.set(KEY,next);current=next;for(const l of [...listeners])l()}
export function subscribeHistory(l:()=>void){listeners.add(l);return()=>{listeners.delete(l)}}
export function record(s:Sample):void{
 try{
  const old=history()
  // Archive overflow before appendSample's cap could discard the oldest observation.
  const raw=old.samples
  const full=appendSample(raw,s,Infinity)
  if(full===raw)return
  const excess=Math.max(0,full.length-6000)
  save({samples:excess?full.slice(excess):full,daily:excess?mergeDaily([...old.daily,...dailyRecords(full.slice(0,excess))]):old.daily})
 }catch{/* observation failure must not interfere with vehicle control */}
}
export function clearOldSamples(vin:string,now=Date.now()){const old=history(),next=pruneHistory(old,vin,now-7*86400000);if(next!==old)save(next)}
export function clearHistory(){save(clearAllHistory())}
