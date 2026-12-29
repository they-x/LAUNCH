/** Why Minecraft stopped, in a form a launcher can explain to a player. */
export type CrashKind = 'memory' | 'computer-memory' | 'graphics' | 'disk' | 'damaged' | 'mod' | 'java' | 'unknown';

export interface CrashDiagnosis {
  kind: CrashKind;
  /** Mod identifiers named by the failing code, most likely first. */
  mods: string[];
  /** One technical line, for whoever helps the player. */
  detail: string;
}

export interface CrashEvidence { crashReport?: string | null; jvmReport?: string | null; log?: string }

/** Names that appear in every trace and never point at the culprit. */
const PLATFORM = new Set(['minecraft', 'neoforge', 'forge', 'fabric', 'fabricloader', 'fml_loader', 'fmlloader', 'fml_earlydisplay', 'modlauncher', 'java', 'mixinextras', 'spongemixin', 'org.spongepowered.mixin', 'cpw.mods.modlauncher', 'cpw.mods.bootstraplauncher']);

const firstLine = (text: string, pattern: RegExp) => text.split(/\r?\n/).find(line => pattern.test(line))?.trim().slice(0, 300) ?? '';

/** The part of a crash report that belongs to the failure: the long mod list below it names everybody. */
function failure(report: string) {
  const end = report.search(/^-- System Details --/m);
  return end < 0 ? report : report.slice(0, end);
}

export function suspectedMods(report: string): string[] {
  const found = new Set<string>();
  const text = failure(report);
  const named = report.match(/^\s*(?:Suspected Mods?|Mod ID|Failure message: Mod)\s*:?\s*(.+)$/im)?.[1];
  for (const id of named?.matchAll(/\(([a-z][a-z0-9_-]{1,63})\)|^'?([a-z][a-z0-9_-]{1,63})'?$/g) ?? []) found.add(id[1] ?? id[2]);
  // NeoForge: "TRANSFORMER/create@6.0.4/com.example.Thing". Mixins: "handler$abc000$create$method".
  for (const line of text.matchAll(/^\s*at .*$/gm)) {
    const module = line[0].match(/(?:TRANSFORMER|GAME|LAYER PLUGIN)\/([a-z][a-z0-9_.-]{1,63})@/)?.[1];
    const mixin = line[0].match(/\$[a-z]{3}\d{3}\$([a-z][a-z0-9_-]{1,63})\$/)?.[1];
    for (const id of [mixin, module]) if (id && !PLATFORM.has(id)) found.add(id);
    if (found.size >= 6) break;
  }
  return [...found].filter(id => !PLATFORM.has(id)).slice(0, 3);
}

export function diagnoseCrash({ crashReport, jvmReport, log = '' }: CrashEvidence): CrashDiagnosis {
  const report = crashReport ?? '', native = jvmReport ?? '';
  const all = `${failure(report)}\n${native}\n${log}`;
  const answer = (kind: CrashKind, pattern: RegExp, mods: string[] = []): CrashDiagnosis => ({ kind, mods, detail: firstLine(all, pattern) });

  let pattern = /There is insufficient memory for the Java Runtime|Native memory allocation \(\w+\) failed|Could not reserve enough space for|paging file is too small|error='(?:Cannot allocate memory|Not enough space)'/i;
  if (pattern.test(all)) return answer('computer-memory', pattern);
  pattern = /java\.lang\.OutOfMemoryError/;
  if (pattern.test(all)) return answer('memory', pattern);
  pattern = /There is not enough space on the disk|No space left on device|ENOSPC/i;
  if (pattern.test(all)) return answer('disk', pattern);
  pattern = /GLFW error 65(?:542|543|545)|driver does not appear to support OpenGL|Failed to create (?:the )?(?:GLFW )?window|OpenGL \d(?:\.\d)? (?:is )?(?:required|not supported)|(?:nvoglv64|atio6axx|atig6pxx|amdxc64|ig\w*icd\d*|igxelpicd64|libnvidia-glcore|radeonsi|iris_dri)[\w.-]*/i;
  if (pattern.test(`${failure(report)}\n${native.split(/^-{3,}\s*P R O C E S S/m)[0].split(/^-{3,}\s*T H R E A D/m)[0]}`) || /GLFW error 65(?:542|543|545)/.test(log)) return answer('graphics', pattern);
  pattern = /zip END header not found|java\.util\.zip\.ZipException|invalid LOC header|ZipError|Malformed \w+ JSON|corrupt(?:ed)? (?:jar|zip)/i;
  if (pattern.test(all)) return answer('damaged', pattern);

  const cause = /^(?:Caused by: )?[\w.$]+(?:Exception|Error)\b.*$/m;
  if (report) {
    const mods = suspectedMods(report);
    const deepest = [...failure(report).matchAll(/^Caused by: (.*)$/gm)].at(-1)?.[1]?.trim().slice(0, 300);
    return { kind: mods.length ? 'mod' : 'unknown', mods, detail: deepest ?? firstLine(failure(report), cause) };
  }
  if (native) return answer('java', /EXCEPTION_ACCESS_VIOLATION|SIGSEGV|SIGBUS|Internal Error|Problematic frame/);
  return answer('unknown', cause);
}
