/**
 * Validates the environment before anything else runs, so a missing or invalid
 * setting stops a hosted start immediately (instead of after migrations and
 * the seed):  node dist/src/config/check-env.js
 */
import { envValidationSchema } from './env.validation';

const { error } = envValidationSchema.validate(process.env, {
  allowUnknown: true,
  abortEarly: false,
});

if (error) {
  console.error('Configuration problem(s):');
  for (const detail of error.details) {
    console.error(` - ${detail.message}`);
  }
  process.exit(1);
}
console.log('Configuration is valid.');
