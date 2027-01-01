/**
 * One-command email delivery verification script for production VPS / local setup.
 * Usage: node scripts/test-email.js recipient@example.com
 */
const env = require('../src/config/env');
const { isEmailProviderConfigured, sendPasswordResetEmail } = require('../src/integrations/email');
const { isValidEmail } = require('../src/utils/email');

const target = process.argv[2];

(async () => {
  if (!target || !isValidEmail(target)) {
    console.error('Usage: node scripts/test-email.js your-email@example.com');
    process.exit(1);
  }

  console.log('NODE_ENV:', env.nodeEnv);
  console.log('Provider configured:', isEmailProviderConfigured());
  if (env.email.resendApiKey) {
    console.log('Active provider: Resend API');
  } else if (env.email.smtpHost) {
    console.log(`Active provider: SMTP (${env.email.smtpHost}:${env.email.smtpPort}, secure=${env.email.smtpSecure})`);
  } else {
    console.log('Active provider: None (dev mock mode)');
  }
  console.log('From:', env.email.from);

  try {
    const result = await sendPasswordResetEmail(target, {
      code: '123456',
      name: 'ArogyaDisha Test',
      role: 'DOCTOR',
    });
    console.log('Email test result:', JSON.stringify(result));
  } catch (err) {
    console.error('Email delivery failed:', err.message);
    process.exit(1);
  }
})();
