const env = require('../config/env');
const prisma = require('../db/prisma');
const { verifySession, isSessionRevoked } = require('../middleware/auth');
const { consultationRole, consultationWindow } = require('../utils/consultationAccess');

let ioInstance = null;
const pendingConsultationJoins = new Map();

/** Manual cookie-header parse - avoids pulling in a dependency for one lookup. */
function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

/**
 * Real-time slot availability. Clients join a room per doctor+date
 * ("doctor:<id>:<yyyy-mm-dd>") while viewing that doctor's slot picker;
 * the server broadcasts to that room whenever a slot is locked, released,
 * or booked, so competing patients see availability change immediately
 * without polling.
 *
 * Every REST endpoint that exposes this same data (GET /api/doctors/:id/slots)
 * requires a valid session - the socket handshake is held to the same bar,
 * using the identical session cookie, so this channel is never an
 * unauthenticated side door into scheduling activity.
 */
function isAllowedSocketOrigin(req, corsOrigin) {
  const origin = req.headers.origin;
  if (!origin || corsOrigin === true) return true;
  const allowedList = [].concat(corsOrigin);
  if (allowedList.includes(origin)) return true;
  try {
    const incoming = new URL(origin);
    const altHost = incoming.hostname.startsWith('www.')
      ? incoming.hostname.slice(4)
      : `www.${incoming.hostname}`;
    const altOrigin = `${incoming.protocol}//${altHost}${incoming.port ? `:${incoming.port}` : ''}`;
    if (allowedList.includes(altOrigin)) return true;
    if (env.nodeEnv !== 'production') {
      if (
        incoming.hostname === 'localhost' ||
        incoming.hostname === '127.0.0.1' ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname) ||
        /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname) ||
        /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname)
      ) {
        return true;
      }
    }
  } catch {
    // ignore malformed origin
  }
  const host = req.headers.host;
  if (host) {
    const proto = (req.headers['x-forwarded-proto'] || (req.socket?.encrypted ? 'https' : 'http')).split(',')[0].trim();
    if (origin === `${proto}://${host}`) return true;
  }
  return false;
}

function isAllowedOriginValue(origin, allowed) {
  if (!origin) return true;
  const allowedList = Array.isArray(allowed) ? allowed : [allowed];
  if (allowedList.includes(origin)) return true;
  try {
    const incoming = new URL(origin);
    const altHost = incoming.hostname.startsWith('www.')
      ? incoming.hostname.slice(4)
      : `www.${incoming.hostname}`;
    const altOrigin = `${incoming.protocol}//${altHost}${incoming.port ? `:${incoming.port}` : ''}`;
    if (allowedList.includes(altOrigin)) return true;
    if (env.nodeEnv !== 'production') {
      if (
        incoming.hostname === 'localhost' ||
        incoming.hostname === '127.0.0.1' ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname) ||
        /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname) ||
        /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(incoming.hostname)
      ) {
        return true;
      }
    }
  } catch {
    // ignore malformed origin
  }
  return false;
}

const MAX_SLOT_ROOMS_PER_SOCKET = 25;

function initIo(server, corsOrigin) {
  // eslint-disable-next-line global-require
  const { Server } = require('socket.io');
  ioInstance = new Server(server, {
    cors: {
      origin(origin, callback) {
        if (isAllowedOriginValue(origin, corsOrigin)) return callback(null, Boolean(origin));
        return callback(null, false);
      },
      credentials: true,
    },
    allowRequest(req, accept) {
      accept(null, isAllowedSocketOrigin(req, corsOrigin));
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const authHeader = String(socket.handshake.headers?.authorization || '').trim();
      const bearerToken = /^Bearer\s+/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, '').trim() : null;
      const token =
        readCookie(socket.handshake.headers.cookie, env.sessionCookieName) ||
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token.trim()) ||
        bearerToken;
      if (token) {
        const session = await verifySession(token);
        if (session) {
          socket.account = await prisma.account.findUnique({ where: { id: session.accountId } });
          if (socket.account) socket.data.session = session;
        }
      }
    } catch {
      // Authorization is enforced when a socket subscribes or joins.
    }
    next();
  });

  ioInstance.on('connection', (socket) => {
    let sessionTimer;
    if (socket.data.session) {
      socket.join('session:' + socket.data.session.id);
      socket.join('account:' + socket.account.id);
      const remaining = Math.max(0, +socket.data.session.expiresAt - Date.now());
      sessionTimer = setTimeout(() => socket.disconnect(true), remaining);
    }
    // ---- Slot availability subscriptions ----
    socket.on('slots:subscribe', async (payload) => {
      const { doctorId, date } = payload || {};
      if (!socket.account || !socket.data.session) return;
      if (typeof doctorId !== 'string' || !doctorId || doctorId.length > 64) return;
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      if (+socket.data.session.expiresAt <= Date.now() || await isSessionRevoked(socket.data.session.id)) {
        socket.disconnect(true);
        return;
      }
      const room = `doctor:${doctorId}:${date}`;
      const slotRooms = [...socket.rooms].filter((r) => r.startsWith('doctor:'));
      if (!socket.rooms.has(room) && slotRooms.length >= MAX_SLOT_ROOMS_PER_SOCKET) return;
      socket.join(room);
    });
    socket.on('slots:unsubscribe', (payload) => {
      const { doctorId, date } = payload || {};
      if (typeof doctorId === 'string' && typeof date === 'string' && doctorId && date) {
        socket.leave(`doctor:${doctorId}:${date}`);
      }
    });

    let consultation = null;
    let joinAttempt = 0;
    let expiryTimer;

    const leaveConsultation = () => {
      joinAttempt += 1;
      if (!consultation) return;
      const { room, info } = consultation;
      consultation = null;
      clearTimeout(expiryTimer);
      expiryTimer = null;
      delete socket.data.consultationPeer;
      delete socket.data.consultationPatientId;
      delete socket.data.leaveConsultation;
      socket.leave(room);
      socket.to(room).emit('consultation:peer_left', { socketId: socket.id, senderInfo: info });
    };

    socket.on('consultation:join', async (payload) => {
      const { appointmentId } = payload || {};
      if (typeof appointmentId !== 'string' || !appointmentId) return;
      const attempt = ++joinAttempt;
      const pending = pendingConsultationJoins.get(appointmentId) || { count: 0, closed: false };
      pending.count += 1;
      pendingConsultationJoins.set(appointmentId, pending);
      try {
        const session = socket.data.session;
        const freshAccount = session
          ? await prisma.account.findUnique({ where: { id: session.accountId } })
          : null;
        socket.account = freshAccount;
        const appointment = freshAccount && await prisma.appointment.findUnique({
          where: { id: appointmentId },
          select: {
            mode: true,
            status: true,
            patientId: true,
            payment: { select: { status: true, gateway: true, amount: true } },
            slot: { select: { start: true } },
            doctor: { select: { accountId: true, name: true, active: true } },
            patient: { select: { accountId: true, name: true } },
          },
        });
        if (!socket.connected || attempt !== joinAttempt) return;
        const role = consultationRole(freshAccount, appointment);
        if (!role || !session || +session.expiresAt <= Date.now() || await isSessionRevoked(session.id)) {
          socket.emit('consultation:join_error', { message: 'You are not authorized to join this consultation.' });
          return;
        }
        if (freshAccount.acceptedPolicyAt === null) {
          socket.emit('consultation:join_error', {
            message: 'Please accept the Privacy Policy and Teleconsultation Terms before joining a consultation.',
          });
          return;
        }
        if (!socket.connected || attempt !== joinAttempt) return;
        const { ready, closesAt } = consultationWindow(appointment);
        if (!ready || pending.closed) {
          socket.emit('consultation:join_error', { message: 'The consultation is outside its joining window or has ended.' });
          return;
        }

        const room = 'consultation:' + appointmentId;
        if (consultation?.room === room && socket.rooms.has(room)) return;
        const roomSocketIds = Array.from(ioInstance.sockets.adapter.rooms.get(room) || []);
        for (const existingId of roomSocketIds) {
          if (existingId === socket.id) continue;
          const existingSock = ioInstance.sockets.sockets.get(existingId);
          const existingPeer = existingSock?.data?.consultationPeer;
          if (!existingPeer || existingPeer.role !== role) continue;
          if (existingPeer.accountId === freshAccount.id) {
            // Same user refreshed or reconnected from a newer tab/device:
            // gracefully supersede the stale socket instead of locking them out.
            existingSock.emit('consultation:ended', {
              completed: false,
              replaced: true,
              message: 'You rejoined this consultation from another tab or device.',
            });
            if (typeof existingSock.data?.leaveConsultation === 'function') {
              existingSock.data.leaveConsultation();
            } else {
              existingSock.leave(room);
            }
          } else {
            socket.emit('consultation:join_error', { message: 'Another participant with this role is already in the room.' });
            return;
          }
        }
        const peers = Array.from(ioInstance.sockets.adapter.rooms.get(room) || [], (id) =>
          ioInstance.sockets.sockets.get(id)?.data.consultationPeer
        ).filter(Boolean);
        leaveConsultation();
        const info = {
          role,
          name: role === 'DOCTOR' ? appointment.doctor.name : appointment.patient.name,
          socketId: socket.id,
          accountId: freshAccount.id,
          appointmentId,
        };
        socket.join(room);
        consultation = { room, info };
        socket.data.consultationPeer = info;
        socket.data.consultationPatientId = appointment.patientId;
        socket.data.leaveConsultation = leaveConsultation;
        const expiresAt = Math.min(+closesAt, +session.expiresAt);
        expiryTimer = setTimeout(() => {
          if (socket.rooms.has(room)) {
            socket.emit('consultation:ended', {
              completed: false,
              message: expiresAt < +closesAt ? 'Your session has expired.' : 'The consultation time has ended.',
            });
          }
          leaveConsultation();
        }, Math.max(0, expiresAt - Date.now()));
        socket.to(room).emit('consultation:peer_joined', info);
        socket.emit('consultation:room_peers', { peers });
      } catch (err) {
        if (socket.connected && attempt === joinAttempt) {
          const message = err?.status && err.status < 500
            ? err.message
            : 'Could not join the consultation. Please try again.';
          socket.emit('consultation:join_error', { message });
        }
      } finally {
        pending.count -= 1;
        if (!pending.count) pendingConsultationJoins.delete(appointmentId);
      }
    });

    socket.on('consultation:signal', (payload) => {
      const { to, signal, appointmentId } = payload || {};
      if (!consultation || !socket.rooms.has(consultation.room) || consultation.info.appointmentId !== appointmentId || !signal) return;
      const target = ioInstance.sockets.sockets.get(to);
      if (!target?.rooms.has(consultation.room) || target.data.consultationPeer?.role === consultation.info.role) return;
      target.emit('consultation:signal', { from: socket.id, signal, senderInfo: consultation.info });
    });

    socket.on('consultation:state', (payload) => {
      const { appointmentId, state } = payload || {};
      if (!consultation || !socket.rooms.has(consultation.room) || consultation.info.appointmentId !== appointmentId || !state) return;
      socket.to(consultation.room).emit('consultation:peer_state', {
        from: socket.id,
        state,
        senderInfo: consultation.info,
      });
    });

    socket.on('consultation:leave', leaveConsultation);
    socket.on('disconnect', () => {
      clearTimeout(sessionTimer);
      leaveConsultation();
    });
  });

  return ioInstance;
}

function dateKey(d) {
  // Format in Asia/Kolkata (IST) to match GET /doctors/:id/slots and frontend local date rooms.
  const date = new Date(d);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function broadcastSlotChange(doctorId, slotStart, payload) {
  if (!ioInstance) return;
  ioInstance.to(`doctor:${doctorId}:${dateKey(slotStart)}`).emit('slot:update', payload);
}

function broadcastConsultationEvent(appointmentId, event, payload) {
  if (!ioInstance || !appointmentId) return;
  ioInstance.to('consultation:' + appointmentId).emit(event, payload);
}

function broadcastConsultationEventToRole(appointmentId, role, event, payload) {
  if (!ioInstance || !appointmentId || !role) return;
  const roomName = 'consultation:' + appointmentId;
  const socketIds = ioInstance.sockets.adapter.rooms.get(roomName);
  if (!socketIds) return;
  for (const id of socketIds) {
    const sock = ioInstance.sockets.sockets.get(id);
    if (sock?.data?.consultationPeer?.role === role) {
      sock.emit(event, payload);
    }
  }
}

function endConsultationRoom(appointmentId, outcome = { completed: true }) {
  const pending = pendingConsultationJoins.get(appointmentId);
  if (pending) pending.closed = true;
  if (!ioInstance) return;
  const roomName = 'consultation:' + appointmentId;
  const socketIds = Array.from(ioInstance.sockets.adapter.rooms.get(roomName) || []);
  ioInstance.in(roomName).emit('consultation:ended', outcome);
  for (const id of socketIds) {
    const sock = ioInstance.sockets.sockets.get(id);
    if (typeof sock?.data?.leaveConsultation === 'function') {
      sock.data.leaveConsultation();
    } else if (sock) {
      sock.leave(roomName);
    }
  }
}

function disconnectSession(sessionId) {
  if (!ioInstance) return;
  const sockets = ioInstance.in('session:' + sessionId);
  sockets.emit('session:revoked');
  sockets.disconnectSockets(true);
}

function disconnectAccountConsultations(accountId, message = 'This consultation has ended.') {
  if (!ioInstance || !accountId) return;
  const affectedAppointmentIds = new Set();
  for (const sock of ioInstance.sockets.sockets.values()) {
    const peer = sock.data?.consultationPeer;
    if (peer?.accountId === accountId && peer?.appointmentId) {
      affectedAppointmentIds.add(peer.appointmentId);
    }
  }
  for (const appointmentId of affectedAppointmentIds) {
    endConsultationRoom(appointmentId, { completed: false, message });
  }
  const accountSockets = ioInstance.in('account:' + accountId);
  accountSockets.emit('session:revoked');
  accountSockets.disconnectSockets(true);
}

function broadcastPatientVitalsChange(patientId) {
  if (!ioInstance) return;
  const rooms = new Set();
  for (const socket of ioInstance.sockets.sockets.values()) {
    const room = 'consultation:' + socket.data.consultationPeer?.appointmentId;
    if (socket.data.consultationPatientId === patientId && socket.rooms.has(room)) rooms.add(room);
  }
  if (rooms.size) ioInstance.to([...rooms]).emit('consultation:vitals_update');
}

function broadcastPatientProfileChange(accountId, patientId) {
  ioInstance?.to('account:' + accountId).emit('patient:profile-updated', { accountId, patientId });
}

module.exports = {
  initIo,
  broadcastSlotChange,
  broadcastConsultationEvent,
  broadcastConsultationEventToRole,
  endConsultationRoom,
  disconnectSession,
  disconnectAccountConsultations,
  broadcastPatientVitalsChange,
  broadcastPatientProfileChange,
};
