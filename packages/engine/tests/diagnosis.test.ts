import { describe, expect, it } from 'vitest';
import { diagnoseCrash } from '../src/launch/diagnosis';

const report = (trace: string) => `---- Minecraft Crash Report ----
Description: Ticking entity

${trace}

-- System Details --
Details:
	Mod List: create@6.0 | sodium@0.6 | innocent@1.0
	Card: nvoglv64.dll
`;

describe('crash diagnosis', () => {
  it('names the mod whose code failed, never the ones only listed', () => {
    const found = diagnoseCrash({ crashReport: report(`java.lang.NullPointerException: Cannot invoke "x"
	at TRANSFORMER/minecraft@1.21.1/net.minecraft.world.Entity.tick(Entity.java:1)
	at TRANSFORMER/ghosts@2.1/com.ghosts.Ghost.tick(Ghost.java:9)
Caused by: java.lang.IllegalStateException: no soul
	at TRANSFORMER/neoforge@21.1/net.neoforged.X.y(X.java:3)`) });
    expect(found).toEqual({ kind: 'mod', mods: ['ghosts'], detail: 'java.lang.IllegalStateException: no soul' });
  });
  it('reads the owner of a mixin', () => {
    expect(diagnoseCrash({ crashReport: report('java.lang.Error: x\n\tat TRANSFORMER/minecraft@1.21.1/net.minecraft.A.handler$bcd000$petals$grow(A.java:1)') }).mods).toEqual(['petals']);
  });
  it('separates a game short of memory from a computer short of memory', () => {
    expect(diagnoseCrash({ crashReport: report('java.lang.OutOfMemoryError: Java heap space') }).kind).toBe('memory');
    expect(diagnoseCrash({ jvmReport: '# There is insufficient memory for the Java Runtime Environment to continue.' }).kind).toBe('computer-memory');
  });
  it('recognizes the graphics driver only where the failure happened', () => {
    expect(diagnoseCrash({ jvmReport: '# EXCEPTION_ACCESS_VIOLATION\n# Problematic frame:\n# C  [nvoglv64.dll+0x1]\n---------------  T H R E A D  ---------------\n' }).kind).toBe('graphics');
    expect(diagnoseCrash({ jvmReport: '# EXCEPTION_ACCESS_VIOLATION\n# C  [jvm.dll+0x1]\n---------------  T H R E A D  ---------------\nnvoglv64.dll' }).kind).toBe('java');
    expect(diagnoseCrash({ crashReport: report('java.lang.Error: x') }).kind).toBe('unknown');
  });
  it('recognizes damaged files, a full disk and silence', () => {
    expect(diagnoseCrash({ log: 'java.util.zip.ZipException: zip END header not found' }).kind).toBe('damaged');
    expect(diagnoseCrash({ log: 'java.io.IOException: There is not enough space on the disk' }).kind).toBe('disk');
    expect(diagnoseCrash({}).kind).toBe('unknown');
  });
});
