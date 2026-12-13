import { defineConfig, type Plugin } from 'vite';

/**
 * Magenta's audio_utils does `import * as FFT from 'fft.js'` (and the same for ndarray),
 * then calls the namespace as a function. That only worked with old bundlers; rewrite
 * them as default imports.
 */
function fixMagentaImports(): Plugin {
  return {
    name: 'fix-magenta-imports',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('@magenta/music/esm/core/audio_utils.js')) return;
      return code
        .replace("import * as FFT from 'fft.js'", "import FFT from 'fft.js'")
        .replace("import * as ndarray from 'ndarray'", "import ndarray from 'ndarray'")
        .replace("import * as resample from 'ndarray-resample'", "import resample from 'ndarray-resample'");
    },
  };
}

export default defineConfig({
  base: './', // works from any GitHub Pages sub-path
  // Magenta's dependencies (protobufjs etc.) expect Node's `global`.
  define: { global: 'globalThis' },
  plugins: [fixMagentaImports()],
  optimizeDeps: { rolldownOptions: { plugins: [fixMagentaImports()] } },
  build: { chunkSizeWarningLimit: 4000 },
});
