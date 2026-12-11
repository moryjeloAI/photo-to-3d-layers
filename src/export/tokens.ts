import type { Project } from '../types/frost';
import { slugifyName } from '../utils/frostMath';

export interface DesignTokenSnippets {
  css: string;
  tailwind: string;
  json: string;
}

export function buildDesignTokens(project: Project): DesignTokenSnippets {
  const palette = project.palette.length > 0 ? project.palette : ['#AFC0FF', '#FF8A7A', '#7CB6FF', '#5EE0B0', '#F7CF6B'];
  const slug = slugifyName(project.name);

  const cssVars = palette
    .map((hex, i) => `  --${slug}-${i === 0 ? 'primary' : i === 1 ? 'accent' : `tone-${i + 1}`}: ${hex};`)
    .join('\n');

  const css = `:root {\n${cssVars}\n}`;

  const twEntries = palette
    .map((hex, i) => `        '${i === 0 ? 'primary' : i === 1 ? 'accent' : `tone-${i + 1}`}': '${hex}',`)
    .join('\n');

  const tailwind = `// tailwind.config.js\nexport default {\n  theme: {\n    extend: {\n      colors: {\n${twEntries}\n      },\n    },\n  },\n};`;

  const jsonObj: Record<string, string> = {};
  palette.forEach((hex, i) => {
    jsonObj[i === 0 ? 'primary' : i === 1 ? 'accent' : `tone-${i + 1}`] = hex;
  });
  const json = JSON.stringify({ [slug]: jsonObj }, null, 2);

  return { css, tailwind, json };
}
