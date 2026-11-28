// Shared overhead door illustration from Tesla Key by alexcz-a11y. Apache-2.0.
// https://github.com/alexcz-a11y/tesla-key-scripting
import { closureOpen } from "./widget_cmds"
import { ClosureState } from "./proto_consts"

export function topCarSvg(cs: Record<string, number | undefined>, light: boolean): string {
  const M = light
    ? { wheel: "rgba(28,28,30,0.3)", body: "rgba(28,28,30,0.63)", glassFill: "rgba(28,28,30,0.06)", glassLine: "rgba(28,28,30,0.41)", mirror: "rgba(28,28,30,0.52)", seam: "rgba(28,28,30,0.46)", door: "#1C1C1E", glow: 0.1, closed: 0.85, faded: 0.16 }
    : { wheel: "rgba(255,255,255,0.22)", body: "rgba(255,255,255,0.5)", glassFill: "rgba(255,255,255,0.05)", glassLine: "rgba(255,255,255,0.3)", mirror: "rgba(255,255,255,0.4)", seam: "rgba(255,255,255,0.35)", door: "#FFFFFF", glow: 0.18, closed: 0.75, faded: 0.12 }
  // [门, 铰链 x, y, 关闭终点 x, 打开终点 x, y]
  const D: [string, number, number, number, number, number][] = [
    ["frontPassengerDoor", 88, 36, 140, 126.6, 1.2], ["rearPassengerDoor", 140, 36, 188, 175.7, 3.9],
    ["frontDriverDoor", 88, 116, 140, 126.6, 150.8], ["rearDriverDoor", 140, 116, 188, 175.7, 148.1],
  ]
  const doors: string = D.map(([key, x, y, cx, ox, oy]) => {
    const open: boolean = closureOpen(cs[key])
    if (cs[key] == null || cs[key] === ClosureState.UNKNOWN || cs[key] === ClosureState.FAILED_UNLATCH) return `<line x1="${x}" y1="${y}" x2="${cx}" y2="${y}" stroke-width="3" opacity="0.35" stroke-dasharray="4 3"/>`
    return open
      ? `<line x1="${x}" y1="${y}" x2="${cx}" y2="${y}" stroke-width="3" opacity="${M.faded}"/><line x1="${x}" y1="${y}" x2="${ox}" y2="${oy}" stroke-width="12" stroke-opacity="${M.glow}"/><line x1="${x}" y1="${y}" x2="${ox}" y2="${oy}" stroke-width="3.5"/>`
      : `<line x1="${x}" y1="${y}" x2="${cx}" y2="${y}" stroke-width="3" opacity="${M.closed}"/>`
  }).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 152" width="260" height="152">`
    + `<g fill="${M.wheel}"><path d="M53,35 V32 Q53,29 56,29 H76 Q79,29 79,32 V35 Z M183,35 V32 Q183,29 186,29 H206 Q209,29 209,32 V35 Z"/><path d="M53,117 V120 Q53,123 56,123 H76 Q79,123 79,120 V117 Z M183,117 V120 Q183,123 186,123 H206 Q209,123 209,120 V117 Z"/></g>`
    + `<path d="M58,36 L206,36 Q230,36 230,60 L230,92 Q230,116 206,116 L58,116 Q30,116 30,90 L30,62 Q30,36 58,36 Z" fill="none" stroke="${M.body}" stroke-width="2"/>`
    + `<path d="M84,46 Q74,76 84,106 L188,104 Q197,76 188,48 Z" fill="${M.glassFill}" stroke="${M.glassLine}" stroke-width="1.5"/>`
    + `<path d="M86,36 L79,27 L94,29 Z M86,116 L79,125 L94,123 Z" fill="${M.mirror}"/>`
    + `<g stroke="${M.seam}" stroke-width="1.5"><line x1="88" y1="36" x2="88" y2="46"/><line x1="140" y1="36" x2="140" y2="46"/><line x1="188" y1="36" x2="188" y2="46"/><line x1="88" y1="116" x2="88" y2="106"/><line x1="140" y1="116" x2="140" y2="106"/><line x1="188" y1="116" x2="188" y2="106"/></g>`
    + `<g fill="none" stroke="${M.door}" stroke-linecap="round">${doors}</g></svg>`
}
