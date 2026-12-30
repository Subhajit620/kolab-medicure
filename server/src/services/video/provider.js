const env = require('../../config/env');

/**
 * Daily.co / WebRTC Video Provider Implementation
 */
class DailyVideoProvider {
  constructor() {
    this.apiKey = process.env.VIDEO_API_KEY || env.daily?.apiKey || '';
    const rawDomain = process.env.VIDEO_BASE_URL || env.daily?.domain || 'arogyadisha.daily.co';
    this.domain = String(rawDomain).replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    this.isMock = env.mock.video || !this.apiKey;
  }

  async createMeeting(appointment) {
    const compactId = String(appointment.id).replace(/[^a-zA-Z0-9]/g, '');
    const meetingId = `room_${compactId}`;
    const roomName = `arogyadisha-${compactId}`;
    const startTime = appointment.slot?.start || appointment.createdAt || new Date();

    if (this.isMock) {
      const origin = (env.clientOrigin || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
      const meetingUrl = `${origin}/consultation/${encodeURIComponent(appointment.id)}`;
      return {
        meetingId,
        roomName,
        meetingUrl,
        provider: 'mock',
      };
    }

    const expTimestamp = Math.floor(new Date(startTime).getTime() / 1000) + 3 * 60 * 60; // 3 hours after start

    const res = await fetch('https://api.daily.co/v1/rooms', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: roomName,
        privacy: 'private',
        properties: {
          exp: expTimestamp,
          enable_chat: true,
          enable_screenshare: true,
          start_video_off: false,
          start_audio_off: false,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(`Daily.co video room creation failed: ${res.status} ${JSON.stringify(errBody)}`);
    }

    const room = await res.json();
    return {
      meetingId: room.id || meetingId,
      roomName: room.name || roomName,
      meetingUrl: room.url || `https://${this.domain}/${encodeURIComponent(roomName)}`,
      provider: 'daily',
    };
  }

  async getMeeting(roomName) {
    if (this.isMock) {
      return { roomName, active: true };
    }
    const res = await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async endMeeting(roomName) {
    if (this.isMock) return { success: true };
    const res = await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    return { success: res.ok };
  }
}

module.exports = { DailyVideoProvider };
