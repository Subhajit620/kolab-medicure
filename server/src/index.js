const http = require('http');
const { execSync } = require('child_process');
const { createApp } = require('./app');
const env = require('./config/env');
const { initIo } = require('./realtime/io');
const { startSlotSweeper } = require('./jobs/slotSweeper');
const { startReminderJob } = require('./jobs/reminderJob');

const app = createApp();
const server = http.createServer(app);

initIo(server, env.clientOrigins);
startSlotSweeper();
startReminderJob();

let retriedPortFree = false;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && !retriedPortFree && process.platform === 'win32' && env.nodeEnv === 'development') {
    retriedPortFree = true;
    try {
      const out = execSync('netstat -ano', { encoding: 'utf8' });
      const portSuffix = `:${env.port}`;
      const lines = out.split(/\r?\n/).filter((l) => {
        const parts = l.trim().split(/\s+/);
        return parts.length >= 5 && parts[3] === 'LISTENING' && parts[1].endsWith(portSuffix);
      });
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const pid = parseInt(parts[parts.length - 1], 10);
        if (pid && pid !== process.pid) {
          execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
        }
      }
      setTimeout(() => {
        server.listen(env.port, '0.0.0.0');
      }, 500);
      return;
    } catch {
      // fall through to log
    }
  }
  // eslint-disable-next-line no-console
  console.error(`[server] Failed to bind port ${env.port}:`, err.message);
  process.exit(1);
});

server.listen(env.port, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(`ArogyaDisha Teleconsult API listening on :${env.port} (${env.nodeEnv}, mockIntegrations=${env.mockIntegrations})`);
});

module.exports = server;
