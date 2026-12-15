import { defineConfig, type Plugin } from 'vitest/config';
import ts from 'typescript';

function tscDecoratorMetadataPlugin(): Plugin {
  return {
    name: 'tsc-decorator-metadata',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.ts') || id.includes('node_modules')) {
        return null;
      }
      const normalized = code.replace(
        /import \* as (\w+) from ['"](supertest|cookie-parser)['"]/g,
        "import $1 from '$2'",
      );
      const result = ts.transpileModule(normalized, {
        fileName: id,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          sourceMap: true,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
        },
      });
      return {
        code: result.outputText,
        map: result.sourceMapText ? JSON.parse(result.sourceMapText) : null,
      };
    },
  };
}

export default defineConfig({
  plugins: [tscDecoratorMetadataPlugin()],
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['test/**/*.e2e-spec.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
