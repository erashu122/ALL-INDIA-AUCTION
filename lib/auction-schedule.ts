export const DEFAULT_AUCTION_TIME_ZONE = "Asia/Kolkata";

const hourMs = 60 * 60 * 1000;

export function isAuctionTimeZone(timeZone: string) {
  if (!timeZone || /^[+-]/.test(timeZone)) return false;

  try {
    new Intl.DateTimeFormat("en-IN", { timeZone });
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

function wallClockFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
  });
}

function wallClockIso(formatter: Intl.DateTimeFormat, date: Date) {
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond}`;
}

export function parseAuctionLocalTime(value: string | undefined, timeZone: string) {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value ?? "");
  if (!match) return undefined;

  const [, minutes, seconds = "00", fraction = ""] = match;
  const localIso = `${minutes}:${seconds}.${fraction.padEnd(3, "0")}`;
  const wallClockMs = Date.parse(`${localIso}Z`);
  if (!Number.isFinite(wallClockMs) || new Date(wallClockMs).toISOString() !== `${localIso}Z`) {
    return undefined;
  }

  const formatter = wallClockFormatter(timeZone);
  const matches = new Set<number>();

  // Sample both sides of a possible offset change, then verify each candidate by round-tripping.
  for (const offset of [-24 * hourMs, 0, 24 * hourMs]) {
    const probe = wallClockMs + offset;
    const zoneOffset = Date.parse(`${wallClockIso(formatter, new Date(probe))}Z`) - probe;
    const candidate = wallClockMs - zoneOffset;
    if (Number.isFinite(candidate) && wallClockIso(formatter, new Date(candidate)) === localIso) {
      matches.add(candidate);
    }
  }

  // A skipped time has no match and a repeated time has more than one.
  return matches.size === 1 ? new Date([...matches][0]) : undefined;
}

export function formatAuctionTimeInput(date: Date, timeZone: string) {
  const zone = isAuctionTimeZone(timeZone) ? timeZone : DEFAULT_AUCTION_TIME_ZONE;
  const localIso = wallClockIso(wallClockFormatter(zone), date);
  if (localIso.endsWith(":00.000")) return localIso.slice(0, 16);
  if (localIso.endsWith(".000")) return localIso.slice(0, 19);
  return localIso;
}

export function formatAuctionTime(date: Date, timeZone: string) {
  const zone = isAuctionTimeZone(timeZone) ? timeZone : DEFAULT_AUCTION_TIME_ZONE;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: zone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}
