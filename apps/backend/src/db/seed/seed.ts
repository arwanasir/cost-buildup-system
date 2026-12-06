import { seedReferenceData } from './reference';
import { seedTariffAndFxData } from './tariffs';

async function main() {
  const seedType = process.argv[2];

  console.log(
    ` Running database seed sequence (Type: ${seedType || 'default'})...\n`,
  );
  const production = process.env.NODE_ENV === 'production';
  if (production && (seedType === 'demo' || seedType === 'perf')) {
    throw new Error(
      `Refusing to seed "${seedType}" data when NODE_ENV=production.`,
    );
  }
  await seedReferenceData();
  await seedTariffAndFxData();

  if (production) {
    // Production gets reference data and the first admin only.
  } else if (seedType === 'perf') {
    // Loaded lazily: these use dev-only libraries that the production image omits.
    const { seedPerfData } = await import('./perf');
    await seedPerfData();
  } else {
    const { seedDemoData } = await import('./demo');
    await seedDemoData();
  }

  console.log('\n Database seeding completed successfully!');
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(' Database seeding failed:', err);
    process.exit(1);
  });
