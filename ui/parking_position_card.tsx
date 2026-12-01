import {
  Button, HStack, Image, LazyVGrid, Map, Marker, NavigationStack, ProgressView, Section, Text, VStack, ZStack,
  type GridItem,
  useEffect, useMemo, useObservable, useRef, useState, type VirtualNode,
} from "scripting"
import {
  isRecentVehicleFix, loadParkingPosition, parkingDirectionsURL, parkingMapPoint, saveParkingPosition, type Coordinates,
  type NavigationMap, type ParkingPosition,
} from "../core/parking_position"
import { describeError } from "../core/errors"
import { getState, readVehiclePosition } from "./store"

const AUTO_REFRESH_INTERVAL_MS = 60_000
const DRIVE_REFRESH_INTERVAL_MS = 8_000
const DRIVE_FIX_MAX_AGE_MS = 20_000
const AUTO_REFRESH_CHECK_MS = 2_000
const MAP_CORNER = { type: "rect", cornerRadius: 16 } as const
const ACTION_CORNER = { type: "rect", cornerRadius: 12 } as const
const ACTION_COLUMNS: GridItem[] = [
  { size: { type: "flexible", min: 0 }, spacing: 12 },
  { size: { type: "flexible", min: 0 } },
]
const NAVIGATION_MAPS: { id: NavigationMap; title: string }[] = [
  { id: "amap", title: "高德地图" },
  { id: "apple", title: "Apple 地图" },
  { id: "baidu", title: "百度地图" },
]

function VehicleMap({ point, height, interactive = false }: { point: Coordinates; height: number; interactive?: boolean }): VirtualNode {
  const { latitude, longitude } = point
  const target = useMemo(() => MapCameraPosition.region({
    center: { latitude, longitude },
    span: { latitudeDelta: 0.003, longitudeDelta: 0.003 },
  }), [latitude, longitude])
  const camera = useObservable(target)
  useEffect(() => {
    if (!interactive || !camera.value.positionedByUser) camera.setValue(target)
  }, [target, interactive])

  return <Map
    cameraPosition={camera}
    frame={{ maxWidth: "infinity", height }}
    clipShape={MAP_CORNER}
    mapStyle={{ style: "standard", elevation: "flat", pointsOfInterest: "excludingAll" }}
  >
    <Marker title="车辆位置" coordinate={{ latitude, longitude }}
      systemImage="car.fill" tint="systemBlue" />
  </Map>
}

function positionTime(timestamp: number, now: number): string {
  const fix = new Date(timestamp)
  const today = new Date(now)
  const time = fix.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
  if (fix.toDateString() === today.toDateString()) return time
  const date = fix.toLocaleDateString("zh-CN", {
    year: fix.getFullYear() === today.getFullYear() ? undefined : "numeric",
    month: "long",
    day: "numeric",
  })
  return `${date} ${time}`
}

function LocationAction({ title, icon, onPress, disabled, primary, pending }: {
  title: string; icon: string; onPress: () => void; disabled: boolean; primary?: boolean; pending?: boolean
}): VirtualNode {
  const inactive = disabled && !pending
  const tint = inactive ? "secondaryLabel" : primary ? "white" : { light: "#0065D1", dark: "#8BBEFF" }
  const background = inactive
    ? { light: "#F2F2F7", dark: "#2C2C2E" }
    : primary ? { light: "#0673E8", dark: "#126DD6" } : { light: "#EDF3FF", dark: "#22354D" }
  return <Button buttonStyle="plain" action={onPress} disabled={disabled}
    accessibilityLabel={title} frame={{ maxWidth: "infinity" }}>
    <ZStack alignment="trailing" frame={{ maxWidth: "infinity", minHeight: 44 }}
      background={background} clipShape={ACTION_CORNER} contentShape="rect">
      <HStack spacing={8} frame={{ maxWidth: "infinity" }} padding={{ horizontal: primary ? 28 : 8 }}>
        {pending
          ? <ProgressView progressViewStyle="circular" controlSize="small" />
          : <Image systemName={icon} font="subheadline" foregroundStyle={tint} />}
        <Text font="subheadline" fontWeight="semibold" foregroundStyle={tint} lineLimit={1} minScaleFactor={0.8}>
          {title}
        </Text>
      </HStack>
      {primary
        ? <Image systemName="chevron.down" font="caption2" fontWeight="semibold"
            foregroundStyle={tint} padding={{ trailing: 14 }} />
        : null}
    </ZStack>
  </Button>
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

export function ParkingPositionCard(p: {
  vin: string
  vehicleReady: boolean
  vehicleBusy: boolean
  automaticReady: boolean
  driving: boolean
  foreground: boolean
  isActive: () => boolean
}): VirtualNode {
  const [saved, setSaved] = useState<ParkingPosition | null>(null)
  const [preview, setPreview] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reading = useRef<Promise<void> | null>(null)
  const lastReadAt = useRef(-Infinity)
  useEffect(() => {
    lastReadAt.current = -Infinity
    setError(null)
  }, [p.vin])
  useEffect(() => {
    if (p.foreground) setSaved(loadParkingPosition(p.vin))
  }, [p.vin, p.foreground])
  const position = saved?.vin === p.vin ? saved : null
  const mapPoint = position ? parkingMapPoint(position) : undefined
  const mapAvailable = typeof MapCameraPosition !== "undefined" && !!Map && !!Marker && !!useObservable
  const canRefresh = p.vehicleReady && !p.vehicleBusy && !pending

  function refresh(automatic = false): Promise<void> {
    if (reading.current) return reading.current
    if (!automatic && !canRefresh) return Promise.resolve()
    const operation = readPosition(automatic)
    reading.current = operation
    return operation
  }

  async function readPosition(automatic: boolean): Promise<void> {
    lastReadAt.current = Date.now()
    if (!automatic) {
      setPending(true)
      setError(null)
    }
    try {
      const fix = await readVehiclePosition(p.vin, automatic, p.driving ? DRIVE_FIX_MAX_AGE_MS : undefined)
      if (getState().config.vin !== p.vin) throw new Error("车辆已切换，请重新读取。")
      setSaved(saveParkingPosition(p.vin, fix))
      setError(null)
    } catch (cause) {
      if (!automatic) setError(describeError(cause))
    } finally {
      reading.current = null
      if (!automatic) setPending(false)
    }
  }

  useEffect(() => {
    if (!p.automaticReady) return
    const interval = p.driving ? DRIVE_REFRESH_INTERVAL_MS : AUTO_REFRESH_INTERVAL_MS
    const check = (): void => {
      if (!p.isActive() || Date.now() - lastReadAt.current < interval || reading.current) return
      const s = getState()
      if (s.busy || s.carLoading || s.config.vin !== p.vin) return
      void refresh(true)
    }
    check()
    const timer = setInterval(check, AUTO_REFRESH_CHECK_MS)
    return () => clearInterval(timer)
  }, [p.vin, p.automaticReady, p.driving])

  async function chooseNavigation(): Promise<void> {
    if (!position || getState().config.vin !== p.vin) return
    const index = await Dialog.actionSheet({
      title: "选择导航地图", actions: NAVIGATION_MAPS.map(({ title }) => ({ label: title })),
    })
    const selected = index === null ? undefined : NAVIGATION_MAPS[index]
    if (!selected || getState().config.vin !== p.vin) return
    const current = loadParkingPosition(p.vin) ?? position
    const s = getState()
    if (reading.current) await reading.current
    else if (p.automaticReady && !s.busy && !s.carLoading &&
        !isRecentVehicleFix(current, Date.now(), p.driving ? DRIVE_REFRESH_INTERVAL_MS : AUTO_REFRESH_INTERVAL_MS)) {
      await refresh(true)
    }
    if (getState().config.vin !== p.vin) return
    const latest = loadParkingPosition(p.vin) ?? current
    setSaved(latest)
    const url = parkingDirectionsURL(latest, selected.id)
    if (!url) return
    try {
      if (await Safari.openURL(url)) return
    } catch {
      // Opening a custom scheme can fail when the map app is unavailable.
    }
    await Dialog.alert({ title: `无法打开${selected.title}`, message: "请确认已安装该地图 App，或选择其他地图。" })
  }

  const emptyTitle = !p.vehicleReady ? "配对车辆后可读取位置" : pending ? "正在读取车辆位置…" : "尚未读取位置"
  const placeholderTitle = !position ? emptyTitle
    : !mapAvailable ? "此版本暂不支持内嵌地图"
    : "缺少预览坐标，可使用导航"
  const now = Date.now()
  const timeSummary = position?.capturedAt
    ? `${isRecentVehicleFix(position, now, p.driving ? DRIVE_FIX_MAX_AGE_MS : undefined) ? "车机定位" : "历史位置"}  ${positionTime(position.capturedAt, now)}`
    : position ? "定位时间未知" : null
  const accuracy = position?.accuracyMeters
  const locationSummary = accuracy && accuracy > 50
    ? `${timeSummary} · 精度约 ${Math.round(accuracy)} 米`
    : timeSummary

  return <Section header={<Text>车辆位置</Text>}>
    <VStack alignment="leading" spacing={10} frame={{ maxWidth: "infinity" }} padding={{ vertical: 4 }}>
      <ZStack frame={{ maxWidth: "infinity", height: 172 }}>
        {mapPoint && mapAvailable
          ? <VehicleMap point={mapPoint} height={172} />
          : <MapPlaceholder height={172} title={placeholderTitle} />}
        {mapPoint && mapAvailable
          ? <Button buttonStyle="plain" action={() => setPreview(true)} accessibilityLabel="打开车辆位置预览"
              sheet={{
                isPresented: preview,
                onChanged: setPreview,
                content: <NavigationStack presentationDetents={["large"]}>
                  <VStack spacing={14} padding={{ horizontal: 18, top: 6 }}
                    navigationTitle="车辆位置" navigationBarTitleDisplayMode="inline"
                    toolbar={{ cancellationAction: <Button title="关闭" action={() => setPreview(false)} /> }}
                  >
                    <VehicleMap point={mapPoint} height={340} interactive />
                    {locationSummary ? <Text font="caption" foregroundStyle="secondaryLabel">{locationSummary}</Text> : null}
                  </VStack>
                </NavigationStack>,
              }}>
              <Text frame={{ maxWidth: "infinity", height: 172 }} contentShape="rect">{" "}</Text>
            </Button>
          : null}
      </ZStack>
      {locationSummary ? <Text font="caption" foregroundStyle="secondaryLabel">{locationSummary}</Text> : null}
      <LazyVGrid columns={ACTION_COLUMNS} frame={{ maxWidth: "infinity" }}>
        <LocationAction title={pending ? "刷新中" : "刷新位置"} icon="arrow.clockwise"
          disabled={!canRefresh} pending={pending} onPress={() => { void refresh() }} />
        <LocationAction title="导航" icon="location.fill" primary disabled={!position}
          onPress={() => { void chooseNavigation() }} />
      </LazyVGrid>
      {error ? <Text font="caption" foregroundStyle="secondaryLabel">{error}</Text> : null}
    </VStack>
  </Section>
}
