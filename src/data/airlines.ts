// ICAO airline designator → name and IATA code. Used to turn a callsign such
// as AUA123 into the marketed flight number OS 123 when no route lookup is
// available. The route lookup supplies airline data for everything else.
const A: Record<string, [name: string, iata?: string]> = {
  AUA: ["Austrian Airlines", "OS"], LDM: ["Lauda Europe"], DLH: ["Lufthansa", "LH"], CLH: ["Lufthansa CityLine", "LH"],
  DLA: ["Air Dolomiti", "EN"], EWG: ["Eurowings", "EW"], CFG: ["Condor", "DE"], TUI: ["TUIfly", "X3"], GEC: ["Lufthansa Cargo", "LH"],
  BOX: ["AeroLogic", "3S"], SWR: ["Swiss", "LX"], EDW: ["Edelweiss Air", "WK"], OAW: ["Helvetic Airways", "2L"],
  BAW: ["British Airways", "BA"], VIR: ["Virgin Atlantic", "VS"], EZY: ["easyJet", "U2"], EJU: ["easyJet Europe", "EC"],
  EZS: ["easyJet Switzerland", "DS"], TOM: ["TUI Airways", "BY"], EXS: ["Jet2", "LS"], RYR: ["Ryanair", "FR"],
  RUK: ["Ryanair UK", "RK"], EIN: ["Aer Lingus", "EI"], AFR: ["Air France", "AF"], KLM: ["KLM", "KL"], TRA: ["Transavia", "HV"],
  TVF: ["Transavia France", "TO"], BEL: ["Brussels Airlines", "SN"], IBE: ["Iberia", "IB"], VLG: ["Vueling", "VY"],
  AEA: ["Air Europa", "UX"], TAP: ["TAP Air Portugal", "TP"], ITY: ["ITA Airways", "AZ"], VOE: ["Volotea", "V7"],
  SAS: ["Scandinavian Airlines", "SK"], NAX: ["Norwegian", "DY"], NSZ: ["Norwegian Air Sweden", "D8"], FIN: ["Finnair", "AY"],
  ICE: ["Icelandair", "FI"], BTI: ["airBaltic", "BT"], LOT: ["LOT Polish Airlines", "LO"], CSA: ["Czech Airlines", "OK"],
  TVS: ["Smartwings", "QS"], WZZ: ["Wizz Air", "W6"], WMT: ["Wizz Air Malta", "W4"], WUK: ["Wizz Air UK", "W9"],
  CTN: ["Croatia Airlines", "OU"], ASL: ["Air Serbia", "JU"], ROT: ["TAROM", "RO"], AEE: ["Aegean Airlines", "A3"],
  CYP: ["Cyprus Airways", "CY"], THY: ["Turkish Airlines", "TK"], PGT: ["Pegasus Airlines", "PC"], SXS: ["SunExpress", "XQ"],
  ELY: ["El Al", "LY"], UAE: ["Emirates", "EK"], QTR: ["Qatar Airways", "QR"], ETD: ["Etihad Airways", "EY"],
  SVA: ["Saudia", "SV"], MSR: ["EgyptAir", "MS"], ETH: ["Ethiopian Airlines", "ET"], RAM: ["Royal Air Maroc", "AT"],
  SIA: ["Singapore Airlines", "SQ"], CPA: ["Cathay Pacific", "CX"], ANA: ["All Nippon Airways", "NH"], JAL: ["Japan Airlines", "JL"],
  KAL: ["Korean Air", "KE"], CCA: ["Air China", "CA"], CES: ["China Eastern", "MU"], CSN: ["China Southern", "CZ"],
  AIC: ["Air India", "AI"], QFA: ["Qantas", "QF"], AAL: ["American Airlines", "AA"], UAL: ["United Airlines", "UA"],
  DAL: ["Delta Air Lines", "DL"], ACA: ["Air Canada", "AC"], FDX: ["FedEx Express", "FX"], UPS: ["UPS Airlines", "5X"],
  CLX: ["Cargolux", "CV"], BCS: ["European Air Transport (DHL)", "QY"], DHK: ["DHL Air UK", "D0"], NJE: ["NetJets Europe"],
  RCH: ["US Air Force (Reach)"], GAF: ["Luftwaffe"], BAF: ["Belgische Luftstreitkräfte"], NATO: ["NATO"],
};

export interface AirlineInfo {
  icao: string;
  name: string;
  iata?: string;
}

export function airlineFromCallsign(callsign?: string): AirlineInfo | undefined {
  if (!callsign) return undefined;
  const m = /^([A-Z]{3})\d/.exec(callsign);
  if (!m) return undefined;
  const row = A[m[1]];
  return row ? { icao: m[1], name: row[0], iata: row[1] } : undefined;
}

/** AUA123 → "OS 123"; returns undefined when no IATA code is known. */
export function flightNumber(callsign?: string, iata?: string): string | undefined {
  const m = callsign ? /^[A-Z]{3}(\d+[A-Z]?)$/.exec(callsign) : null;
  const code = iata ?? airlineFromCallsign(callsign)?.iata;
  return m && code ? `${code} ${m[1]}` : undefined;
}
