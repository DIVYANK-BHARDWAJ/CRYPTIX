import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../apps/api/src/app.module';
import { ContentGenerationService } from '../apps/api/src/admin/services/content-generation.service';
import { ReadinessService } from '../apps/api/src/events/readiness.service';

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

async function main() {
  const command = process.argv[2];
  const eventId = parseArg('eventId');

  if (!command || !eventId) {
    console.error('Usage: ts-node scripts/content-cli.ts <import|generate|verify|readiness> --eventId=<uuid>');
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const contentService = app.get(ContentGenerationService);
    const readinessService = app.get(ReadinessService);

    switch (command) {
      case 'import': {
        const res = await contentService.importProductionBank(eventId);
        console.log(JSON.stringify(res, null, 2));
        break;
      }
      case 'generate': {
        const regenerate = process.argv.includes('--regenerate');
        const job = await contentService.generateVariantsForEvent(eventId, undefined, { regenerate });
        console.log(JSON.stringify(job, null, 2));
        break;
      }
      case 'verify': {
        const res = await contentService.verifyEventResources(eventId);
        console.log(JSON.stringify(res, null, 2));
        break;
      }
      case 'readiness': {
        const report = await readinessService.evaluateReadiness(eventId);
        console.log(JSON.stringify(report, null, 2));
        if (!report.ready) process.exitCode = 2;
        break;
      }
      default:
        console.error(`Unknown command: ${command}`);
        process.exit(1);
    }
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
