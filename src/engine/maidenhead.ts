export interface LatLon {
  lat: number;
  lon: number;
}

/**
 * Convert a 4- or 6-character Maidenhead grid locator (e.g. "CN87" or "CN87tq")
 * into center WGS84 latitude/longitude in decimal degrees.
 */
export function maidenheadToLatLon(grid: string): LatLon | null {
  const g = grid.trim().toUpperCase();
  if (!/^[A-R]{2}\d{2}([A-X]{2})?$/.test(g)) {
    return null;
  }

  let lon = (g.charCodeAt(0) - 65) * 20 - 180;
  let lat = (g.charCodeAt(1) - 65) * 10 - 90;

  lon += Number(g[2]) * 2;
  lat += Number(g[3]) * 1;

  if (g.length === 6) {
    lon += (g.charCodeAt(4) - 65) * (2 / 24) + 1 / 24;
    lat += (g.charCodeAt(5) - 65) * (1 / 24) + 0.5 / 24;
  } else {
    lon += 1;
    lat += 0.5;
  }

  return { lat, lon };
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371.0088;

export function computeBearingAndDistance(
  from: LatLon,
  to: LatLon,
): { bearingDeg: number; distanceKm: number; distanceMi: number } {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLat = (to.lat - from.lat) * DEG_TO_RAD;
  const dLon = (to.lon - from.lon) * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceKm = Math.round(EARTH_RADIUS_KM * c);
  const distanceMi = Math.round(distanceKm * 0.621371);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  let bearingDeg = Math.round((Math.atan2(y, x) * RAD_TO_DEG + 360) % 360);
  if (distanceKm === 0) bearingDeg = 0;

  return { bearingDeg, distanceKm, distanceMi };
}

export function gridToGridBearingDistance(
  myGrid: string,
  theirGrid: string,
): { bearingDeg: number; distanceKm: number; distanceMi: number } | null {
  const from = maidenheadToLatLon(myGrid);
  const to = maidenheadToLatLon(theirGrid);
  if (!from || !to) return null;
  return computeBearingAndDistance(from, to);
}
