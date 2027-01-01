// Loaded before each test file. Forces safe, deterministic settings
// regardless of what a developer's local .env happens to contain.
process.env.NODE_ENV = 'test';
process.env.MOCK_INTEGRATIONS = 'true';
process.env.MOCK_PAYMENT = 'true';
process.env.MOCK_VIDEO = 'true';
process.env.MOCK_STORAGE = 'true';
process.env.MOCK_GEN_AI = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.JOIN_CALL_WINDOW_MINUTES_BEFORE = '15';
process.env.JOIN_CALL_WINDOW_MINUTES_AFTER = '120';
require('dotenv').config();

// Redirect Prisma at a SEPARATE database for the test run so automated tests
// never mutate rows in your local development database.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
} else {
  // eslint-disable-next-line no-console
  console.warn(
    '[tests] TEST_DATABASE_URL is not set - falling back to DATABASE_URL. ' +
      'Tests will write into your dev database. Set TEST_DATABASE_URL in .env to avoid this.'
  );
}
