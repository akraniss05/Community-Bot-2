/* Einfacher strukturierter Logger (stdout, JSON in Produktion). */
const json = process.env.NODE_ENV === "production";
function out(level: string, msg: string, err?: unknown) {
  const e = err instanceof Error ? { error: err.message, stack: err.stack?.split("\n").slice(0, 4).join(" | ") } : err !== undefined ? { error: String(err) } : {};
  if (json) console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...e }));
  else console.log(`[${new Date().toISOString()}] ${level.toUpperCase()} ${msg}${"error" in e ? " – " + e.error : ""}`);
}
export const log = {
  info: (m: string) => out("info", m),
  warn: (m: string, e?: unknown) => out("warn", m, e),
  error: (m: string, e?: unknown) => out("error", m, e),
};
