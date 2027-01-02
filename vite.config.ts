import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Converts vendored Face Lab UMD/CommonJS factory scripts into clean ES modules
 * during both Vite dev and production builds without modifying upstream files.
 */
function faceLabEsmPlugin(): Plugin {
  return {
    name: 'mise-face-lab-esm',
    transform(code, id) {
      if (!id.includes('/vendor/face-lab/') || !id.endsWith('.js')) return null;
      const match = code.match(
        /if\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"]\s*\)\s*module\.exports\s*=\s*([A-Za-z0-9_$]+)\s*;?/,
      );
      if (!match) return null;
      const exported = match[1];
      const transformed = code.replace(match[0], `export default ${exported};`);
      return { code: transformed, map: null };
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [faceLabEsmPlugin(), ...(mode === 'singlefile' ? [viteSingleFile()] : [])],
  optimizeDeps: {
    include: ['three'],
  },
  build: {
    target: 'es2022',
    commonjsOptions: {
      include: [/node_modules/],
    },
  },
}));
