import { Button, HStack, Image, Spacer, Text, VirtualNode, VStack } from "scripting"

export function fmt(v: unknown, unit = "", digits = 0): string {
  return typeof v === "number" && Number.isFinite(v) ? v.toFixed(digits) + unit : "—"
}
export function clock(t: number | null | undefined): string {
  return typeof t === "number" && Number.isFinite(t) ? new Date(t).toLocaleString() : "未读取"
}
export function Metric(p: {title:string; value:string; symbol?:string; tint?:string; detail?:string}): VirtualNode {
  return <HStack spacing={12}>
    <Image systemName={p.symbol ?? "info.circle"} foregroundStyle={p.tint ?? "#007AFF"} font="title3" frame={{width:28,height:28}} />
    <VStack alignment="leading" spacing={3}><Text>{p.title}</Text>{p.detail?<Text font="caption" foregroundStyle="secondaryLabel">{p.detail}</Text>:null}</VStack><Spacer/><Text foregroundStyle="secondaryLabel">{p.value}</Text>
  </HStack>
}
export function LinkRow(p:{title:string; detail?:string; symbol:string; action:()=>unknown; disabled?:boolean; disclosure?:boolean; tint?:string}):VirtualNode {
  return <Button buttonStyle="plain" disabled={p.disabled} action={()=>void p.action()}>
    <HStack spacing={12}>
      <Image systemName={p.symbol} font="title3" foregroundStyle={p.tint ?? "#007AFF"} frame={{width:28,height:28}}/>
      <VStack alignment="leading" spacing={3}><Text foregroundStyle="label">{p.title}</Text>{p.detail?<Text font="caption" foregroundStyle="secondaryLabel">{p.detail}</Text>:null}</VStack>
      <Spacer/>{p.disclosure!==false?<Image systemName="chevron.right" font="caption" foregroundStyle="secondaryLabel"/>:null}
    </HStack>
  </Button>
}
export function Header(p:{title:string;subtitle:string}):VirtualNode {
  return <VStack alignment="leading" spacing={4}><Text font="title" fontWeight="bold">{p.title}</Text><Text font="footnote" foregroundStyle="secondaryLabel">{p.subtitle}</Text></VStack>
}

/** Compact native shortcut with consistent icon alignment and tappable label. */
export function QuickAction(p:{title:string;symbol:string;action:()=>unknown;disabled?:boolean;tint?:string}):VirtualNode {
  return <Button buttonStyle="plain" disabled={p.disabled} action={()=>void p.action()}>
    <VStack spacing={7} frame={{maxWidth:"infinity",minHeight:58}}>
      <Image systemName={p.symbol} font="title2" foregroundStyle={p.tint??"#007AFF"} frame={{height:28}}/>
      <Text font="caption" foregroundStyle="label" lineLimit={1}>{p.title}</Text>
    </VStack>
  </Button>
}
