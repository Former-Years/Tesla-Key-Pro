import { RX, TX, StatusFrames, parseStatusReply, statusRequest } from "../core/background_status"
import type { BodyStatus } from "../core/widget_cmds"
import type { MessageTransport } from "./dispatcher"

type EventHandler = Parameters<typeof BluetoothBackground.handleEvents>[0]
export type BackgroundSession = Parameters<EventHandler>[1]["session"]

export class BackgroundTransport implements MessageTransport {
  isConnected = true
  onMessage: ((message: Uint8Array) => void) | null = null
  private disconnected = () => {}
  private readonly frames = new StatusFrames()

  constructor(
    private readonly session: BackgroundSession,
    private readonly epoch: Parameters<EventHandler>[0]["sessionEpoch"],
    private sequence: number,
    private readonly deadline: number,
  ) {}

  onDisconnect(fn: () => void): () => void {
    this.disconnected = fn
    return () => { this.disconnected = () => {} }
  }

  onFrameLoss(): () => void {
    // Invalid fragments end this short read session and fail all pending reads.
    return () => {}
  }

  private async writeFrame(frame: Uint8Array): Promise<void> {
    const max = await this.session.maxWriteValueLength("withResponse")
    const block = Math.min(1024, Math.max(1, Math.floor(max || 20)))
    for (let offset = 0; offset < frame.length; offset += block) {
      const remaining = this.deadline - Date.now()
      if (!this.isConnected || remaining <= 0) throw Error("后台蓝牙读取时间已用完")
      const data = Data.fromUint8Array(frame.slice(offset, offset + block))
      if (!data) throw Error("无法构造蓝牙数据")
      await this.session.writeValue(TX, data, "withResponse", { timeoutMs: Math.min(1500, remaining) })
    }
  }

  send(message: Uint8Array): Promise<void> {
    if (message.length > 1024) throw Error("蓝牙消息过长")
    const frame = new Uint8Array(message.length + 2)
    frame[0] = message.length >> 8
    frame[1] = message.length & 255
    frame.set(message, 2)
    return this.writeFrame(frame)
  }

  private async receive(timeoutMs: number): Promise<Uint8Array[]> {
    const reply = await this.session.receiveValue({ characteristic: RX, afterSequence: this.sequence, timeoutMs })
    if (!reply) return []
    if (reply.sessionEpoch !== this.epoch) throw Error("后台蓝牙会话已变更")
    this.sequence = reply.sequence
    return this.frames.push(reply.value.toUint8Array())
  }

  async bodyStatus(): Promise<BodyStatus> {
    const uuid = crypto.getRandomValues(new Uint8Array(16))
    const address = crypto.getRandomValues(new Uint8Array(16))
    await this.writeFrame(statusRequest(uuid, address))
    const deadline = Math.min(this.deadline, Date.now() + 2500)
    while (Date.now() < deadline) {
      const messages = await this.receive(Math.max(1, deadline - Date.now()))
      for (const message of messages) {
        const status = parseStatusReply(message, uuid, address)
        if (status) return status
      }
    }
    throw Error("未收到匹配的车身状态回包")
  }

  async listen(): Promise<void> {
    try {
      while (this.isConnected && Date.now() < this.deadline) {
        const messages = await this.receive(Math.max(1, Math.min(500, this.deadline - Date.now())))
        if (!this.isConnected) break
        for (const message of messages) this.onMessage?.(message)
      }
    } catch {
      // Stop on loss of the native session or an incomplete/corrupt stream.
    } finally {
      if (this.isConnected) this.disconnected()
      this.isConnected = false
    }
  }

  stop(): void { this.isConnected = false }
}
