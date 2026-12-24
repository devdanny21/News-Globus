/** Die 78 Länder, für die es Nachrichten geben soll. Alle anderen zeigen „Noch nicht abgedeckt“. */
export const COVERED: ReadonlySet<string> = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE US CA MX AR BO BR CL CO EC GY PY PE SR UY VE GB CH NO IS UA RS RU TR CN JP KR IN ID PK SG TW TH VN PH MY IL SA AE IR QA IQ ZA EG NG KE MA ET DZ GH AU NZ".split(" "),
);

/** Hier sind mindestens vier Feeds das Ziel, sonst zwei. */
export const LARGE: ReadonlySet<string> = new Set("DE FR IT ES PL NL GB US BR IN CN JP".split(" "));
