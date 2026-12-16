// ICAO type designators (ICAO Doc 8643) with the figures people look up most.
// Dimensions and performance are typical manufacturer values, rounded; real
// airframes differ by variant, cabin layout and engine option.

export type Shape =
  | "narrow" | "wide" | "quad" | "rearjet" | "tprop" | "light"
  | "heli" | "glider" | "fighter" | "balloon" | "vehicle" | "generic";

export type EngineKind = "J" | "T" | "P" | "E";
export type Wake = "L" | "M" | "H" | "J";

export interface TypeSpecs {
  len?: number; // m
  span?: number; // m
  seats?: string;
  rangeKm?: number;
  mtowT?: number;
  ff?: number; // first flight
  eng?: string; // engine models
  cruiseMach?: number;
}

export interface TypeInfo {
  code: string;
  name: string;
  mfr: string;
  shape: Shape;
  engines: number;
  engineKind: EngineKind;
  wake: Wake;
  specs?: TypeSpecs;
}

type Row = [name: string, mfr: string, shape: Shape, engines: number, kind: EngineKind, wake: Wake, specs?: TypeSpecs];

const T: Record<string, Row> = {
  // Airbus single aisle
  A318: ["Airbus A318", "Airbus", "narrow", 2, "J", "M", { len: 31.44, span: 34.1, seats: "107–132", rangeKm: 5750, mtowT: 68, ff: 2002, eng: "CFM56-5B oder PW6000", cruiseMach: 0.78 }],
  A319: ["Airbus A319", "Airbus", "narrow", 2, "J", "M", { len: 33.84, span: 34.1, seats: "124–156", rangeKm: 6950, mtowT: 75.5, ff: 1995, eng: "CFM56-5B oder IAE V2500", cruiseMach: 0.78 }],
  A320: ["Airbus A320", "Airbus", "narrow", 2, "J", "M", { len: 37.57, span: 34.1, seats: "150–180", rangeKm: 6150, mtowT: 78, ff: 1987, eng: "CFM56-5B oder IAE V2500", cruiseMach: 0.78 }],
  A321: ["Airbus A321", "Airbus", "narrow", 2, "J", "M", { len: 44.51, span: 34.1, seats: "185–220", rangeKm: 5950, mtowT: 93.5, ff: 1993, eng: "CFM56-5B oder IAE V2500", cruiseMach: 0.78 }],
  A19N: ["Airbus A319neo", "Airbus", "narrow", 2, "J", "M", { len: 33.84, span: 35.8, seats: "120–160", rangeKm: 6850, mtowT: 75.5, ff: 2017, eng: "CFM LEAP-1A oder PW1100G", cruiseMach: 0.78 }],
  A20N: ["Airbus A320neo", "Airbus", "narrow", 2, "J", "M", { len: 37.57, span: 35.8, seats: "150–194", rangeKm: 6300, mtowT: 79, ff: 2014, eng: "CFM LEAP-1A oder PW1100G", cruiseMach: 0.78 }],
  A21N: ["Airbus A321neo", "Airbus", "narrow", 2, "J", "M", { len: 44.51, span: 35.8, seats: "180–244", rangeKm: 7400, mtowT: 97, ff: 2016, eng: "CFM LEAP-1A oder PW1100G", cruiseMach: 0.78 }],
  BCS1: ["Airbus A220-100", "Airbus (Bombardier)", "narrow", 2, "J", "M", { len: 35.0, span: 35.1, seats: "100–135", rangeKm: 6390, mtowT: 63.1, ff: 2013, eng: "Pratt & Whitney PW1500G", cruiseMach: 0.78 }],
  BCS3: ["Airbus A220-300", "Airbus (Bombardier)", "narrow", 2, "J", "M", { len: 38.7, span: 35.1, seats: "120–160", rangeKm: 6300, mtowT: 70.9, ff: 2015, eng: "Pratt & Whitney PW1500G", cruiseMach: 0.78 }],
  // Airbus wide body
  A306: ["Airbus A300-600", "Airbus", "wide", 2, "J", "H", { len: 54.08, span: 44.84, seats: "247–285", rangeKm: 7500, mtowT: 171.7, ff: 1983, eng: "GE CF6-80C2 oder PW4000", cruiseMach: 0.78 }],
  A310: ["Airbus A310", "Airbus", "wide", 2, "J", "H", { len: 46.66, span: 43.9, seats: "220–240", rangeKm: 9600, mtowT: 164, ff: 1982, eng: "GE CF6-80C2 oder PW4000", cruiseMach: 0.8 }],
  A332: ["Airbus A330-200", "Airbus", "wide", 2, "J", "H", { len: 58.82, span: 60.3, seats: "220–300", rangeKm: 13450, mtowT: 242, ff: 1997, eng: "GE CF6-80E1, PW4000 oder RR Trent 700", cruiseMach: 0.82 }],
  A333: ["Airbus A330-300", "Airbus", "wide", 2, "J", "H", { len: 63.66, span: 60.3, seats: "250–300", rangeKm: 11750, mtowT: 242, ff: 1992, eng: "GE CF6-80E1, PW4000 oder RR Trent 700", cruiseMach: 0.82 }],
  A338: ["Airbus A330-800", "Airbus", "wide", 2, "J", "H", { len: 58.82, span: 64.0, seats: "220–260", rangeKm: 15090, mtowT: 251, ff: 2018, eng: "Rolls-Royce Trent 7000", cruiseMach: 0.82 }],
  A339: ["Airbus A330-900", "Airbus", "wide", 2, "J", "H", { len: 63.66, span: 64.0, seats: "260–300", rangeKm: 13330, mtowT: 251, ff: 2017, eng: "Rolls-Royce Trent 7000", cruiseMach: 0.82 }],
  A343: ["Airbus A340-300", "Airbus", "quad", 4, "J", "H", { len: 63.69, span: 60.3, seats: "250–295", rangeKm: 13500, mtowT: 276, ff: 1992, eng: "CFM56-5C", cruiseMach: 0.82 }],
  A346: ["Airbus A340-600", "Airbus", "quad", 4, "J", "H", { len: 75.36, span: 63.45, seats: "320–380", rangeKm: 14450, mtowT: 380, ff: 2001, eng: "Rolls-Royce Trent 500", cruiseMach: 0.83 }],
  A359: ["Airbus A350-900", "Airbus", "wide", 2, "J", "H", { len: 66.8, span: 64.75, seats: "300–350", rangeKm: 15000, mtowT: 283, ff: 2013, eng: "Rolls-Royce Trent XWB-84", cruiseMach: 0.85 }],
  A35K: ["Airbus A350-1000", "Airbus", "wide", 2, "J", "H", { len: 73.79, span: 64.75, seats: "350–410", rangeKm: 16100, mtowT: 322, ff: 2016, eng: "Rolls-Royce Trent XWB-97", cruiseMach: 0.85 }],
  A388: ["Airbus A380-800", "Airbus", "quad", 4, "J", "J", { len: 72.72, span: 79.75, seats: "500–615", rangeKm: 15000, mtowT: 575, ff: 2005, eng: "RR Trent 900 oder Engine Alliance GP7200", cruiseMach: 0.85 }],
  A400: ["Airbus A400M Atlas", "Airbus", "tprop", 4, "T", "H", { len: 45.1, span: 42.4, mtowT: 141, ff: 2009, eng: "Europrop TP400-D6" }],
  A3ST: ["Airbus Beluga", "Airbus", "wide", 2, "J", "H", { len: 56.15, span: 44.84, mtowT: 155, ff: 1994, eng: "GE CF6-80C2" }],
  // Boeing
  B712: ["Boeing 717-200", "Boeing", "rearjet", 2, "J", "M", { len: 37.8, span: 28.4, seats: "106–117", rangeKm: 3815, mtowT: 54.9, ff: 1998, eng: "Rolls-Royce BR715" }],
  B733: ["Boeing 737-300", "Boeing", "narrow", 2, "J", "M", { len: 33.4, span: 28.9, seats: "126–149", rangeKm: 4200, mtowT: 63, ff: 1984, eng: "CFM56-3" }],
  B734: ["Boeing 737-400", "Boeing", "narrow", 2, "J", "M", { len: 36.4, span: 28.9, seats: "147–168", rangeKm: 4200, mtowT: 68, ff: 1988, eng: "CFM56-3" }],
  B735: ["Boeing 737-500", "Boeing", "narrow", 2, "J", "M", { len: 31.0, span: 28.9, seats: "110–132", rangeKm: 4400, mtowT: 60.6, ff: 1989, eng: "CFM56-3" }],
  B736: ["Boeing 737-600", "Boeing", "narrow", 2, "J", "M", { len: 31.2, span: 34.3, seats: "108–130", rangeKm: 5650, mtowT: 65.5, ff: 1998, eng: "CFM56-7B" }],
  B737: ["Boeing 737-700", "Boeing", "narrow", 2, "J", "M", { len: 33.6, span: 35.8, seats: "126–149", rangeKm: 6370, mtowT: 70, ff: 1997, eng: "CFM56-7B", cruiseMach: 0.785 }],
  B738: ["Boeing 737-800", "Boeing", "narrow", 2, "J", "M", { len: 39.5, span: 35.8, seats: "162–189", rangeKm: 5765, mtowT: 79, ff: 1997, eng: "CFM56-7B", cruiseMach: 0.785 }],
  B739: ["Boeing 737-900", "Boeing", "narrow", 2, "J", "M", { len: 42.1, span: 35.8, seats: "177–220", rangeKm: 5925, mtowT: 85, ff: 2000, eng: "CFM56-7B", cruiseMach: 0.785 }],
  B37M: ["Boeing 737 MAX 7", "Boeing", "narrow", 2, "J", "M", { len: 35.56, span: 35.9, seats: "138–172", rangeKm: 7130, mtowT: 80.3, ff: 2018, eng: "CFM LEAP-1B", cruiseMach: 0.79 }],
  B38M: ["Boeing 737 MAX 8", "Boeing", "narrow", 2, "J", "M", { len: 39.52, span: 35.9, seats: "162–210", rangeKm: 6570, mtowT: 82.6, ff: 2016, eng: "CFM LEAP-1B", cruiseMach: 0.79 }],
  B39M: ["Boeing 737 MAX 9", "Boeing", "narrow", 2, "J", "M", { len: 42.16, span: 35.9, seats: "178–220", rangeKm: 6570, mtowT: 88.3, ff: 2017, eng: "CFM LEAP-1B", cruiseMach: 0.79 }],
  B3XM: ["Boeing 737 MAX 10", "Boeing", "narrow", 2, "J", "M", { len: 43.8, span: 35.9, seats: "188–230", rangeKm: 6110, mtowT: 89.8, ff: 2021, eng: "CFM LEAP-1B", cruiseMach: 0.79 }],
  B752: ["Boeing 757-200", "Boeing", "narrow", 2, "J", "M", { len: 47.3, span: 38.05, seats: "200–239", rangeKm: 7250, mtowT: 115.7, ff: 1982, eng: "RR RB211-535 oder PW2000", cruiseMach: 0.8 }],
  B753: ["Boeing 757-300", "Boeing", "narrow", 2, "J", "M", { len: 54.4, span: 38.05, seats: "243–280", rangeKm: 6295, mtowT: 123.6, ff: 1998, eng: "RR RB211-535 oder PW2000", cruiseMach: 0.8 }],
  B762: ["Boeing 767-200", "Boeing", "wide", 2, "J", "H", { len: 48.5, span: 47.6, seats: "181–224", rangeKm: 7200, mtowT: 179, ff: 1981, eng: "GE CF6-80 oder PW4000", cruiseMach: 0.8 }],
  B763: ["Boeing 767-300ER", "Boeing", "wide", 2, "J", "H", { len: 54.9, span: 47.6, seats: "218–269", rangeKm: 11070, mtowT: 186.9, ff: 1986, eng: "GE CF6-80C2, PW4000 oder RR RB211", cruiseMach: 0.8 }],
  B764: ["Boeing 767-400ER", "Boeing", "wide", 2, "J", "H", { len: 61.4, span: 51.9, seats: "245–304", rangeKm: 10415, mtowT: 204, ff: 1999, eng: "GE CF6-80C2", cruiseMach: 0.8 }],
  B772: ["Boeing 777-200ER", "Boeing", "wide", 2, "J", "H", { len: 63.7, span: 60.9, seats: "300–400", rangeKm: 13080, mtowT: 297.6, ff: 1994, eng: "GE90, PW4000 oder RR Trent 800", cruiseMach: 0.84 }],
  B77L: ["Boeing 777-200LR / 777F", "Boeing", "wide", 2, "J", "H", { len: 63.7, span: 64.8, seats: "301–317", rangeKm: 15840, mtowT: 347.8, ff: 2005, eng: "GE90-110B / -115B", cruiseMach: 0.84 }],
  B773: ["Boeing 777-300", "Boeing", "wide", 2, "J", "H", { len: 73.9, span: 60.9, seats: "368–550", rangeKm: 11165, mtowT: 299.4, ff: 1997, eng: "PW4000 oder RR Trent 800", cruiseMach: 0.84 }],
  B77W: ["Boeing 777-300ER", "Boeing", "wide", 2, "J", "H", { len: 73.9, span: 64.8, seats: "350–400", rangeKm: 13650, mtowT: 351.5, ff: 2003, eng: "GE90-115B", cruiseMach: 0.84 }],
  B779: ["Boeing 777-9", "Boeing", "wide", 2, "J", "H", { len: 76.72, span: 71.75, seats: "400–426", rangeKm: 13500, mtowT: 351.5, ff: 2020, eng: "GE9X", cruiseMach: 0.84 }],
  B788: ["Boeing 787-8 Dreamliner", "Boeing", "wide", 2, "J", "H", { len: 56.7, span: 60.1, seats: "242–248", rangeKm: 13530, mtowT: 228, ff: 2009, eng: "GEnx-1B oder RR Trent 1000", cruiseMach: 0.85 }],
  B789: ["Boeing 787-9 Dreamliner", "Boeing", "wide", 2, "J", "H", { len: 62.8, span: 60.1, seats: "280–296", rangeKm: 14010, mtowT: 254, ff: 2013, eng: "GEnx-1B oder RR Trent 1000", cruiseMach: 0.85 }],
  B78X: ["Boeing 787-10 Dreamliner", "Boeing", "wide", 2, "J", "H", { len: 68.3, span: 60.1, seats: "318–336", rangeKm: 11730, mtowT: 254, ff: 2017, eng: "GEnx-1B oder RR Trent 1000", cruiseMach: 0.85 }],
  B744: ["Boeing 747-400", "Boeing", "quad", 4, "J", "H", { len: 70.6, span: 64.4, seats: "416–524", rangeKm: 13450, mtowT: 396.9, ff: 1988, eng: "GE CF6-80C2, PW4056 oder RR RB211-524", cruiseMach: 0.85 }],
  B748: ["Boeing 747-8", "Boeing", "quad", 4, "J", "H", { len: 76.3, span: 68.4, seats: "410–467", rangeKm: 14320, mtowT: 447.7, ff: 2010, eng: "GEnx-2B67", cruiseMach: 0.855 }],
  MD11: ["McDonnell Douglas MD-11", "McDonnell Douglas", "wide", 3, "J", "H", { len: 61.6, span: 51.97, seats: "293–410", rangeKm: 12455, mtowT: 286, ff: 1990, eng: "GE CF6-80C2 oder PW4460" }],
  DC10: ["McDonnell Douglas DC-10", "McDonnell Douglas", "wide", 3, "J", "H"],
  MD82: ["McDonnell Douglas MD-82", "McDonnell Douglas", "rearjet", 2, "J", "M"],
  MD83: ["McDonnell Douglas MD-83", "McDonnell Douglas", "rearjet", 2, "J", "M"],
  MD88: ["McDonnell Douglas MD-88", "McDonnell Douglas", "rearjet", 2, "J", "M"],
  C17: ["Boeing C-17 Globemaster III", "Boeing", "quad", 4, "J", "H", { len: 53.0, span: 51.75, mtowT: 265.4, ff: 1991, eng: "Pratt & Whitney F117" }],
  K35R: ["Boeing KC-135 Stratotanker", "Boeing", "quad", 4, "J", "H"],
  E3TF: ["Boeing E-3 Sentry (AWACS)", "Boeing", "quad", 4, "J", "H"],
  P8: ["Boeing P-8 Poseidon", "Boeing", "narrow", 2, "J", "M"],
  // Embraer
  E170: ["Embraer E170", "Embraer", "narrow", 2, "J", "M", { len: 29.9, span: 26.0, seats: "70–78", rangeKm: 3900, mtowT: 38.6, ff: 2002, eng: "GE CF34-8E", cruiseMach: 0.78 }],
  E75L: ["Embraer E175", "Embraer", "narrow", 2, "J", "M", { len: 31.68, span: 26.0, seats: "76–88", rangeKm: 4070, mtowT: 40.4, ff: 2003, eng: "GE CF34-8E", cruiseMach: 0.78 }],
  E75S: ["Embraer E175", "Embraer", "narrow", 2, "J", "M", { len: 31.68, span: 26.0, seats: "76–88", rangeKm: 4070, mtowT: 40.4, ff: 2003, eng: "GE CF34-8E", cruiseMach: 0.78 }],
  E190: ["Embraer E190", "Embraer", "narrow", 2, "J", "M", { len: 36.24, span: 28.72, seats: "96–114", rangeKm: 4500, mtowT: 51.8, ff: 2004, eng: "GE CF34-10E", cruiseMach: 0.78 }],
  E195: ["Embraer E195", "Embraer", "narrow", 2, "J", "M", { len: 38.65, span: 28.72, seats: "100–124", rangeKm: 4260, mtowT: 52.3, ff: 2004, eng: "GE CF34-10E", cruiseMach: 0.78 }],
  E290: ["Embraer E190-E2", "Embraer", "narrow", 2, "J", "M", { len: 36.25, span: 33.72, seats: "97–114", rangeKm: 5300, mtowT: 56.4, ff: 2016, eng: "Pratt & Whitney PW1900G", cruiseMach: 0.78 }],
  E295: ["Embraer E195-E2", "Embraer", "narrow", 2, "J", "M", { len: 41.5, span: 35.12, seats: "120–146", rangeKm: 4800, mtowT: 62.5, ff: 2017, eng: "Pratt & Whitney PW1900G", cruiseMach: 0.78 }],
  E135: ["Embraer ERJ 135", "Embraer", "rearjet", 2, "J", "M"],
  E145: ["Embraer ERJ 145", "Embraer", "rearjet", 2, "J", "M", { len: 29.87, span: 20.04, seats: "50", rangeKm: 2870, mtowT: 22, ff: 1995, eng: "Rolls-Royce AE 3007" }],
  E50P: ["Embraer Phenom 100", "Embraer", "rearjet", 2, "J", "L", { len: 12.82, span: 12.3, seats: "4–6", ff: 2007, eng: "Pratt & Whitney Canada PW617F" }],
  E55P: ["Embraer Phenom 300", "Embraer", "rearjet", 2, "J", "M", { len: 15.9, span: 16.2, seats: "6–10", rangeKm: 3650, mtowT: 8.15, ff: 2008, eng: "Pratt & Whitney Canada PW535E" }],
  E35L: ["Embraer Legacy 600/650", "Embraer", "rearjet", 2, "J", "M"],
  E545: ["Embraer Legacy 450 / Praetor 500", "Embraer", "rearjet", 2, "J", "M"],
  E550: ["Embraer Legacy 500 / Praetor 600", "Embraer", "rearjet", 2, "J", "M"],
  // Regional
  CRJ2: ["Bombardier CRJ200", "Bombardier", "rearjet", 2, "J", "M", { len: 26.77, span: 21.21, seats: "50", rangeKm: 3045, mtowT: 24, ff: 1991, eng: "GE CF34-3B1" }],
  CRJ7: ["Bombardier CRJ700", "Bombardier", "rearjet", 2, "J", "M", { len: 32.51, span: 23.24, seats: "66–78", rangeKm: 2650, mtowT: 34, ff: 1999, eng: "GE CF34-8C" }],
  CRJ9: ["Bombardier CRJ900", "Bombardier", "rearjet", 2, "J", "M", { len: 36.2, span: 24.85, seats: "76–90", rangeKm: 2950, mtowT: 38.3, ff: 2001, eng: "GE CF34-8C5" }],
  CRJX: ["Bombardier CRJ1000", "Bombardier", "rearjet", 2, "J", "M", { len: 39.1, span: 26.2, seats: "97–104", rangeKm: 3000, mtowT: 41.6, ff: 2009, eng: "GE CF34-8C5A1" }],
  DH8A: ["De Havilland Canada Dash 8-100", "De Havilland Canada", "tprop", 2, "T", "M"],
  DH8B: ["De Havilland Canada Dash 8-200", "De Havilland Canada", "tprop", 2, "T", "M"],
  DH8C: ["De Havilland Canada Dash 8-300", "De Havilland Canada", "tprop", 2, "T", "M"],
  DH8D: ["De Havilland Canada Dash 8-400", "De Havilland Canada", "tprop", 2, "T", "M", { len: 32.81, span: 28.42, seats: "68–90", rangeKm: 2040, mtowT: 29.6, ff: 1998, eng: "Pratt & Whitney Canada PW150A" }],
  DHC6: ["De Havilland Canada DHC-6 Twin Otter", "De Havilland Canada", "tprop", 2, "T", "L", { len: 15.8, span: 19.8, seats: "19", ff: 1965, eng: "Pratt & Whitney Canada PT6A" }],
  AT43: ["ATR 42-300", "ATR", "tprop", 2, "T", "M"],
  AT45: ["ATR 42-500", "ATR", "tprop", 2, "T", "M", { len: 22.67, span: 24.57, seats: "40–52", rangeKm: 1326, mtowT: 18.6, ff: 1984, eng: "Pratt & Whitney Canada PW127" }],
  AT46: ["ATR 42-600", "ATR", "tprop", 2, "T", "M", { len: 22.67, span: 24.57, seats: "40–52", rangeKm: 1326, mtowT: 18.6, ff: 1984, eng: "Pratt & Whitney Canada PW127M" }],
  AT72: ["ATR 72-200", "ATR", "tprop", 2, "T", "M"],
  AT75: ["ATR 72-500", "ATR", "tprop", 2, "T", "M", { len: 27.17, span: 27.05, seats: "68–78", rangeKm: 1528, mtowT: 22.8, ff: 1988, eng: "Pratt & Whitney Canada PW127F" }],
  AT76: ["ATR 72-600", "ATR", "tprop", 2, "T", "M", { len: 27.17, span: 27.05, seats: "68–78", rangeKm: 1528, mtowT: 23, ff: 1988, eng: "Pratt & Whitney Canada PW127M/XT" }],
  SF34: ["Saab 340", "Saab", "tprop", 2, "T", "M"],
  SB20: ["Saab 2000", "Saab", "tprop", 2, "T", "M"],
  D328: ["Dornier 328", "Dornier", "tprop", 2, "T", "M"],
  J328: ["Dornier 328JET", "Dornier", "narrow", 2, "J", "M"],
  F100: ["Fokker 100", "Fokker", "rearjet", 2, "J", "M", { len: 35.53, span: 28.08, seats: "97–109", ff: 1986, eng: "Rolls-Royce Tay 650" }],
  F70: ["Fokker 70", "Fokker", "rearjet", 2, "J", "M"],
  B461: ["BAe 146-100", "British Aerospace", "quad", 4, "J", "M"],
  B462: ["BAe 146-200", "British Aerospace", "quad", 4, "J", "M"],
  B463: ["BAe 146-300", "British Aerospace", "quad", 4, "J", "M"],
  RJ85: ["Avro RJ85", "British Aerospace", "quad", 4, "J", "M"],
  RJ1H: ["Avro RJ100", "British Aerospace", "quad", 4, "J", "M"],
  SU95: ["Sukhoi Superjet 100", "Sukhoi", "narrow", 2, "J", "M", { len: 29.94, span: 27.8, seats: "87–108", rangeKm: 3000, mtowT: 45.9, ff: 2008, eng: "PowerJet SaM146" }],
  C919: ["COMAC C919", "COMAC", "narrow", 2, "J", "M", { len: 38.9, span: 35.8, seats: "158–192", rangeKm: 4075, mtowT: 72.5, ff: 2017, eng: "CFM LEAP-1C" }],
  AJ27: ["COMAC ARJ21", "COMAC", "rearjet", 2, "J", "M", { len: 33.46, span: 27.29, seats: "78–90", rangeKm: 2225, ff: 2008, eng: "GE CF34-10A" }],
  A124: ["Antonov An-124 Ruslan", "Antonov", "quad", 4, "J", "H", { len: 68.96, span: 73.3, mtowT: 405, ff: 1982, eng: "Progress D-18T" }],
  IL76: ["Iljuschin Il-76", "Iljuschin", "quad", 4, "J", "H"],
  C130: ["Lockheed C-130 Hercules", "Lockheed", "tprop", 4, "T", "M"],
  C30J: ["Lockheed Martin C-130J Super Hercules", "Lockheed Martin", "tprop", 4, "T", "M", { len: 29.8, span: 40.4, mtowT: 79.4, ff: 1996, eng: "Rolls-Royce AE 2100D3" }],
  C295: ["Airbus C295", "Airbus", "tprop", 2, "T", "M"],
  // Business jets
  C25A: ["Cessna Citation CJ2", "Cessna", "rearjet", 2, "J", "L"],
  C25B: ["Cessna Citation CJ3", "Cessna", "rearjet", 2, "J", "L", { len: 15.6, span: 16.3, seats: "6–9", ff: 2003, eng: "Williams FJ44-3A" }],
  C25C: ["Cessna Citation CJ4", "Cessna", "rearjet", 2, "J", "M"],
  C510: ["Cessna Citation Mustang", "Cessna", "rearjet", 2, "J", "L"],
  C525: ["Cessna CitationJet", "Cessna", "rearjet", 2, "J", "L"],
  C560: ["Cessna Citation V", "Cessna", "rearjet", 2, "J", "M"],
  C56X: ["Cessna Citation Excel/XLS", "Cessna", "rearjet", 2, "J", "M"],
  C680: ["Cessna Citation Sovereign", "Cessna", "rearjet", 2, "J", "M"],
  C68A: ["Cessna Citation Latitude", "Cessna", "rearjet", 2, "J", "M"],
  C700: ["Cessna Citation Longitude", "Cessna", "rearjet", 2, "J", "M"],
  C750: ["Cessna Citation X", "Cessna", "rearjet", 2, "J", "M"],
  CL30: ["Bombardier Challenger 300", "Bombardier", "rearjet", 2, "J", "M"],
  CL35: ["Bombardier Challenger 350", "Bombardier", "rearjet", 2, "J", "M"],
  CL60: ["Bombardier Challenger 600-Serie", "Bombardier", "rearjet", 2, "J", "M"],
  GLEX: ["Bombardier Global Express / 6000", "Bombardier", "rearjet", 2, "J", "M", { len: 30.3, span: 28.7, seats: "13–17", rangeKm: 11390, ff: 1996, eng: "Rolls-Royce BR710" }],
  GL5T: ["Bombardier Global 5000/5500", "Bombardier", "rearjet", 2, "J", "M"],
  GL7T: ["Bombardier Global 7500", "Bombardier", "rearjet", 2, "J", "M", { len: 33.8, span: 31.7, seats: "14–19", rangeKm: 14260, mtowT: 52.3, ff: 2016, eng: "GE Passport" }],
  LJ35: ["Learjet 35", "Learjet", "rearjet", 2, "J", "L"],
  LJ45: ["Learjet 45", "Learjet", "rearjet", 2, "J", "M"],
  LJ60: ["Learjet 60", "Learjet", "rearjet", 2, "J", "M"],
  LJ75: ["Learjet 75", "Learjet", "rearjet", 2, "J", "M"],
  F2TH: ["Dassault Falcon 2000", "Dassault", "rearjet", 2, "J", "M"],
  F900: ["Dassault Falcon 900", "Dassault", "rearjet", 3, "J", "M"],
  FA7X: ["Dassault Falcon 7X", "Dassault", "rearjet", 3, "J", "M", { len: 23.2, span: 26.2, seats: "12–16", rangeKm: 11000, ff: 2005, eng: "Pratt & Whitney Canada PW307A" }],
  FA8X: ["Dassault Falcon 8X", "Dassault", "rearjet", 3, "J", "M"],
  FA6X: ["Dassault Falcon 6X", "Dassault", "rearjet", 2, "J", "M"],
  GLF4: ["Gulfstream IV", "Gulfstream", "rearjet", 2, "J", "M"],
  GLF5: ["Gulfstream V / G550", "Gulfstream", "rearjet", 2, "J", "M"],
  GLF6: ["Gulfstream G650", "Gulfstream", "rearjet", 2, "J", "M", { len: 30.41, span: 30.36, seats: "11–19", rangeKm: 12960, mtowT: 45.2, ff: 2009, eng: "Rolls-Royce BR725" }],
  G280: ["Gulfstream G280", "Gulfstream", "rearjet", 2, "J", "M"],
  HDJT: ["Honda HA-420 HondaJet", "Honda Aircraft", "rearjet", 2, "J", "L"],
  PC24: ["Pilatus PC-24", "Pilatus", "rearjet", 2, "J", "M", { len: 16.85, span: 17.0, seats: "6–10", rangeKm: 3700, mtowT: 8.3, ff: 2015, eng: "Williams FJ44-4A" }],
  SF50: ["Cirrus Vision Jet", "Cirrus", "rearjet", 1, "J", "L"],
  // Turboprop & piston GA
  PC12: ["Pilatus PC-12", "Pilatus", "light", 1, "T", "L", { len: 14.4, span: 16.28, seats: "6–9", rangeKm: 3400, mtowT: 4.74, ff: 1991, eng: "Pratt & Whitney Canada PT6A-67" }],
  PC6T: ["Pilatus PC-6 Porter", "Pilatus", "light", 1, "T", "L"],
  PC21: ["Pilatus PC-21", "Pilatus", "light", 1, "T", "L"],
  PC7: ["Pilatus PC-7", "Pilatus", "light", 1, "T", "L"],
  TBM7: ["Daher TBM 700", "Daher", "light", 1, "T", "L"],
  TBM8: ["Daher TBM 850", "Daher", "light", 1, "T", "L"],
  TBM9: ["Daher TBM 900-Serie", "Daher", "light", 1, "T", "L"],
  C208: ["Cessna 208 Caravan", "Cessna", "light", 1, "T", "L", { len: 11.46, span: 15.88, seats: "9–13", ff: 1982, eng: "Pratt & Whitney Canada PT6A-114A" }],
  BE20: ["Beechcraft King Air 200", "Beechcraft", "tprop", 2, "T", "L"],
  B350: ["Beechcraft King Air 350", "Beechcraft", "tprop", 2, "T", "L"],
  BE9L: ["Beechcraft King Air 90", "Beechcraft", "tprop", 2, "T", "L"],
  C152: ["Cessna 152", "Cessna", "light", 1, "P", "L"],
  C172: ["Cessna 172 Skyhawk", "Cessna", "light", 1, "P", "L", { len: 8.28, span: 11.0, seats: "4", rangeKm: 1185, mtowT: 1.11, ff: 1955, eng: "Lycoming IO-360" }],
  C182: ["Cessna 182 Skylane", "Cessna", "light", 1, "P", "L"],
  C206: ["Cessna 206 Stationair", "Cessna", "light", 1, "P", "L"],
  C210: ["Cessna 210 Centurion", "Cessna", "light", 1, "P", "L"],
  P28A: ["Piper PA-28 Cherokee", "Piper", "light", 1, "P", "L"],
  P28B: ["Piper PA-28 Cherokee", "Piper", "light", 1, "P", "L"],
  PA34: ["Piper PA-34 Seneca", "Piper", "light", 2, "P", "L"],
  P46T: ["Piper PA-46 Malibu Meridian", "Piper", "light", 1, "T", "L"],
  SR20: ["Cirrus SR20", "Cirrus", "light", 1, "P", "L"],
  SR22: ["Cirrus SR22", "Cirrus", "light", 1, "P", "L", { len: 7.92, span: 11.68, seats: "4–5", rangeKm: 1940, mtowT: 1.63, ff: 2000, eng: "Continental IO-550-N" }],
  DA20: ["Diamond DA20 Katana", "Diamond Aircraft", "light", 1, "P", "L"],
  DA40: ["Diamond DA40 Diamond Star", "Diamond Aircraft", "light", 1, "P", "L", { len: 8.06, span: 11.94, seats: "4", mtowT: 1.2, ff: 1997, eng: "Austro Engine AE300 oder Lycoming IO-360" }],
  DA42: ["Diamond DA42 Twin Star", "Diamond Aircraft", "light", 2, "P", "L", { len: 8.56, span: 13.42, seats: "4", mtowT: 1.79, ff: 2002, eng: "2 × Austro Engine AE300" }],
  DA62: ["Diamond DA62", "Diamond Aircraft", "light", 2, "P", "L", { len: 9.19, span: 14.55, seats: "5–7", mtowT: 2.3, ff: 2012, eng: "2 × Austro Engine AE330" }],
  DV20: ["Diamond DV20 Katana", "Diamond Aircraft", "light", 1, "P", "L"],
  BE36: ["Beechcraft Bonanza", "Beechcraft", "light", 1, "P", "L"],
  M20P: ["Mooney M20", "Mooney", "light", 1, "P", "L"],
  PIVI: ["Pipistrel Virus", "Pipistrel", "light", 1, "P", "L"],
  // Helicopters
  EC35: ["Airbus Helicopters H135 (EC135)", "Airbus Helicopters", "heli", 2, "T", "L", { len: 10.2, span: 10.2, seats: "bis 7", mtowT: 2.98, ff: 1994, eng: "Safran Arrius 2B2 oder PW206B" }],
  EC45: ["Airbus Helicopters H145 (EC145)", "Airbus Helicopters", "heli", 2, "T", "L", { len: 11.6, span: 11.0, seats: "bis 10", mtowT: 3.8, ff: 1999, eng: "Safran Arriel 2E" }],
  EC30: ["Airbus Helicopters H130 (EC130)", "Airbus Helicopters", "heli", 1, "T", "L"],
  AS50: ["Airbus Helicopters H125 (AS350)", "Airbus Helicopters", "heli", 1, "T", "L"],
  EC55: ["Airbus Helicopters H155", "Airbus Helicopters", "heli", 2, "T", "L"],
  EC75: ["Airbus Helicopters H175", "Airbus Helicopters", "heli", 2, "T", "M"],
  A139: ["Leonardo AW139", "Leonardo", "heli", 2, "T", "M", { len: 13.77, span: 13.8, seats: "bis 15", mtowT: 7, ff: 2001, eng: "Pratt & Whitney Canada PT6C-67C" }],
  A169: ["Leonardo AW169", "Leonardo", "heli", 2, "T", "L"],
  A109: ["Leonardo AW109", "Leonardo", "heli", 2, "T", "L"],
  B06: ["Bell 206 JetRanger", "Bell", "heli", 1, "T", "L"],
  B407: ["Bell 407", "Bell", "heli", 1, "T", "L"],
  B429: ["Bell 429", "Bell", "heli", 2, "T", "L"],
  R22: ["Robinson R22", "Robinson", "heli", 1, "P", "L"],
  R44: ["Robinson R44", "Robinson", "heli", 1, "P", "L"],
  R66: ["Robinson R66", "Robinson", "heli", 1, "T", "L"],
  S76: ["Sikorsky S-76", "Sikorsky", "heli", 2, "T", "M"],
  S92: ["Sikorsky S-92", "Sikorsky", "heli", 2, "T", "M"],
  H60: ["Sikorsky UH-60 Black Hawk", "Sikorsky", "heli", 2, "T", "M"],
  NH90: ["NHIndustries NH90", "NHIndustries", "heli", 2, "T", "M"],
  // Military jets
  EUFI: ["Eurofighter Typhoon", "Eurofighter", "fighter", 2, "J", "M", { len: 15.96, span: 10.95, mtowT: 23.5, ff: 1994, eng: "Eurojet EJ200" }],
  F16: ["General Dynamics F-16 Fighting Falcon", "Lockheed Martin", "fighter", 1, "J", "M"],
  F35: ["Lockheed Martin F-35 Lightning II", "Lockheed Martin", "fighter", 1, "J", "M"],
  F18H: ["Boeing F/A-18 Hornet", "Boeing", "fighter", 2, "J", "M"],
  F18S: ["Boeing F/A-18 Super Hornet", "Boeing", "fighter", 2, "J", "M"],
  RFAL: ["Dassault Rafale", "Dassault", "fighter", 2, "J", "M"],
  TOR: ["Panavia Tornado", "Panavia", "fighter", 2, "J", "M"],
  // Other
  GLID: ["Segelflugzeug", "diverse Hersteller", "glider", 0, "P", "L"],
  BALL: ["Ballon", "diverse Hersteller", "balloon", 0, "P", "L"],
};

const cache = new Map<string, TypeInfo>();

export function typeInfo(code?: string): TypeInfo | undefined {
  if (!code) return undefined;
  const key = code.toUpperCase();
  const hit = cache.get(key);
  if (hit) return hit;
  const row = T[key];
  if (!row) return undefined;
  const [name, mfr, shape, engines, engineKind, wake, specs] = row;
  const info: TypeInfo = { code: key, name, mfr, shape, engines, engineKind, wake, specs };
  cache.set(key, info);
  return info;
}

export const KNOWN_TYPE_CODES = Object.keys(T);

/** Silhouette when the type is unknown, from the ADS-B emitter category. */
export function shapeForCategory(category?: string): Shape {
  switch (category) {
    case "A1": return "light";
    case "A2": return "rearjet";
    case "A3": return "narrow";
    case "A4": return "narrow";
    case "A5": return "wide";
    case "A6": return "fighter";
    case "A7": return "heli";
    case "B1": return "glider";
    case "B2": return "balloon";
    case "B4": return "light";
    case "C1":
    case "C2": return "vehicle";
    default: return "generic";
  }
}

export const CATEGORY_LABEL: Record<string, string> = {
  A1: "Leichtflugzeug (< 7 t)",
  A2: "Kleinflugzeug (7–34 t)",
  A3: "Großflugzeug (34–136 t)",
  A4: "Großflugzeug mit starken Wirbelschleppen (B757)",
  A5: "Schwerflugzeug (> 136 t)",
  A6: "Hochleistungsflugzeug",
  A7: "Drehflügler",
  B1: "Segelflugzeug",
  B2: "Leichter als Luft",
  B3: "Fallschirmspringer",
  B4: "Ultraleicht / Gleitschirm",
  B6: "Drohne",
  B7: "Raumfahrzeug",
  C1: "Bodenfahrzeug (Notfall)",
  C2: "Bodenfahrzeug (Service)",
  C3: "Hindernis",
};

export const WAKE_LABEL: Record<Wake, string> = {
  L: "Light",
  M: "Medium",
  H: "Heavy",
  J: "Super",
};

export const ENGINE_KIND_LABEL: Record<EngineKind, string> = {
  J: "Strahltriebwerk",
  T: "Turboprop/Turbine",
  P: "Kolbenmotor",
  E: "Elektromotor",
};

/** Typical length in metres per silhouette, for scaling unknown types. */
export const SHAPE_DEFAULT_LENGTH: Record<Shape, number> = {
  narrow: 38, wide: 64, quad: 70, rearjet: 20, tprop: 25, light: 8.5,
  heli: 12, glider: 7.5, fighter: 16, balloon: 18, vehicle: 6, generic: 15,
};
