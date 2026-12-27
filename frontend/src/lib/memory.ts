const XMX = /-Xmx(\d+(?:\.\d+)?)([gmk]?)/i;
export const memoryOf = (args: string) => { const match = XMX.exec(args); if (!match) return null; const unit = match[2].toLowerCase(); return Math.round(Number(match[1]) * (unit === 'g' ? 1 : unit === 'm' ? 1 / 1024 : 1 / 1024 ** 2) * 10) / 10; };
/** Change la mémoire sans toucher aux autres options ; -Xms ne dépasse jamais -Xmx */
export function withMemory(args: string, gigabytes: number) {
  const max = `-Xmx${gigabytes}G`;
  let next = XMX.test(args) ? args.replace(XMX, max) : `${max} ${args}`.trim();
  next = next.replace(/-Xms(\d+(?:\.\d+)?)([gmk]?)/i, (whole, size, unit) => Number(size) * (unit.toLowerCase() === 'g' ? 1 : unit.toLowerCase() === 'm' ? 1 / 1024 : 1 / 1024 ** 2) > gigabytes ? `-Xms${gigabytes}G` : whole);
  return next;
}
