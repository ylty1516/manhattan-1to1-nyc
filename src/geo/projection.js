/**
 * Exact WGS84 Geodetic <-> Local Tangent Plane (ENU) 1:1 Metric Projection
 * Origin: Empire State Building (40.7484405° N, 73.9856644° W)
 * Three.js Right-Handed Coordinate Convention (1.0 unit = 1.000 real meter):
 *   +X = True East (meters)
 *   +Y = Elevation above NAVD88 / Sea Level (meters)
 *   -Z = True North (meters)
 */

export const ORIGIN_LAT = 40.7484405;
export const ORIGIN_LON = -73.9856644;

const WGS84_A = 6378137.0;
const WGS84_F = 1.0 / 298.257223563;
const WGS84_E2 = 2.0 * WGS84_F - WGS84_F * WGS84_F;
const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;

const LAT0_RAD = ORIGIN_LAT * DEG2RAD;
const LON0_RAD = ORIGIN_LON * DEG2RAD;
const SIN_LAT0 = Math.sin(LAT0_RAD);
const COS_LAT0 = Math.cos(LAT0_RAD);
const SIN_LON0 = Math.sin(LON0_RAD);
const COS_LON0 = Math.cos(LON0_RAD);

const N0 = WGS84_A / Math.sqrt(1.0 - WGS84_E2 * SIN_LAT0 * SIN_LAT0);
const X0 = N0 * COS_LAT0 * COS_LON0;
const Y0 = N0 * COS_LAT0 * SIN_LON0;
const Z0 = N0 * (1.0 - WGS84_E2) * SIN_LAT0;

// Exact meridional & prime vertical scales at origin for fast inverse
const M0 = (WGS84_A * (1.0 - WGS84_E2)) / Math.pow(1.0 - WGS84_E2 * SIN_LAT0 * SIN_LAT0, 1.5);
export const METERS_PER_DEG_LAT = M0 * DEG2RAD;
export const METERS_PER_DEG_LON = N0 * COS_LAT0 * DEG2RAD;

/**
 * Convert WGS84 (lat, lon) degrees to exact 1:1 Three.js local meters { x, z }
 * (+X = East, -Z = North)
 */
export function latLonToLocal(lat, lon) {
  const phi = lat * DEG2RAD;
  const lam = lon * DEG2RAD;
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  const sinL = Math.sin(lam);
  const cosL = Math.cos(lam);

  const N = WGS84_A / Math.sqrt(1.0 - WGS84_E2 * sinP * sinP);
  const dx = N * cosP * cosL - X0;
  const dy = N * cosP * sinL - Y0;
  const dz = N * (1.0 - WGS84_E2) * sinP - Z0;

  const east = -SIN_LON0 * dx + COS_LON0 * dy;
  const north = -SIN_LAT0 * COS_LON0 * dx - SIN_LAT0 * SIN_LON0 * dy + COS_LAT0 * dz;
  return { x: east, z: -north };
}

/**
 * Convert local Three.js meters (x, z) back to WGS84 { lat, lon } degrees
 */
export function localToLatLon(x, z) {
  const east = x;
  const north = -z;
  // Convert ENU back to ECEF (h ≈ 0)
  const dx = -SIN_LON0 * east - SIN_LAT0 * COS_LON0 * north;
  const dy = COS_LON0 * east - SIN_LAT0 * SIN_LON0 * north;
  const dz = COS_LAT0 * north;

  const X = X0 + dx;
  const Y = Y0 + dy;
  const Z = Z0 + dz;

  const lon = Math.atan2(Y, X) * RAD2DEG;
  const p = Math.sqrt(X * X + Y * Y);
  let lat = Math.atan2(Z, p * (1.0 - WGS84_E2));
  for (let i = 0; i < 3; i++) {
    const sinP = Math.sin(lat);
    const N = WGS84_A / Math.sqrt(1.0 - WGS84_E2 * sinP * sinP);
    lat = Math.atan2(Z + WGS84_E2 * N * sinP, p);
  }
  return { lat: lat * RAD2DEG, lon };
}
