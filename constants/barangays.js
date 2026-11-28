// Official list of the 80 barangays of Cebu City (PSA PSGC), alphabetical.
export const CEBU_CITY_BARANGAYS = [
  'Adlaon', 'Agsungot', 'Apas', 'Babag', 'Bacayan', 'Banilad', 'Basak Pardo',
  'Basak San Nicolas', 'Binaliw', 'Bonbon', 'Budlaan', 'Buhisan', 'Bulacao',
  'Buot', 'Busay', 'Calamba', 'Cambinocot', 'Capitol Site', 'Carreta',
  'Cogon Pardo', 'Cogon Ramos', 'Day-as', 'Duljo Fatima', 'Ermita',
  'Guadalupe', 'Guba', 'Hipodromo', 'Inayawan', 'Kalubihan', 'Kalunasan',
  'Kamagayan', 'Kamputhaw', 'Kasambagan', 'Kinasang-an Pardo', 'Labangon',
  'Lahug', 'Lorega San Miguel', 'Lusaran', 'Luz', 'Mabini', 'Mabolo',
  'Malubog', 'Mambaling', 'Pahina Central', 'Pahina San Nicolas', 'Pamutan',
  'Pari-an', 'Paril', 'Pasil', 'Pit-os', 'Poblacion Pardo', 'Pulangbato',
  'Pung-ol Sibugay', 'Punta Princesa', 'Quiot Pardo', 'Sambag I',
  'Sambag II', 'San Antonio', 'San Jose', 'San Nicolas Proper', 'San Roque',
  'Santa Cruz', 'Santo Niño', 'Sapangdaku', 'Sawang Calero', 'Sinsin',
  'Sirao', 'Suba', 'Sudlon I', 'Sudlon II', 'T. Padilla', 'Tabunan',
  'Tagba-o', 'Talamban', 'Taptap', 'Tejero', 'Tinago', 'Tisa', 'To-ong',
  'Zapatera',
];

function normalize(s) {
  return s
    .toLowerCase()
    .replace(/^(barangay|brgy\.?)\s+/i, '')
    .replace(/[^a-z0-9ñ\s-]/gi, '')
    .trim();
}

// Best-effort match of a reverse-geocoded place name against the official
// list (e.g. from Location.reverseGeocodeAsync's district/subregion field).
// Returns the canonical barangay name, or null if nothing matches exactly.
export function matchBarangay(text) {
  if (!text) return null;
  const target = normalize(text);
  if (!target) return null;
  return CEBU_CITY_BARANGAYS.find((b) => normalize(b) === target) || null;
}
