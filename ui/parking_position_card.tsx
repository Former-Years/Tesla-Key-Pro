import {
  Button, HStack, Image, Map, Marker, Menu, NavigationStack, Section, Text, VStack, ZStack,
  useEffect, useMemo, useObservable, useRef, useState, type VirtualNode,
} from "scripting"
import {
  coordinates, isRecentVehicleFix, parkingDirectionsURL, validFixTime, type Coordinates,
  type NavigationMap, type ParkingPosition,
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

function VehicleMap({ point, height, savedAt }: { point: Coordinates; height: number; savedAt: number }): VirtualNode {
  const { latitude, longitude } = point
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
    const saved = Storage.get<ParkingPosition & Partial<Coordinates>>(STORAGE_KEY)
    if (!saved || typeof saved.vin !== "string" || saved.source !== "vehicle") return null
    const now = Date.now()
    const savedAt = validFixTime(saved.savedAt, now)
    const wgs84 = coordinates(saved.wgs84?.latitude, saved.wgs84?.longitude)
      ?? coordinates(saved.latitude, saved.longitude)
    const gcj02 = coordinates(saved.gcj02?.latitude, saved.gcj02?.longitude)
    if (savedAt === undefined || (!wgs84 && !gcj02)) return null
    return { vin: saved.vin, source: "vehicle", savedAt, wgs84: wgs84 ?? undefined, gcj02: gcj02 ?? undefined,
      capturedAt: validFixTime(saved.capturedAt, now), accuracyMeters: saved.accuracyMeters }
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
  // 车机返回中国区坐标时，内嵌地图使用该点对齐高德底图。
  const mapPoint = position?.gcj02 ?? position?.wgs84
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
      if (previous?.vin === p.vin && previous.capturedAt !== undefined) {
        if (fix.capturedAt === undefined) throw new Error("车机未返回定位时间，已保留上次位置。")
        if (fix.capturedAt < previous.capturedAt) throw new Error("车机返回的位置较旧，已保留上次位置。")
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
    const url = parkingDirectionsURL(position, map)
    if (!url) return
    try {
      if (await Safari.openURL(url)) return
    } catch {
      // Opening a custom scheme can fail when the map app is unavailable.
    }
    const appName = NAVIGATION_MAPS.find(item => item.id === map)?.title
    await Dialog.alert({ title: `无法打开${appName}`, message: "请确认已安装该地图 App，或选择其他地图。" })
  }

  const emptyTitle = !p.vehicleReady ? "配对车辆后可读取位置" : pending ? "正在读取车辆位置…" : "尚未读取位置"
  const lastPositionText = position?.capturedAt
    ? `上次定位 · ${clock(position.capturedAt)}`
    : position ? "车机未提供定位时间" : null
  const status = error ?? (position?.accuracyMeters && position.accuracyMeters > 50
    ? `GPS 精度约 ${Math.round(position.accuracyMeters)} 米`
    : position?.capturedAt && !isRecentVehicleFix(position, position.savedAt)
      ? "车机返回的是历史位置"
      : null)
  const refreshTint = canRefresh ? { light: "#0068DB", dark: "#64AAFF" } : "secondaryLabel"
  const navigationTint = position ? "white" : "secondaryLabel"

  return <Section header={<Text>车辆位置</Text>}>
    <VStack alignment="leading" spacing={10} padding={{ vertical: 4 }}>
      <ZStack frame={{ maxWidth: "infinity", height: 172 }}>
        {position && mapPoint && mapAvailable
          ? <VehicleMap point={mapPoint} savedAt={position.savedAt} height={172} />
          : <MapPlaceholder height={172} title={position ? "此版本暂不支持内嵌地图" : emptyTitle} />}
        {position && mapPoint && mapAvailable
          ? <Button buttonStyle="plain" action={() => setPreview(true)} accessibilityLabel="打开车辆位置预览"
              sheet={{
                isPresented: preview,
                onChanged: setPreview,
                content: <NavigationStack presentationDetents={["large"]}>
                  <VStack spacing={14} padding={{ horizontal: 18, top: 6 }}
                    navigationTitle="车辆位置" navigationBarTitleDisplayMode="inline"
                    toolbar={{ cancellationAction: <Button title="关闭" action={() => setPreview(false)} /> }}
                  >
                    <VehicleMap point={mapPoint} savedAt={position.savedAt} height={340} />
                    {lastPositionText ? <Text font="caption" foregroundStyle="secondaryLabel">{lastPositionText}</Text> : null}
                  </VStack>
                </NavigationStack>,
              }}>
              <Text frame={{ maxWidth: "infinity", height: 172 }} contentShape="rect">{" "}</Text>
            </Button>
          : null}
      </ZStack>
      {lastPositionText ? <Text font="caption" foregroundStyle="secondaryLabel">{lastPositionText}</Text> : null}
      <HStack spacing={10}>
        <Button buttonStyle="plain" disabled={!canRefresh} action={() => { void refresh() }}>
          <HStack spacing={7} frame={{ maxWidth: "infinity", height: 44 }}
            background={{ light: "#EBF3FF", dark: "#203349" }} clipShape={MAP_CORNER}>
            <Image systemName="arrow.clockwise" font="subheadline" foregroundStyle={refreshTint} />
            <Text font="subheadline" fontWeight="semibold" foregroundStyle={refreshTint}>
              {pending ? "读取中…" : "刷新位置"}
            </Text>
          </HStack>
        </Button>
        <Menu disabled={!position} label={
          <HStack spacing={7} frame={{ maxWidth: "infinity", height: 44 }}
            background={position ? "#0068DB" : { light: "#F2F2F7", dark: "#2C2C2E" }} clipShape={MAP_CORNER}>
            <Image systemName="location.fill" font="subheadline" foregroundStyle={navigationTint} />
            <Text font="subheadline" fontWeight="semibold" foregroundStyle={navigationTint}>导航</Text>
            <Image systemName="chevron.down" font="caption2" foregroundStyle={navigationTint} />
          </HStack>
        }>
          {NAVIGATION_MAPS.map(map => <Button key={map.id} title={map.title}
            disabled={!position || !parkingDirectionsURL(position, map.id)}
            action={() => { void startNavigation(map.id) }} />)}
        </Menu>
      </HStack>
      {status ? <Text font="caption" foregroundStyle="secondaryLabel">{status}</Text> : null}
    </VStack>
  </Section>
}
