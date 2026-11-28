// 只提供固定上锁，不使用陈旧快照切换解锁，避免锁屏误触开启车门。
// privacySensitive 仅隐藏锁屏信息，不等同于身份认证。
import { ControlWidget, ControlWidgetButton } from "scripting"
import { CommandIntent } from "./app_intents"
ControlWidget.present(<ControlWidgetButton privacySensitive
  intent={CommandIntent({cmd:"lock"})}
  label={{title:"Tesla 上锁",systemImage:"lock.fill",privacySensitive:true}} />)
