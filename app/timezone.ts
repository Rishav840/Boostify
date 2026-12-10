// Store time zones: announcement bars are scheduled in the store's local time ("2026-11-30 23:59")
// and saved as exact moments, so the storefront can compare them with the visitor's clock.

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/;

function tzOffsetMs(utcMs: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(
    +v.year,
    +v.month - 1,
    +v.day,
    +v.hour,
    +v.minute,
    +v.second,
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

// "2026-11-30 23:59" in a store time zone -> UTC milliseconds (null when it isn't a valid date)
export function zonedToUtc(str: unknown, tz: string | undefined): number | null {
  const m = LOCAL.exec(String(str || "").trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // Reject dates that don't exist (e.g. 31 November), which would silently roll into the next month
  const check = new Date(guess);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  let zone = tz || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  const off1 = tzOffsetMs(guess, zone);
  let utc = guess - off1;
  const off2 = tzOffsetMs(utc, zone);
  if (off2 !== off1) utc = guess - off2;
  return utc;
}
