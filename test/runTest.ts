/**
 * test/runTest.ts
 * Master automated test runner for TesselForge.
 * Executes all test suites across Tiers 1-4 and reports structured pass/fail metrics.
 */
import { run } from 'node:test';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spec } from 'node:test/reporters';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  console.log('===============================================================');
  console.log('   TesselForge 3D Studio — Automated Test Runner (Tiers 1-4)    ');
  console.log('===============================================================\n');

  const suiteFiles = [
    path.join(__dirname, 'suite', 'core.test.ts'),
    path.join(__dirname, 'suite', 'viewport.test.ts'),
    path.join(__dirname, 'suite', 'authoringTools.test.ts'),
    path.join(__dirname, 'suite', 'gemini.test.ts'),
    path.join(__dirname, 'suite', 'huggingface.test.ts'),
    path.join(__dirname, 'suite', 'optimization.test.ts'),
    path.join(__dirname, 'suite', 'mcp.test.ts'),
    path.join(__dirname, 'suite', 'm1_stress.test.ts'),
    path.join(__dirname, 'suite', 'challenger_gen2_empirical.test.ts'),
    path.join(__dirname, 'suite', 'vuln_proof.test.ts'),
    path.join(__dirname, 'suite', 'm2_challenger_empirical.test.ts'),
    path.join(__dirname, 'suite', 'e2e.test.ts'),
    path.join(__dirname, 'suite', 'reviewRegressions.test.ts'),
    path.join(__dirname, 'suite', 'stdioRuntime.test.ts'),
    path.join(__dirname, 'suite', 'ideViewport.test.ts'),
    path.join(__dirname, 'suite', 'skills.test.ts')
  ];

  console.log(`Executing ${suiteFiles.length} test suites:\n`);
  for (const sf of suiteFiles) {
    console.log(`  • ${path.relative(process.cwd(), sf)}`);
  }
  console.log('\n---------------------------------------------------------------\n');

  const testStream = run({
    files: suiteFiles,
    concurrency: false
  });

  testStream.compose(new spec()).pipe(process.stdout);

  testStream.on('test:fail', () => {
    process.exitCode = 1;
  });
}

main().catch((err) => {
  console.error('Fatal error running tests:', err);
  process.exit(1);
});
