/* Latitude and longitude as degrees and decimal minutes, plus the GPS read. */

/** 31.1408, 'lat' -> { deg: '31', min: '08.45', hemi: 'N' } */
export function toDegMin(value, axis) {
  const a = Math.abs(value);
  let deg = Math.floor(a);
  let min = Math.round((a - deg) * 6000) / 100;
  if (min >= 60) { deg += 1; min = 0; }
  const hemi = axis === 'lat' ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E');
  return { deg: String(deg), min: min.toFixed(2).padStart(5, '0'), hemi };
}

export function formatPosition(lat, lon) {
  const one = (v, axis) => { const p = toDegMin(v, axis); return `${p.deg}° ${p.min}' ${p.hemi}`; };
  return `${one(lat, 'lat')}, ${one(lon, 'lon')}`;
}

/** Typed boxes -> { value } (null when blank) or { error }. */
export function parseDegMin({ deg, min, hemi }, axis) {
  const name = axis === 'lat' ? 'Latitude' : 'Longitude';
  const d = deg.trim();
  const m = min.trim().replace(',', '.');
  if (!d && !m) return { value: null };
  if (!d || !m) return { error: `${name} needs both degrees and minutes.` };
  const limit = axis === 'lat' ? 90 : 180;
  if (!/^\d+$/.test(d) || Number(d) > limit) return { error: `${name} degrees must be a whole number from 0 to ${limit}.` };
  if (!/^\d*\.?\d+$|^\d+\.$/.test(m) || Number(m) >= 60) return { error: `${name} minutes must be less than 60.` };
  const v = Number(d) + Number(m) / 60;
  if (v > limit) return { error: `${name} can't be more than ${limit} degrees.` };
  return { value: Number((hemi === 'S' || hemi === 'W' ? -v : v).toFixed(6)) };
}

/** Always a fresh fix. maximumAge 0 means the phone may not hand back an old one. */
export function readGps() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This phone has no GPS available to the app.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({
        lat: p.coords.latitude, lon: p.coords.longitude,
        accuracy: Math.round(p.coords.accuracy), at: new Date().toISOString(),
      }),
      (e) => reject(new Error(e.code === 1
        ? 'Location is turned off for this app. Allow it in iPhone Settings, or type the position.'
        : 'No GPS fix. Move into the open and refresh, or type the position.')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 45000 },
    );
  });
}
