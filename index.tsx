/**
 * Tesla Key Pro 1.0 — independent modification of Tesla Key.
 * Special thanks to alexcz-a11y and all contributors.
 * Original project: https://github.com/alexcz-a11y/tesla-key-scripting
 * Tesla vehicle-command protocol: https://github.com/teslamotors/vehicle-command
 * Apache-2.0. Original license retained; see LICENSE and NOTICE.
 */
// Tesla Key Pro 原生导航：主页、分类车控、设置、统计、诊断
import { AppEvents, Navigation, NavigationDestination, NavigationStack, Script, useEffect, useObservable, useState, VirtualNode } from "scripting"
import { HomePage } from "./ui/home"
import { ControlsPage, CONTROL_GROUPS, type ControlGroup } from "./ui/controls"
import { KeysPage } from "./ui/keys"
import { DebugPage } from "./ui/debug"
import { HistoryPage } from "./ui/history_page"
import { autoConnect, disconnect, getState, handleRemote, reloadKeyInfo, reloadVehicleCache, setProximityForeground } from "./ui/store"
import { ST_MAIN_SESSION } from "./core/widget_cmds"
import { loadConfig } from "./core/keystore"
import { setLogEnabled } from "./core/log"

type Page = "keys" | "debug" | "stats" | ControlGroup

function App(): VirtualNode {
  const path = useObservable<string[]>([])
  const [foreground, setForeground] = useState(true)
  const push = (p: Page): void => path.setValue([...path.value, p])
  const pop = (): void => path.setValue(path.value.slice(0, -1))
  const s = getState()

  useEffect(() => {
    reloadKeyInfo()
    if (s.hasKey) autoConnect()
    reloadVehicleCache()
    setProximityForeground(true)
    const phase = (value: string): void => {
      const active = value === "active"
      if (active) reloadVehicleCache()
      setForeground(active)
      setProximityForeground(active)
    }
    AppEvents.scenePhase.addListener(phase)
    const timer=setInterval(reloadVehicleCache,5000)
    return ()=>{clearInterval(timer);AppEvents.scenePhase.removeListener(phase);setProximityForeground(false)}
  }, [])

  return <NavigationStack path={path}>
    <HomePage onKeys={() => push("keys")} onStats={() => push("stats")} onGroup={push}
      foreground={foreground} isActive={()=>path.value.length===0} navigationDestination={
        <NavigationDestination>
          {(page: string) => {
            if (CONTROL_GROUPS.includes(page as ControlGroup)) return <ControlsPage group={page as ControlGroup} isActive={()=>path.value[path.value.length-1]===page} onBack={pop} onKeys={()=>push("keys")}/>
            if (page === "stats") return <HistoryPage />
            if (page === "keys") return <KeysPage onBack={pop} onDebug={() => push("debug")} />
            return <DebugPage />
          }}
        </NavigationDestination>
      } />
  </NavigationStack>
}

async function main(): Promise<void> {
  // 按 status_bar 文档：全屏呈现，statusBarHidden 才生效。退出：轻点左上连接块 →「退出」
  // 主界面运行期间接收小组件的指令（ScriptSession：只能由 index 注册，主脚本关闭后失效）
  // script/api 文档：务必调用 Script.exit() 释放资源，所以放在 finally 里，前面任何一步出错都会退出
  let sessionId: string | null = null
  try {
    // Offline migration: remove only retired Fleet API account credentials.
    // Never touch the independent BLE private key or pairing configuration.
    for (const key of ["tesla_key.fleet.access.v1","tesla_key.fleet.oauth.config.v1","tesla_key.fleet.oauth.session.v1"]) {
      try { Keychain.remove(key) } catch (_) {}
    }
    setLogEnabled(loadConfig().debugLog)
    sessionId = ScriptSession.register(async (message: ScriptSession.Value) => {
      const cmd: unknown = message && typeof message === "object" && !Array.isArray(message) ? message.command : null
      return await handleRemote(cmd)
    })
    Storage.set(ST_MAIN_SESSION, sessionId)
    await Navigation.present({ element: <App />, modalPresentationStyle: "fullScreen" })
  } catch (e: any) {
    console.error("[main] 出错: " + String(e?.message ?? e))
  } finally {
    try {
      if (sessionId) {
        ScriptSession.unregister(sessionId)
        if (Storage.get<string>(ST_MAIN_SESSION) === sessionId) Storage.remove(ST_MAIN_SESSION)
      }
      await disconnect()
    } catch (_e) {
      // 退出前的清理失败不影响退出
    }
    Script.exit()
  }
}

void main()
