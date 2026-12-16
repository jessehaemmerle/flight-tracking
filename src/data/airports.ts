export interface Airport {
  icao: string;
  iata: string;
  name: string;
  city: string;
  country: string; // ISO 3166-1 alpha-2
  lat: number;
  lon: number;
  elevFt: number;
}

// A compact set of major airports. It drives the demo traffic and the
// region shortcuts; real routes come with coordinates from the route lookup.
export const AIRPORTS: Airport[] = [
  { icao: "LOWW", iata: "VIE", name: "Flughafen Wien-Schwechat", city: "Wien", country: "AT", lat: 48.1103, lon: 16.5697, elevFt: 600 },
  { icao: "LOWS", iata: "SZG", name: "Salzburg Airport W. A. Mozart", city: "Salzburg", country: "AT", lat: 47.7933, lon: 13.0043, elevFt: 1411 },
  { icao: "LOWI", iata: "INN", name: "Flughafen Innsbruck", city: "Innsbruck", country: "AT", lat: 47.2602, lon: 11.3439, elevFt: 1906 },
  { icao: "LOWG", iata: "GRZ", name: "Flughafen Graz", city: "Graz", country: "AT", lat: 46.9911, lon: 15.4396, elevFt: 1115 },
  { icao: "LOWL", iata: "LNZ", name: "Flughafen Linz", city: "Linz", country: "AT", lat: 48.2332, lon: 14.1875, elevFt: 980 },
  { icao: "EDDF", iata: "FRA", name: "Flughafen Frankfurt am Main", city: "Frankfurt", country: "DE", lat: 50.0333, lon: 8.5706, elevFt: 364 },
  { icao: "EDDM", iata: "MUC", name: "Flughafen München", city: "München", country: "DE", lat: 48.3538, lon: 11.7861, elevFt: 1487 },
  { icao: "EDDB", iata: "BER", name: "Flughafen Berlin Brandenburg", city: "Berlin", country: "DE", lat: 52.3667, lon: 13.5033, elevFt: 157 },
  { icao: "EDDH", iata: "HAM", name: "Flughafen Hamburg", city: "Hamburg", country: "DE", lat: 53.6304, lon: 9.9882, elevFt: 53 },
  { icao: "EDDL", iata: "DUS", name: "Flughafen Düsseldorf", city: "Düsseldorf", country: "DE", lat: 51.2895, lon: 6.7668, elevFt: 147 },
  { icao: "EDDS", iata: "STR", name: "Flughafen Stuttgart", city: "Stuttgart", country: "DE", lat: 48.6899, lon: 9.222, elevFt: 1276 },
  { icao: "LSZH", iata: "ZRH", name: "Flughafen Zürich", city: "Zürich", country: "CH", lat: 47.4647, lon: 8.5492, elevFt: 1416 },
  { icao: "LSGG", iata: "GVA", name: "Flughafen Genf", city: "Genf", country: "CH", lat: 46.2381, lon: 6.1089, elevFt: 1411 },
  { icao: "EGLL", iata: "LHR", name: "London Heathrow", city: "London", country: "GB", lat: 51.47, lon: -0.4543, elevFt: 83 },
  { icao: "EGKK", iata: "LGW", name: "London Gatwick", city: "London", country: "GB", lat: 51.1481, lon: -0.1903, elevFt: 202 },
  { icao: "EGCC", iata: "MAN", name: "Manchester Airport", city: "Manchester", country: "GB", lat: 53.3537, lon: -2.275, elevFt: 257 },
  { icao: "EIDW", iata: "DUB", name: "Dublin Airport", city: "Dublin", country: "IE", lat: 53.4213, lon: -6.2701, elevFt: 242 },
  { icao: "LFPG", iata: "CDG", name: "Paris-Charles de Gaulle", city: "Paris", country: "FR", lat: 49.0097, lon: 2.5479, elevFt: 392 },
  { icao: "EHAM", iata: "AMS", name: "Amsterdam Schiphol", city: "Amsterdam", country: "NL", lat: 52.3105, lon: 4.7683, elevFt: -11 },
  { icao: "EBBR", iata: "BRU", name: "Brussels Airport", city: "Brüssel", country: "BE", lat: 50.901, lon: 4.4844, elevFt: 184 },
  { icao: "LEMD", iata: "MAD", name: "Madrid-Barajas", city: "Madrid", country: "ES", lat: 40.4719, lon: -3.5626, elevFt: 1998 },
  { icao: "LEBL", iata: "BCN", name: "Barcelona-El Prat", city: "Barcelona", country: "ES", lat: 41.2971, lon: 2.0785, elevFt: 12 },
  { icao: "LEPA", iata: "PMI", name: "Palma de Mallorca", city: "Palma", country: "ES", lat: 39.5517, lon: 2.7388, elevFt: 27 },
  { icao: "LPPT", iata: "LIS", name: "Lissabon Humberto Delgado", city: "Lissabon", country: "PT", lat: 38.7742, lon: -9.1342, elevFt: 374 },
  { icao: "LIRF", iata: "FCO", name: "Rom-Fiumicino", city: "Rom", country: "IT", lat: 41.8003, lon: 12.2389, elevFt: 15 },
  { icao: "LIMC", iata: "MXP", name: "Mailand-Malpensa", city: "Mailand", country: "IT", lat: 45.6306, lon: 8.7281, elevFt: 768 },
  { icao: "LIPZ", iata: "VCE", name: "Venedig Marco Polo", city: "Venedig", country: "IT", lat: 45.5053, lon: 12.3519, elevFt: 7 },
  { icao: "EKCH", iata: "CPH", name: "Kopenhagen-Kastrup", city: "Kopenhagen", country: "DK", lat: 55.618, lon: 12.656, elevFt: 17 },
  { icao: "ESSA", iata: "ARN", name: "Stockholm-Arlanda", city: "Stockholm", country: "SE", lat: 59.6519, lon: 17.9186, elevFt: 137 },
  { icao: "ENGM", iata: "OSL", name: "Oslo Gardermoen", city: "Oslo", country: "NO", lat: 60.1939, lon: 11.1004, elevFt: 681 },
  { icao: "EFHK", iata: "HEL", name: "Helsinki-Vantaa", city: "Helsinki", country: "FI", lat: 60.3172, lon: 24.9633, elevFt: 179 },
  { icao: "EPWA", iata: "WAW", name: "Warschau Chopin", city: "Warschau", country: "PL", lat: 52.1657, lon: 20.9671, elevFt: 362 },
  { icao: "LKPR", iata: "PRG", name: "Prag Václav Havel", city: "Prag", country: "CZ", lat: 50.1008, lon: 14.26, elevFt: 1247 },
  { icao: "LHBP", iata: "BUD", name: "Budapest Ferenc Liszt", city: "Budapest", country: "HU", lat: 47.4298, lon: 19.2611, elevFt: 495 },
  { icao: "LDZA", iata: "ZAG", name: "Zagreb Franjo Tuđman", city: "Zagreb", country: "HR", lat: 45.7429, lon: 16.0688, elevFt: 353 },
  { icao: "LYBE", iata: "BEG", name: "Belgrad Nikola Tesla", city: "Belgrad", country: "RS", lat: 44.8184, lon: 20.3091, elevFt: 335 },
  { icao: "LROP", iata: "OTP", name: "Bukarest Henri Coandă", city: "Bukarest", country: "RO", lat: 44.5711, lon: 26.085, elevFt: 314 },
  { icao: "LGAV", iata: "ATH", name: "Athen Eleftherios Venizelos", city: "Athen", country: "GR", lat: 37.9364, lon: 23.9445, elevFt: 308 },
  { icao: "LTFM", iata: "IST", name: "Istanbul Airport", city: "Istanbul", country: "TR", lat: 41.2753, lon: 28.7519, elevFt: 325 },
  { icao: "LCLK", iata: "LCA", name: "Larnaka", city: "Larnaka", country: "CY", lat: 34.8751, lon: 33.6249, elevFt: 8 },
  { icao: "OMDB", iata: "DXB", name: "Dubai International", city: "Dubai", country: "AE", lat: 25.2532, lon: 55.3657, elevFt: 62 },
  { icao: "OTHH", iata: "DOH", name: "Hamad International", city: "Doha", country: "QA", lat: 25.2731, lon: 51.6081, elevFt: 13 },
  { icao: "KJFK", iata: "JFK", name: "John F. Kennedy International", city: "New York", country: "US", lat: 40.6413, lon: -73.7781, elevFt: 13 },
];

export const airportByIcao = new Map(AIRPORTS.map((a) => [a.icao, a]));

/** Camera shortcuts shown in the search box when it is empty. */
export const REGIONS = [
  { name: "Wien", lat: 48.2, lon: 16.4 },
  { name: "Salzburg", lat: 47.8, lon: 13.04 },
  { name: "Innsbruck", lat: 47.26, lon: 11.39 },
  { name: "Frankfurt", lat: 50.03, lon: 8.57 },
  { name: "Zürich", lat: 47.46, lon: 8.55 },
  { name: "London", lat: 51.47, lon: -0.3 },
  { name: "Istanbul", lat: 41.2, lon: 28.8 },
  { name: "Dubai", lat: 25.25, lon: 55.36 },
  { name: "New York", lat: 40.7, lon: -73.9 },
  { name: "Los Angeles", lat: 33.94, lon: -118.4 },
  { name: "Tokio", lat: 35.6, lon: 139.9 },
  { name: "Singapur", lat: 1.36, lon: 103.99 },
];
