const XMX = /-Xmx(\d+(?:\.\d+)?)([gmk]?)/i;
export const memoryOf = (args: string) => { const match = XMX.exec(args); if (!match) return null; const unit = match[2].toLowerCase(); return Math.round(Number(match[1]) * (unit === 'g' ? 1 : unit === 'm' ? 1 / 1024 : 1 / 1024 ** 2) * 10) / 10; };
/** Change la mémoire sans toucher aux autres options ; -Xms ne dépasse jamais -Xmx. Java refuse les nombres à virgule, donc en Mo s’il le faut. */
export function withMemory(args: string, gigabytes: number) {
  const size = Number.isInteger(gigabytes) ? `${gigabytes}G` : `${Math.round(gigabytes * 1024)}M`;
  const max = `-Xmx${size}`;
  let next = XMX.test(args) ? args.replace(XMX, max) : `${max} ${args}`.trim();
  next = next.replace(/-Xms(\d+(?:\.\d+)?)([gmk]?)/i, (whole, amount, unit) => Number(amount) * (unit.toLowerCase() === 'g' ? 1 : unit.toLowerCase() === 'm' ? 1 / 1024 : 1 / 1024 ** 2) > gigabytes ? `-Xms${size}` : whole);
  return next;
}
