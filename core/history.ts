// Actual vehicle observations only; no estimated trips or battery health.
export type SampleKind="charge"|"odometer"
export interface Sample {vin:string;at:number;source:"ble"|"cloud";kind:SampleKind;km?:number;soc?:number;range?:number;added?:number;charging?:boolean}
export const validVin=(v:unknown):v is string=>typeof v==="string"&&/^[A-HJ-NPR-Z0-9]{17}$/.test(v)
export const n=(v:unknown,min=0,max=Infinity):number|undefined=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max?v:undefined
export function cleanSample(s:Sample):Sample|null {
 if(!validVin(s.vin)||!Number.isFinite(s.at)||s.at<=0||s.at>Date.now()+60000||!["ble","cloud"].includes(s.source))return null
 if(s.kind==="odometer"){const km=n(s.km);return km===undefined?null:{vin:s.vin,at:s.at,source:s.source,kind:s.kind,km}}
 if(s.kind!=="charge")return null
 const soc=n(s.soc,0,100),range=n(s.range),added=n(s.added)
 if(soc===undefined&&range===undefined&&added===undefined)return null
 return {vin:s.vin,at:s.at,source:s.source,kind:s.kind,soc,range,added,charging:typeof s.charging==="boolean"?s.charging:undefined}
}
export function appendSample(old:Sample[],input:Sample,limit=6000):Sample[]{
 const s=cleanSample(input);if(!s)return old
 const last=old.filter(x=>x.vin===s.vin&&x.kind===s.kind&&x.source===s.source).slice(-1)[0]
 if(last&&last.at===s.at)return old
 // Don't save identical repeated samples every minute, but preserve daily boundary observations.
 if(last&&s.at>=last.at&&s.at-last.at<15*60000&&last.km===s.km&&last.soc===s.soc&&last.range===s.range&&last.added===s.added&&last.charging===s.charging)return old
 return [...old,s].sort((a,b)=>a.at-b.at).slice(-limit)
}
export function localDay(at:number):string{const d=new Date(at);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
export function summarize(samples:Sample[],vin:string,start:number,end:number){
 const rows=samples.filter(s=>s.vin===vin&&s.at>=start&&s.at<=end).sort((a,b)=>a.at-b.at)
 const odo=rows.filter(s=>s.kind==="odometer"&&s.km!==undefined)
 // First and last observed odometer values inside interval; no assumed midnight reading.
 const km=odo.length>1&&odo[odo.length-1].at>odo[0].at&&odo.every((s,i)=>!i||s.km!+0.1>=odo[i-1].km!)?Math.max(0,odo[odo.length-1].km!-odo[0].km!):null
 return {count:rows.length,km,first:odo[0]?.at??null,last:odo[odo.length-1]?.at??null,latestCharge:rows.filter(s=>s.kind==="charge").slice(-1)[0]??null}
}
export function rangeEstimate(s:Sample):number|null{
 return s.kind==="charge"&&s.soc!==undefined&&s.soc>=70&&s.range!==undefined?s.range/s.soc*100:null
}

// 日归档保存观测统计而非逐条样本，合并时保留首末里程、异常回退及最近电量。
export interface DailyRecord {vin:string;day:string;count:number;latestAt:number;firstOdo?:Sample;lastOdo?:Sample;validOdo:boolean;lastCharge?:Sample;highCharge?:Sample}
export interface HistoryData {samples:Sample[];daily:DailyRecord[]}
export const emptyHistory=():HistoryData=>({samples:[],daily:[]})
function later(a?:Sample,b?:Sample):Sample|undefined{return !a?b:!b?a:a.at>=b.at?a:b}
export function dailyRecords(samples:Sample[]):DailyRecord[]{
 const map=new Map<string,DailyRecord>()
 for(const s of [...samples].sort((a,b)=>a.at-b.at)){
  const day=localDay(s.at),key=s.vin+":"+day
  let r=map.get(key);if(!r){r={vin:s.vin,day,count:0,latestAt:0,validOdo:true};map.set(key,r)}
  r.count++;r.latestAt=Math.max(r.latestAt,s.at)
  if(s.kind==="odometer"&&s.km!=null){if(r.lastOdo&&s.km+0.1<r.lastOdo.km!)r.validOdo=false;r.firstOdo??=s;r.lastOdo=s}
  if(s.kind==="charge"){r.lastCharge=s;if(rangeEstimate(s)!=null)r.highCharge=s}
 }
 return [...map.values()]
}
export function mergeDaily(records:DailyRecord[]):DailyRecord[]{
 const map=new Map<string,DailyRecord>()
 // Archived portions precede remaining raw portions of the same day.
 for(const r of records){
  const k=r.vin+":"+r.day,a=map.get(k)
  if(!a){map.set(k,{...r});continue}
  const valid=a.validOdo&&r.validOdo&&(!a.lastOdo||!r.firstOdo||r.firstOdo.km!+0.1>=a.lastOdo.km!)
  map.set(k,{vin:r.vin,day:r.day,count:a.count+r.count,latestAt:Math.max(a.latestAt,r.latestAt),validOdo:valid,firstOdo:a.firstOdo??r.firstOdo,lastOdo:r.lastOdo??a.lastOdo,lastCharge:later(a.lastCharge,r.lastCharge),highCharge:later(a.highCharge,r.highCharge)})
 }
 return [...map.values()].sort((a,b)=>a.day.localeCompare(b.day))
}
export function pruneHistory(data:HistoryData,vin:string,cutoff:number):HistoryData{
 const old=data.samples.filter(s=>s.vin===vin&&s.at<cutoff)
 if(!old.length)return data
 return {samples:data.samples.filter(s=>s.vin!==vin||s.at>=cutoff),daily:mergeDaily([...data.daily,...dailyRecords(old)])}
}
export function clearAllHistory():HistoryData{return emptyHistory()}
export function historyDays(data:HistoryData,vin:string):DailyRecord[]{
 return mergeDaily([...data.daily.filter(d=>d.vin===vin),...dailyRecords(data.samples.filter(s=>s.vin===vin))])
}
export function summarizeDays(days:DailyRecord[],startDay:string,endDay:string){
 const rows=days.filter(r=>r.day>=startDay&&r.day<=endDay).sort((a,b)=>a.day.localeCompare(b.day))
 const odo=rows.filter(r=>r.firstOdo&&r.lastOdo)
 const first=odo[0]?.firstOdo,last=odo[odo.length-1]?.lastOdo
 const valid=odo.every((r,i)=>r.validOdo&&(!i||r.firstOdo!.km!+0.1>=odo[i-1].lastOdo!.km!))
 const km=first&&last&&last.at>first.at&&valid?Math.max(0,last.km!-first.km!):null
 return {count:rows.reduce((n,r)=>n+r.count,0),km,first:first?.at??null,last:last?.at??null,latestAt:rows.reduce((n,r)=>Math.max(n,r.latestAt),0),latestCharge:rows.reduce<Sample|undefined>((a,r)=>later(a,r.lastCharge),undefined),highCharge:rows.reduce<Sample|undefined>((a,r)=>later(a,r.highCharge),undefined)}
}
