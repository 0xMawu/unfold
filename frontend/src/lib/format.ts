/** "Today, 14:32", "Yesterday, 09:10" or "8 Dec 2026". */
export function friendlyDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 0) return `Today, ${time}`;
  if (diffDays === 1) return `Yesterday, ${time}`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function detectionLabel(d?: string) {
  if (!d) return "Computer vision";
  const base = d.replace("+edited", "");
  const name = ({ cv: "Computer vision", dxf: "CAD file", ai: "AI", manual: "Drawn by hand" } as Record<string, string>)[base] ?? base;
  return d.endsWith("+edited") ? `${name}, corrected` : name;
}
