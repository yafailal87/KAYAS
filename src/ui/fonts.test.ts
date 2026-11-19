import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The original Inter and Noto Naskh Arabic assets are pinned in section 7 of the FLUX trace package README.
const readme = readFileSync('docs/brand/KAYAS-FLUX-TRACE-README.md', 'utf8');
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const expected = (name: string) =>
  new RegExp(`\\| ${name} \\|[^|]*\\| \`([0-9a-f]{64})\` \\|`).exec(readme)?.[1];

describe('bundled fonts', () => {
  it.each([
    ['kayas-font-latin-variable.ttf', '29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031'],
    ['kayas-font-arabic-variable.ttf', '67b5a525a661b607971fbd3f96a81b89d3a768e74534fca84f18ac97e6fab72f'],
  ])('%s matches the SHA-256 in the package README', (name, pinned) => {
    expect(expected(name)).toBe(pinned);
    expect(sha(`public/fonts/${name}`)).toBe(pinned);
  });

  it('ships the licence texts and documents each font family', () => {
    const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
    for (const [family, licence] of [
      ['Inter', 'kayas-font-latin-license.txt'],
      ['Noto Naskh Arabic', 'kayas-font-arabic-license.txt'],
      ['Noto Sans', 'noto-sans-ofl.txt'],
    ] as const) {
      const lic = readFileSync(`public/fonts/${licence}`, 'utf8');
      expect(lic).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
      expect(lic).toMatch(/Copyright/);
      expect(notices).toContain(`| ${family} |`);
      expect(notices).toContain(`public/fonts/${licence}`);
    }
  });
});
