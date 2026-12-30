import type { Plugin } from 'vite';

// These modules keep GLSL in template literals. Keep line breaks for directives
// and compiler diagnostics, and never join separate operators such as "- -".
export function shaders(): Plugin {
  return {
    name: 'compact-glsl',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/(engine\/(shaders|backs)|card\/stage-shaders)\.ts$/.test(id)) return;
      return code.replace(/`[^`]*`/g, source =>
        source.replace(/\/\/[^\n`]*/g, '').replace(/[ \t]+/g, (space, i, line) => {
          const left = line[i - 1],
            right = line[i + space.length];
          if (/[\w.]/.test(left) && /[\w.]/.test(right)) return ' ';
          return /[+*/=<>!&|-]/.test(left) && /[+*/=<>!&|-]/.test(right) ? ' ' : '';
        }),
      );
    },
  };
}
