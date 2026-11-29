import {
  Button, HStack, Image, Map, Marker, Menu, NavigationStack, Section, Text, VStack, ZStack,
  useEffect, useMemo, useObservable, useRef, useState, type VirtualNode,
} from "scripting"
import {
  coordinates, parkingDirectionsURL, validFixTime, type NavigationMap, type ParkingPosition,
} from "../core/parking_position"
import { describeError } from "../core/errors"
import { clock } from "./native"
import { getState, readVehiclePosition } from "./store"

const STORAGE_KEY = "tesla_key.parking_position.v1"
const MAP_CORNER = { type: "rect", cornerRadius: 16 } as const
const NAVIGATION_MAPS: { id: NavigationMap; title: string }[] = [
  { id: "amap", title: "高德地图" },
  { id: "apple", title: "Apple 地图" },
  { id: "baidu", title: "百度地图" },
]

function VehicleMap({ position, height }: { position: ParkingPosition; height: number }): VirtualNode {
  const { latitude, longitude, savedAt } = position
  const target = useMemo(() => MapCameraPosition.region({
    center: { latitude, longitude },
    span: { latitudeDelta: 0.003, longitudeDelta: 0.003 },
  }), [latitude, longitude, savedAt])
  const camera = useObservable(target)
  useEffect(() => { camera.setValue(target) }, [target])

  return <Map
    cameraPosition={camera}
    frame={{ maxWidth: "infinity", height }}
    clipShape={MAP_CORNER}
    mapStyle={{ style: "standard", elevation: "flat", pointsOfInterest: "excludingAll" }}
  >
    <Marker title="上次车辆位置" coordinate={{ latitude, longitude }}
      systemImage="car.fill" tint="systemBlue" />
  </Map>
}

function MapPlaceholder({ title, height }: { title: string; height: number }): VirtualNode {
  return <VStack spacing={8}
    frame={{ maxWidth: "infinity", height }}
    background={{ light: "#F2F2F7", dark: "#2C2C2E" }}
    clipShape={MAP_CORNER}
  >
    <Image systemName="map" font="title2" foregroundStyle="secondaryLabel" />
    <Text font="subheadline" foregroundStyle="label">{title}</Text>
  </VStack>
}

function loadPosition(): ParkingPosition | null {
  try {
    const saved = Storage.get<ParkingPosition>(STORAGE_KEY)
    if (!saved || typeof saved.vin !== "string" || saved.source !== "vehicle") return null
    if (!coordinates(saved.latitude, saved.longitude)) return null
    return validFixTime(saved.savedAt, Date.now()) ? saved : null
  } catch {
    return null
  }
}

export function ParkingPositionCard(p: {
  vin: string
  vehicleReady: boolean
  vehicleBusy: boolean
}): VirtualNode {
  const [saved, setSaved] = useState<ParkingPosition | null>(null)
  const [preview, setPreview] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reading = useRef(false)
  useEffect(() => { setSaved(loadPosition()) }, [])
  const position = saved?.vin === p.vin ? saved : null
  const mapAvailable = typeof MapCameraPosition !== "undefined" && !!Map && !!Marker && !!useObservable
  const canRefresh = p.vehicleReady && !p.vehicleBusy && !pending

  async function refresh(): Promise<void> {
    if (!canRefresh || reading.current) return
    reading.current = true
    setPending(true)
    setError(null)
    try {
      const fix = await readVehiclePosition(p.vin)
      if (getState().config.vin !== p.vin) throw new Error("车辆已切换，请重新读取。")
      const previous = loadPosition()
      if (previous?.vin === p.vin && previous.capturedAt && fix.capturedAt && fix.capturedAt < previous.capturedAt) {
        throw new Error("车辆返回的位置较旧，已保留上次记录。")
      }
      const next: ParkingPosition = { ...fix, source: "vehicle", vin: p.vin, savedAt: Date.now() }
      if (!Storage.set(STORAGE_KEY, next)) throw new Error("无法保存车辆位置。")
      setSaved(next)
    } catch (cause) {
      setError(describeError(cause))
    } finally {
      reading.current = false
      setPending(false)
    }
  }

  async function startNavigation(map: NavigationMap): Promise<void> {
    if (!position || getState().config.vin !== position.vin) return
    try {
      if (await Safari.openURL(parkingDirectionsURL(position, map))) return
    } catch {
      // Opening a custom scheme can fail when the map app is unavailable.
    }
    const appName = NAVIGATION_MAPS.find(item => item.id === map)?.title
    await Dialog.alert({ title: `无法打开${appName}`, message: "请确认已安装该地图 App，或选择其他地图。" })
  }

  function openPreview(): void {
    setError(null)
    setPreview(true)
    if (!position) void refresh()
  }

  const emptyTitle = !p.vehicleReady ? "配对车辆后可读取位置" : pending ? "正在读取车辆位置…" : "尚未读取位置"
  const lastPositionText = position
    ? `${position.capturedAt ? "上次定位" : "上次保存"} · ${clock(position.capturedAt ?? position.savedAt)}`
    : null

  return <Section header={<Text>车辆位置</Text>}>
    <ZStack frame={{ maxWidth: "infinity", height: 172 }}>
      {position && mapAvailable
        ? <VehicleMap position={position} height={172} />
        : <MapPlaceholder height={172} title={position ? "查看车辆位置" : "轻点查看车辆位置"} />}
      <Button buttonStyle="plain" action={openPreview} accessibilityLabel="打开车辆位置预览"
        sheet={{
          isPresented: preview,
          onChanged: setPreview,
          content: <NavigationStack presentationDetents={["large"]}>
            <VStack spacing={14} padding={{ horizontal: 18, top: 6 }}
              navigationTitle="车辆位置" navigationBarTitleDisplayMode="inline"
              toolbar={{ cancellationAction: <Button title="关闭" action={() => setPreview(false)} /> }}
            >
              {position && mapAvailable
                ? <VehicleMap position={position} height={340} />
                : <MapPlaceholder height={280} title={position ? "此版本暂不支持内嵌地图" : emptyTitle} />}
              {lastPositionText ? <Text font="caption" foregroundStyle="secondaryLabel">{lastPositionText}</Text> : null}
              {error ? <Text font="footnote" foregroundStyle="secondaryLabel">{error}</Text> : null}
              <HStack spacing={12}>
                <Button title={pending ? "读取中…" : "刷新位置"} systemImage="arrow.clockwise"
                  buttonStyle="bordered" controlSize="large" disabled={!canRefresh}
                  action={() => { void refresh() }} />
                {position ? <Menu label={<HStack spacing={8} frame={{ height: 44, minWidth: 104 }}
                  background="#007AFF" clipShape={MAP_CORNER}>
                  <Image systemName="location.fill" font="subheadline" foregroundStyle="white" />
                  <Text font="headline" foregroundStyle="white">导航</Text>
                </HStack>}>
                  {NAVIGATION_MAPS.map(map => <Button key={map.id} title={map.title}
                    action={() => { void startNavigation(map.id) }} />)}
                </Menu> : null}
              </HStack>
            </VStack>
          </NavigationStack>,
        }}>
        <Text frame={{ maxWidth: "infinity", height: 172 }} contentShape="rect">{" "}</Text>
      </Button>
    </ZStack>
  </Section>
}
