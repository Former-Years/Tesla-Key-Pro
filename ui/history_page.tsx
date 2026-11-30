import { AppEvents,List,Section,Text,VStack,HStack,Spacer,Button,useState,useEffect,VirtualNode } from "scripting"
import { getState } from "./store"
import { history,clearHistory,clearOldSamples,subscribeHistory } from "./history_store"
import { summarizeDays,historyDays,rangeEstimate,localDay } from "../core/history"
import { fmt,clock,Metric,LinkRow } from "./native"
export function HistoryPage():VirtualNode{
 const [data,setData]=useState(history())
 const vin=getState().config.vin||""
 useEffect(()=>{
  const reload=()=>setData(history())
  const onPhase=(phase:string)=>{if(phase==="active")reload()}
  reload()
  const unsubscribe=subscribeHistory(reload)
  AppEvents.scenePhase.addListener(onPhase)
  return ()=>{unsubscribe();AppEvents.scenePhase.removeListener(onPhase)}
 },[])
 const now=Date.now(),day=new Date();day.setHours(0,0,0,0)
 const week=new Date(day);week.setDate(day.getDate()-6)
 const month=new Date(day);month.setDate(day.getDate()-29)
 const mine=data.samples.filter(x=>x.vin===vin),days=historyDays(data,vin)
 const all=summarizeDays(days,"0000-00-00",localDay(now)),lastCharge=all.latestCharge,high=all.highCharge
 const oldCount=mine.filter(x=>x.at<now-7*86400000).length
 const prune=async()=>{if(vin&&await Dialog.confirm({title:"清理超过7天的样本",message:"移除本车超过7天的逐条样本，保留每日归档、累计样本数、观测里程及电量续航统计。",confirmLabel:"清理"})){try{clearOldSamples(vin)}catch(e){await Dialog.alert({message:"清理失败："+String(e)})}}}
 const clear=async()=>{if(await Dialog.confirm({title:"清理所有缓存记录",message:"永久删除所有车辆的行车样本与每日归档统计，不能恢复。不影响蓝牙钥匙、配对或车辆本身。",confirmLabel:"全部清理"})){try{clearHistory()}catch(e){await Dialog.alert({message:"清理失败："+String(e)})}}}
 return <List listStyle="insetGrouped" navigationTitle="行车统计" navigationBarTitleDisplayMode="large">
   <Section footer={<Text>累计记录含每日归档与未清理样本。里程为区间首末有效观测差，不等于完整行程。</Text>}>
     <VStack alignment="leading" spacing={6}><Text font="caption" foregroundStyle="secondaryLabel">本机累计样本</Text><Text font="largeTitle" fontWeight="bold">{all.count}</Text><Text font="caption" foregroundStyle="secondaryLabel">{vin?"VIN 尾号 "+vin.slice(-6):"请先绑定车辆"} · {all.latestAt?"最近 "+clock(all.latestAt):"尚未采集"}</Text></VStack>
     {([{label:"今日",start:day.getTime()},{label:"近7个自然日",start:week.getTime()},{label:"近30个自然日",start:month.getTime()}]).map(p=>{const a=summarizeDays(days,localDay(p.start),localDay(now));return <Metric key={p.label} title={p.label+"观测里程"} value={fmt(a.km," km",1)} symbol="speedometer"/>})}
   </Section>
   <Section header={<Text>电量与续航观测</Text>} footer={<Text>满电表显换算仅使用电量≥70%的单次样本，不代表电池健康度。</Text>}>
     <Metric title="最近电量" value={fmt(lastCharge?.soc,"%")} symbol="battery.75percent"/>
     <Metric title="最近表显续航" value={fmt(lastCharge?.range," km",1)} symbol="battery.100percent"/>
     <Metric title="满电表显换算" value={fmt(high?rangeEstimate(high):null," km",1)} symbol="chart.line.uptrend.xyaxis"/>
     <Metric title="最近车辆充入计数" value={fmt(lastCharge?.added," kWh",1)} symbol="bolt.fill"/>
     <Text font="caption" foregroundStyle="secondaryLabel">充入计数可能来自上次充电会话，不汇总为日充电量。</Text>
   </Section>
   <Section header={<Text>近期每日观测</Text>}>
     {days.length?days.slice(-7).reverse().map(d=>{const a=summarizeDays([d],d.day,d.day);return <VStack key={d.day} alignment="leading" spacing={4}><HStack><Text fontWeight="semibold">{d.day}</Text><Spacer/><Text>{fmt(a.km," km",1)}</Text></HStack><Text font="caption" foregroundStyle="secondaryLabel">{d.count} 次分类采样 · {a.first?clock(a.first):"未读取里程"} 至 {a.last?clock(a.last):"—"}</Text></VStack>}):<Text foregroundStyle="secondaryLabel">读取车辆后自动记录</Text>}
   </Section>
   <Section header={<Text>最近样本</Text>}>
     {mine.length?mine.slice(-10).reverse().map((x,i)=><VStack key={String(x.at)+x.kind+x.source+i} alignment="leading" spacing={3}><HStack><Text fontWeight="medium">{x.kind==="odometer"?fmt(x.km," km",1):fmt(x.soc,"%")+" · "+fmt(x.range," km",1)}</Text><Spacer/><Text font="caption" foregroundStyle="secondaryLabel">{x.source==="ble"?"蓝牙":"旧版历史样本"}</Text></HStack><Text font="caption" foregroundStyle="secondaryLabel">{clock(x.at)}</Text></VStack>):<Text foregroundStyle="secondaryLabel">暂无近期样本</Text>}
   </Section>
   <Section header={<Text>记录管理</Text>} footer={<Text>第一项仅归档超过7天的明细，不清除统计；第二项删除全部行车统计缓存，不影响配对。最多保留6000条明细，超出自动归档。</Text>}>
     <LinkRow title="清理超过7天的样本" detail={oldCount+" 条可清理 · 保留统计"} symbol="archivebox" action={prune} disabled={!oldCount} disclosure={false}/>
     <LinkRow title="清理所有缓存记录" detail="删除所有明细与统计" symbol="trash" tint="#FF3B30" action={clear} disabled={!data.samples.length&&!data.daily.length} disclosure={false}/>
   </Section>
 </List>
}
