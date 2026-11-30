// Pacific wall-clock time and compass helpers shared by the components.

const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Pacific wall-clock time encoded as a UTC timestamp, so hour and day
 * arithmetic can use Date.UTC regardless of the viewer's time zone.
 */
export function toWall(ms: number): number {
  const p: Record<string, string> = {};
  for (const part of pacific.formatToParts(new Date(ms))) p[part.type] = part.value;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
}

export function hourLabel(wall: number): string {
  const h = new Date(wall).getUTCHours();
  return `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
}

/** Compact time like "4:15a" for chart annotations. */
export function shortTime(wall: number): string {
  const d = new Date(wall);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")}${h < 12 ? "a" : "p"}`;
}

export function clockLabel(wall: number): string {
  const d = new Date(wall);
  const h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, "0");
  return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

const CARDINALS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

/** Compass name for the direction the wind is coming FROM (the weather convention). */
export function cardinal(deg: number): string {
  return CARDINALS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

