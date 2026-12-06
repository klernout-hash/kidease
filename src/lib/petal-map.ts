const TILE = 256;
const EARTH_CIRCUMFERENCE_M = 40_075_017;

export function petalMapTiles(input: {
  key: string | undefined;
  lat: number;
  lng: number;
  radiusM?: number | null;
  width: number;
  height: number;
  language: string;
}) {
  const { key, lat, lng, radiusM, width, height, language } = input;
  if (
    !key?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 85.05 ||
    Math.abs(lng) > 180 ||
    width <= 0 ||
    height <= 0
  )
    return null;
  const latitude = (lat * Math.PI) / 180;
  const metres = EARTH_CIRCUMFERENCE_M * Math.cos(latitude);
  const area = radiusM && radiusM > 0 ? radiusM : 0;
  const zoom = area
    ? Math.max(
        0,
        Math.min(
          15,
          Math.floor(Math.log2((metres * Math.min(width, height) * 0.38) / (TILE * area))),
        ),
      )
    : 15;
  const side = 2 ** zoom;
  const x = ((lng + 180) / 360) * side * TILE;
  const y = ((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2) * side * TILE;
  const left = x - width / 2;
  const top = y - height / 2;
  const tiles = [];
  for (
    let row = Math.max(0, Math.floor(top / TILE));
    row < Math.min(side, Math.ceil((top + height) / TILE));
    row++
  ) {
    for (let col = Math.floor(left / TILE); col < Math.ceil((left + width) / TILE); col++) {
      const params = new URLSearchParams({
        key: key.trim(),
        x: String(((col % side) + side) % side),
        y: String(row),
        z: String(zoom),
        language,
      });
      tiles.push({
        id: `${row}:${col}`,
        left: col * TILE - left,
        top: row * TILE - top,
        src: `https://mapapi.cloud.huawei.com/mapApi/v1/mapService/getTile?${params}`,
      });
    }
  }
  return { tiles, diameter: (2 * area * side * TILE) / metres };
}
