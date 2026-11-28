import { Button, HStack, Image, ProgressView, Spacer, Text, VStack, VirtualNode } from "scripting"
import { AppState, carActions, refreshCar } from "./store"
import { clock } from "./native"
const SOURCES:Record<number,string>={0:"无",1:"AM",2:"FM",6:"本地文件",8:"蓝牙",12:"Spotify",17:"TuneIn",20:"TIDAL",21:"QQ音乐",22:"QQ音乐",23:"喜马拉雅",24:"在线电台",25:"在线电台",26:"网易云音乐"}
export function MediaPanel({s}:{s:AppState}):VirtualNode{
 const paired=s.hasKey&&s.config.paired, ready=paired&&!s.busy&&!s.carLoading
 const m=paired?s.car.media??{}:{}, d=paired?s.car.mediaDetail??{}:{}
 const t=s.carTimes.media, dt=s.carTimes.mediaDetail
 // Do not combine detail from an old track with newer media metadata.
 const detailFresh=!!t&&!!dt&&Math.abs(t-dt)<=15000
 const source=(detailFresh?d.now_playing_source_string:undefined)||SOURCES[m.now_playing_source]||(m.now_playing_source!=null?"来源 "+m.now_playing_source:"")
 const playback=m.media_playback_status===1?"播放中":m.media_playback_status===2?"已暂停":m.media_playback_status===0?"已停止":"未读取播放状态"
 const volume=typeof m.audio_volume==="number"&&Number.isFinite(m.audio_volume)?m.audio_volume:undefined
 const maximum=typeof m.audio_volume_max==="number"&&m.audio_volume_max>0?m.audio_volume_max:undefined
 const dur=detailFresh&&typeof d.now_playing_duration==="number"&&d.now_playing_duration>0?d.now_playing_duration:undefined
 const elapsed=detailFresh&&typeof d.now_playing_elapsed==="number"&&d.now_playing_elapsed>=0?d.now_playing_elapsed:undefined
 const mmss=(x:number)=>Math.floor(x/60)+":"+String(Math.floor(x%60)).padStart(2,"0")
 const allowed=ready&&m.remote_control_enabled!==false
 const refresh=async()=>{if(s.status?.vehicleSleepStatus!==1&&!(await Dialog.confirm({title:"刷新媒体",message:"可能唤醒车辆，继续？"})))return;await refreshCar(["media","mediaDetail"],true)}
 const iconButton=(symbol:string,action:()=>unknown,disabled:boolean)=><Button action={()=>void action()} disabled={disabled} buttonStyle="borderless"><Image systemName={symbol} font="title2" frame={{width:48,height:44}}/></Button>
 return <VStack alignment="leading" spacing={12} padding={{top:6,bottom:6}}>
   <HStack alignment="center" spacing={12}><Image systemName="music.note" font="title" foregroundStyle="secondaryLabel" frame={{width:44,height:44}}/>
    <VStack alignment="leading" spacing={4}>
     <Text font="headline" lineLimit={2}>{m.now_playing_title|| (t?"暂无曲名":"尚未读取媒体")}</Text>
     {m.now_playing_artist?<Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>{String(m.now_playing_artist)}</Text>:null}
     {detailFresh&&d.now_playing_album?<Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{String(d.now_playing_album)}</Text>:null}
     <Text font="caption" foregroundStyle="secondaryLabel">{playback}{source?" · "+source:""}</Text>
    </VStack><Spacer/>
    {iconButton("arrow.clockwise",refresh,!ready)}
   </HStack>
   {dur!=null&&elapsed!=null?<VStack spacing={4}><ProgressView value={Math.min(elapsed,dur)} total={dur} progressViewStyle="linear"/><HStack><Text font="caption2">{mmss(Math.min(elapsed,dur))}</Text><Spacer/><Text font="caption2">{mmss(dur)}</Text></HStack></VStack>:null}
   <HStack alignment="center" spacing={0}>
    <Spacer/>{iconButton("backward.fill",()=>carActions.media("prev"),!allowed)}<Spacer/>
    {iconButton(m.media_playback_status===1?"pause.fill":m.media_playback_status===0||m.media_playback_status===2?"play.fill":"playpause.fill",()=>carActions.media("toggle"),!allowed)}<Spacer/>
    {iconButton("forward.fill",()=>carActions.media("next"),!allowed)}<Spacer/>
   </HStack>
   <HStack alignment="center" spacing={0}>
    {iconButton("speaker.wave.1",()=>carActions.media("down"),!allowed)}
    <Spacer/><Text font="subheadline">{volume!=null?"音量 "+volume.toFixed(1)+(maximum!=null?" / "+maximum.toFixed(1):""):"音量"}</Text><Spacer/>
    {iconButton("speaker.wave.3",()=>carActions.media("up"),!allowed)}
   </HStack>

   <Text font="caption2" foregroundStyle="secondaryLabel">{m.remote_control_enabled===false?"车辆暂不允许媒体遥控":t?"上次读取 "+clock(t)+(s.conn!=="connected"||!!s.carMissing.media||Date.now()-t>120000?" · 缓存":""):"连接后读取；部分车型/媒体来源不返回详情"}</Text>
 </VStack>
}
