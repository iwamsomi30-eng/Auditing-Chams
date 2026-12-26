// Station register rules, shared by the app (browser) and the server (Node), so both enforce the same thing.
(function (root) {
  const FUELS = ['Diesel', 'Petrol'];
  const text = (v, max = 80) => String(v ?? '').trim().slice(0, max);
  const key = (v) => text(v).toLowerCase();
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

  // Returns a clean copy with known fields only.
  function clean(s = {}) {
    const list = (v) => (Array.isArray(v) ? v.slice(0, 50) : []);
    return {
      id: text(s.id, 64), name: text(s.name), code: text(s.code, 30), region: text(s.region),
      district: text(s.district), manager: text(s.manager), phone: text(s.phone, 20),
      gimisUuid: text(s.gimisUuid, 64), lat: text(s.lat, 20), lng: text(s.lng, 20),
      active: s.active !== false,
      tanks: list(s.tanks).map((t) => ({
        id: text(t.id, 64), name: text(t.name, 30), fuel: text(t.fuel, 10),
        capacity: text(t.capacity, 12), active: t.active !== false,
      })),
      pumps: list(s.pumps).map((p) => ({
        id: text(p.id, 64), name: text(p.name, 30), tankId: text(p.tankId, 64),
        serial: text(p.serial, 40), wmaExpiry: text(p.wmaExpiry, 10), active: p.active !== false,
      })),
    };
  }

  // Returns the first problem found, or '' when the station is valid. `others` are the other registered stations.
  function validate(s, others = []) {
    if (!/^[\w-]{8,64}$/.test(s.id)) return 'Invalid station record.';
    if (!s.name) return 'Enter the station name.';
    if (s.name.includes(',')) return 'The station name cannot contain a comma.';
    if (!s.region) return 'Enter the region.';
    const other = others.filter((o) => o.id !== s.id);
    if (other.some((o) => key(o.name) === key(s.name))) return 'A station with this name already exists.';
    if (s.code && other.some((o) => key(o.code) === key(s.code))) return 'Another station uses this depot code.';
    if (!!s.lat !== !!s.lng) return 'Enter both latitude and longitude, or neither.';
    if (s.lat && !(+s.lat >= -12 && +s.lat <= 0 && +s.lng >= 29 && +s.lng <= 41)) return 'These coordinates are outside Tanzania.';

    const repeated = (rows, field) => new Set(rows.map((r) => key(r[field]))).size !== rows.length;
    if (repeated(s.tanks, 'id') || repeated(s.pumps, 'id') || [...s.tanks, ...s.pumps].some((r) => !r.id)) return 'Invalid tank or pump record.';
    if (repeated(s.tanks, 'name')) return 'Tank names must be different.';
    if (repeated(s.pumps, 'name')) return 'Pump names must be different.';
    for (const t of s.tanks) {
      if (!t.name) return 'Every tank needs a name.';
      if (!FUELS.includes(t.fuel)) return `${t.name}: choose the fuel type.`;
      if (!(+t.capacity > 0)) return `${t.name}: capacity must be above zero.`;
    }
    for (const p of s.pumps) {
      if (!p.name) return 'Every pump needs a name.';
      const tank = s.tanks.find((t) => t.id === p.tankId);
      if (!tank) return `${p.name}: choose the tank that feeds it.`;
      if (p.active && !tank.active) return `${p.name}: its tank is not in use.`;
      if (p.wmaExpiry && !isDate(p.wmaExpiry)) return `${p.name}: invalid WMA expiry date.`;
    }
    return '';
  }

  const rules = { FUELS, key, clean, validate };
  if (typeof module === 'object') module.exports = rules;
  else root.StationRules = rules;
})(this);
