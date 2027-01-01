const net = require('node:net');
const tls = require('node:tls');
const { randomUUID } = require('node:crypto');
const env = require('../config/env');

const MAX_OUTBOX = 50;
const outbox = [];

function recordOutbox(entry) {
  outbox.push(entry);
  if (outbox.length > MAX_OUTBOX) outbox.splice(0, outbox.length - MAX_OUTBOX);
}

function stripHeaderControls(str) {
  return String(str || '').replace(/[\r\n\x00]+/g, ' ').trim();
}

function extractAddress(raw) {
  const clean = stripHeaderControls(raw);
  const match = clean.match(/<([^>\s]+)>/);
  return (match ? match[1] : clean).trim();
}

function encodeHeaderWord(value) {
  const clean = stripHeaderControls(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function formatFromHeader(rawFrom) {
  const clean = stripHeaderControls(rawFrom);
  const match = clean.match(/^(.*?)<([^>\s]+)>$/);
  if (!match) return extractAddress(clean);
  const display = match[1].trim().replace(/^["']|["']$/g, '');
  const addr = match[2].trim();
  if (!display) return `<${addr}>`;
  return `${encodeHeaderWord(display)} <${addr}>`;
}

function normalizeSmtpBody(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\r\n');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Zero-dependency SMTP client supporting implicit TLS (port 465) and
 * STARTTLS (port 587) with AUTH LOGIN and AUTH PLAIN fallback — works with
 * Gmail App Passwords, GoDaddy, Hostinger, Zoho, Amazon SES, and standard SMTP relays.
 */
function sendViaSmtp({ host, port, secure, user, pass, from, to, subject, text, html, tlsOptions = {} }) {
  return new Promise((resolve, reject) => {
    const boundary = `arogyadisha_${randomUUID().replace(/-/g, '')}`;
    const fromAddr = extractAddress(from);
    const toAddr = extractAddress(to);
    const ehloHost = (fromAddr.split('@')[1] || 'arogyadisha.com').replace(/[^a-zA-Z0-9.-]/g, '') || 'arogyadisha.com';
    const messageId = `<${randomUUID()}@${ehloHost}>`;

    if (!fromAddr || !toAddr) {
      reject(new Error('SMTP requires valid sender and recipient email addresses.'));
      return;
    }

    const rawMime = [
      `From: ${formatFromHeader(from)}`,
      `To: <${toAddr}>`,
      `Subject: ${encodeHeaderWord(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      normalizeSmtpBody(text),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: 8bit',
      '',
      normalizeSmtpBody(html),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');

    // RFC 5321 dot-stuffing: any line beginning with '.' must be prefixed with an extra '.'
    const message = normalizeSmtpBody(rawMime).replace(/(^|\r\n)\./g, '$1..');

    let socket = secure
      ? tls.connect({ host, port, servername: host, timeout: 15000, ...tlsOptions })
      : net.connect({ host, port, timeout: 15000 });

    let buffer = '';
    let settled = false;
    let upgrading = false;
    const queue = [];
    const pendingResponses = [];

    const fail = (err) => {
      if (settled) return;
      settled = true;
      while (queue.length > 0) {
        const waiter = queue.shift();
        waiter.rej(err);
      }
      try {
        socket.destroy();
      } catch {
        // ignore destroy errors
      }
      reject(err);
    };

    const done = (val) => {
      if (settled) return;
      settled = true;
      try {
        socket.end();
      } catch {
        // ignore end errors
      }
      resolve(val);
    };

    const readResponse = () => {
      if (pendingResponses.length > 0) {
        return Promise.resolve(pendingResponses.shift());
      }
      if (settled) {
        return Promise.reject(new Error('SMTP connection already closed'));
      }
      return new Promise((res, rej) => {
        queue.push({ res, rej });
      });
    };

    const onData = (chunk) => {
      if (upgrading || settled) return;
      buffer += chunk.toString('utf8');
      while (buffer.includes('\r\n')) {
        const lines = buffer.split('\r\n');
        let endIdx = -1;
        for (let i = 0; i < lines.length - 1; i++) {
          if (/^\d{3} /.test(lines[i])) {
            endIdx = i;
            break;
          }
        }
        if (endIdx === -1) break;
        const responseText = lines.slice(0, endIdx + 1).join('\r\n');
        buffer = lines.slice(endIdx + 1).join('\r\n');
        const code = parseInt(responseText.slice(0, 3), 10);
        const resp = { code, text: responseText };
        const waiter = queue.shift();
        if (waiter) waiter.res(resp);
        else pendingResponses.push(resp);
      }
    };

    const onError = (err) => fail(new Error(`SMTP error: ${err.message}`));
    const onTimeout = () => fail(new Error('SMTP connection timed out'));
    const onClose = () => {
      if (!settled && !upgrading) {
        fail(new Error('SMTP connection closed unexpectedly'));
      }
    };

    const attachListeners = (sock) => {
      sock.on('data', onData);
      sock.on('error', onError);
      sock.on('timeout', onTimeout);
      sock.on('close', onClose);
      sock.on('end', onClose);
    };

    const detachListeners = (sock) => {
      sock.off('data', onData);
      sock.off('error', onError);
      sock.off('timeout', onTimeout);
      sock.off('close', onClose);
      sock.off('end', onClose);
    };

    attachListeners(socket);

    const cmd = async (line, expectedCodes) => {
      if (line !== null) socket.write(`${line}\r\n`);
      const resp = await readResponse();
      if (!expectedCodes.includes(resp.code)) {
        const err = new Error(`SMTP rejected command (${resp.code}): ${resp.text}`);
        err.smtpCode = resp.code;
        throw err;
      }
      return resp;
    };

    const upgradeToStartTls = () =>
      new Promise((res, rej) => {
        upgrading = true;
        const rawSocket = socket;
        detachListeners(rawSocket);
        rawSocket.pause();
        buffer = '';
        pendingResponses.length = 0;

        const tlsSocket = tls.connect({
          socket: rawSocket,
          servername: host,
          timeout: 15000,
          ...tlsOptions,
        });

        const cleanupHandshake = () => {
          tlsSocket.off('secureConnect', onSecure);
          tlsSocket.off('error', onHandshakeErr);
          tlsSocket.off('timeout', onHandshakeTimeout);
          tlsSocket.off('close', onHandshakeClose);
        };

        const onSecure = () => {
          cleanupHandshake();
          upgrading = false;
          socket = tlsSocket;
          attachListeners(socket);
          res(socket);
        };
        const onHandshakeErr = (err) => {
          cleanupHandshake();
          upgrading = false;
          rej(new Error(`SMTP STARTTLS handshake failed: ${err.message}`));
        };
        const onHandshakeTimeout = () => {
          cleanupHandshake();
          upgrading = false;
          rej(new Error('SMTP STARTTLS handshake timed out'));
        };
        const onHandshakeClose = () => {
          cleanupHandshake();
          upgrading = false;
          rej(new Error('SMTP connection closed during STARTTLS handshake'));
        };

        tlsSocket.once('secureConnect', onSecure);
        tlsSocket.once('error', onHandshakeErr);
        tlsSocket.once('timeout', onHandshakeTimeout);
        tlsSocket.once('close', onHandshakeClose);
      });

    (async () => {
      try {
        await cmd(null, [220]);
        let ehloResp = await cmd(`EHLO ${ehloHost}`, [250]);

        if (!secure) {
          await cmd('STARTTLS', [220]);
          await upgradeToStartTls();
          ehloResp = await cmd(`EHLO ${ehloHost}`, [250]);
        }

        if (user && pass) {
          const authLine = String(ehloResp?.text || '').toUpperCase();
          const supportsPlain = /\bAUTH\b[^\r\n]*\bPLAIN\b/.test(authLine);
          const supportsLogin = /\bAUTH\b[^\r\n]*\bLOGIN\b/.test(authLine);

          if (supportsPlain && !supportsLogin) {
            const plainToken = Buffer.from(`\u0000${user}\u0000${pass}`, 'utf8').toString('base64');
            await cmd(`AUTH PLAIN ${plainToken}`, [235]);
          } else {
            try {
              await cmd('AUTH LOGIN', [334]);
              await cmd(Buffer.from(user, 'utf8').toString('base64'), [334]);
              await cmd(Buffer.from(pass, 'utf8').toString('base64'), [235]);
            } catch (authErr) {
              if (authErr.smtpCode === 504 || authErr.smtpCode === 502) {
                const plainToken = Buffer.from(`\u0000${user}\u0000${pass}`, 'utf8').toString('base64');
                await cmd(`AUTH PLAIN ${plainToken}`, [235]);
              } else {
                throw authErr;
              }
            }
          }
        }

        await cmd(`MAIL FROM:<${fromAddr}>`, [250]);
        await cmd(`RCPT TO:<${toAddr}>`, [250, 251]);
        await cmd('DATA', [354]);
        socket.write(`${message}\r\n.\r\n`);
        const dataResp = await readResponse();
        if (dataResp.code !== 250) {
          throw new Error(`SMTP DATA rejected (${dataResp.code}): ${dataResp.text}`);
        }
        await cmd('QUIT', [221, 250]).catch(() => {});
        done({ provider: 'smtp', mocked: false });
      } catch (err) {
        fail(err);
      }
    })();
  });
}

async function sendViaResend({ apiKey, from, to, subject, text, html }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Resend API error (${res.status}): ${body.message || JSON.stringify(body)}`);
  }
  return { provider: 'resend', mocked: false, id: body.id };
}

function isEmailProviderConfigured() {
  return Boolean(
    env.email?.resendApiKey ||
    (env.email?.smtpHost && env.email?.smtpUser && env.email?.smtpPass)
  );
}

async function sendPasswordResetEmail(to, { code, name, role }) {
  const roleLabel = role === 'DOCTOR' ? 'Doctor Portal' : 'Patient Portal';
  const greetingName = name ? escapeHtml(name) : role === 'DOCTOR' ? 'Doctor' : 'Patient';
  const subject = 'ArogyaDisha - Your Password Reset Verification Code';
  const text = [
    `Hello ${name || (role === 'DOCTOR' ? 'Doctor' : 'Patient')},`,
    '',
    `We received a request to reset your ArogyaDisha (${roleLabel}) password.`,
    '',
    `Your 6-digit verification code is: ${code}`,
    '',
    'This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.',
    '',
    '- ArogyaDisha Healthcare Platform',
    'https://arogyadisha.com',
  ].join('\r\n');

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f0f9ff;border-radius:16px;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #bae6fd;border-radius:14px;padding:24px;">
        <div style="font-size:20px;font-weight:800;margin-bottom:4px;">
          <span style="color:#0056B3;">Arogya</span><span style="color:#BE0909;">Disha</span>
        </div>
        <div style="font-size:12px;color:#0369a1;font-weight:600;margin-bottom:18px;">${roleLabel} &middot; Password Recovery</div>
        <p style="font-size:14px;margin:0 0 12px;">Hello <strong>${greetingName}</strong>,</p>
        <p style="font-size:14px;line-height:1.5;color:#334155;margin:0 0 18px;">
          Use the 6-digit verification code below to reset and regenerate your ArogyaDisha account password:
        </p>
        <div style="text-align:center;background:#e0f2fe;border:1px dashed #0284c7;border-radius:12px;padding:16px;margin:0 0 18px;">
          <div style="font-size:30px;font-weight:800;letter-spacing:8px;color:#0c4a6e;font-family:monospace;">${escapeHtml(code)}</div>
        </div>
        <p style="font-size:12px;color:#64748b;margin:0;">
          This code expires in <strong>15 minutes</strong>. If you did not request this, please ignore this email.
        </p>
      </div>
    </div>
  `;

  if (env.nodeEnv === 'test' || !isEmailProviderConfigured()) {
    recordOutbox({ to, subject, code, at: new Date().toISOString() });
    if (env.nodeEnv !== 'production') {
      // eslint-disable-next-line no-console
      console.log(`[ArogyaDisha Email] Password reset code for ${to}: ${code}`);
    }
    return { mocked: true, configured: isEmailProviderConfigured(), id: `mock_email_${Date.now()}` };
  }

  if (env.email.resendApiKey) {
    return sendViaResend({
      apiKey: env.email.resendApiKey,
      from: env.email.from,
      to,
      subject,
      text,
      html,
    });
  }

  return sendViaSmtp({
    host: env.email.smtpHost,
    port: env.email.smtpPort,
    secure: env.email.smtpSecure,
    user: env.email.smtpUser,
    pass: env.email.smtpPass,
    from: env.email.from,
    to,
    subject,
    text,
    html,
  });
}

module.exports = {
  sendPasswordResetEmail,
  sendViaSmtp,
  isEmailProviderConfigured,
  _outbox: outbox,
};
