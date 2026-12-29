import { useEffect, useRef, useState, useCallback } from 'react';
import { createConsultationSocket } from '../../api/socket';
import { createAudioMeter, playMessagePing } from './audioUtils';

const CONNECTION_TIMEOUT_MS = 30_000;
const DISCONNECT_ICE_RESTART_MS = 4_000;
const CALLEE_DISCONNECT_ICE_RESTART_MS = 5_500;

export function useConsultationWebRTC({
  appointmentId, role, iceServers, onConsultationEnded, onConsultationClosed, onPrescriptionIssued, onJoinError, onRoomJoined,
  onSessionEnded, onConnectionTimeout, onVitalsChanged,
}) {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);

  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);

  const [remotePeer, setRemotePeer] = useState(null);
  const [remoteState, setRemoteState] = useState({ muted: false, videoOff: false, handRaised: false });
  const [localVolume, setLocalVolume] = useState(0);
  const [remoteVolume, setRemoteVolume] = useState(0);

  const [connectionStatus, setConnectionStatus] = useState('connecting'); // connecting | connected | disconnected | ended
  const [mediaError, setMediaError] = useState('');
  const [inCallMessages, setInCallMessages] = useState([]);

  const pcRef = useRef(null);
  const targetSocketIdRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const audioSenderRef = useRef(null);
  const videoSenderRef = useRef(null);
  const sharingRequestRef = useRef(false);
  const callActiveRef = useRef(false);
  const localStateRef = useRef({});
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const socketRef = useRef(null);
  const timeoutRef = useRef(null);
  const disconnectRestartRef = useRef(null);
  const pendingPeerStateRef = useRef({});
  const roleRef = useRef(role);
  roleRef.current = role;
  const callbacksRef = useRef({});
  callbacksRef.current = {
    onConsultationEnded,
    onConsultationClosed,
    onPrescriptionIssued,
    onJoinError,
    onRoomJoined,
    onSessionEnded,
    onConnectionTimeout,
    onVitalsChanged,
  };

  const clearConnectionTimeout = useCallback(() => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  const clearDisconnectRestart = useCallback(() => {
    clearTimeout(disconnectRestartRef.current);
    disconnectRestartRef.current = null;
  }, []);

  const resetPeer = useCallback(() => {
    clearDisconnectRestart();
    const pc = pcRef.current;
    pcRef.current = null;
    targetSocketIdRef.current = null;
    audioSenderRef.current = null;
    videoSenderRef.current = null;
    pendingCandidatesRef.current = [];
    pc?.close();
    setRemotePeer(null);
    setRemoteStream(null);
    setRemoteState({ muted: false, videoOff: false, handRaised: false });
  }, [clearDisconnectRestart]);

  const stopMedia = useCallback(() => {
    callActiveRef.current = false;
    clearConnectionTimeout();
    clearDisconnectRestart();
    pendingPeerStateRef.current = {};
    if (socketRef.current?.connected) {
      socketRef.current.emit('consultation:leave');
    }
    socketRef.current?.disconnect();
    socketRef.current?.off();
    socketRef.current = null;
    resetPeer();
    for (const ref of [localStreamRef, screenStreamRef]) {
      ref.current?.getTracks().forEach((track) => track.stop());
      ref.current = null;
    }
    setLocalStream(null);
    setScreenStream(null);
    setIsScreenSharing(false);
    setHandRaised(false);
    setMediaError('');
    setInCallMessages([]);
  }, [clearConnectionTimeout, clearDisconnectRestart, resetPeer]);

  const endCall = useCallback(() => {
    stopMedia();
    setConnectionStatus('ended');
  }, [stopMedia]);

  const initCall = ({ stream, muted: initiallyMuted = false, videoOff: initiallyVideoOff = false }) => {
    if (callActiveRef.current) return;
    callActiveRef.current = true;
    setConnectionStatus('connecting');
    setMediaError('');
    setHandRaised(false);
    const localMedia = stream || new MediaStream();
    localStreamRef.current = localMedia;
    setLocalStream(localMedia);
    const initialState = {
      muted: initiallyMuted || !localMedia.getAudioTracks().length,
      videoOff: initiallyVideoOff || !localMedia.getVideoTracks().length,
      handRaised: false,
    };
    localStateRef.current = initialState;
    setMuted(initialState.muted);
    setVideoOff(initialState.videoOff);
    localMedia.getAudioTracks().forEach((track) => { track.enabled = !initialState.muted; });
    localMedia.getVideoTracks().forEach((track) => { track.enabled = !initialState.videoOff; });

    const socket = createConsultationSocket();
    socketRef.current = socket;
    const emitState = () => socket.emit('consultation:state', { appointmentId, state: localStateRef.current });
    const waitForConnection = () => {
      if (timeoutRef.current !== null) return;
      timeoutRef.current = setTimeout(() => {
        if (socketRef.current !== socket) return;
        endCall();
        callbacksRef.current.onConnectionTimeout?.();
      }, CONNECTION_TIMEOUT_MS);
    };

    function attachPeer(peer, caller) {
      if (peer.role === roleRef.current || pcRef.current) return;
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      targetSocketIdRef.current = peer.socketId;
      setRemotePeer(peer);
      if (pendingPeerStateRef.current[peer.socketId]) {
        const cached = pendingPeerStateRef.current[peer.socketId];
        delete pendingPeerStateRef.current[peer.socketId];
        setRemoteState((prev) => ({ ...prev, ...cached }));
      }
      setConnectionStatus('connecting');
      waitForConnection();

      const active = () => pcRef.current === pc && socket.connected;
      const signal = (payload) => {
        if (active()) socket.emit('consultation:signal', { appointmentId, to: peer.socketId, signal: payload });
      };
      const fail = () => {
        if (active()) setConnectionStatus('failed');
      };
      const sendOffer = async (options) => {
        try {
          if (!active() || pc.signalingState !== 'stable') return false;
          await pc.setLocalDescription(await pc.createOffer(options));
          signal({ sdp: pc.localDescription });
          return true;
        } catch {
          fail();
          return false;
        }
      };

      if (caller) {
        const audioTrack = localStreamRef.current?.getAudioTracks()[0];
        const videoTrack = screenStreamRef.current?.getVideoTracks()[0] || localStreamRef.current?.getVideoTracks()[0];
        audioSenderRef.current = pc.addTransceiver(audioTrack || 'audio', { direction: 'sendrecv' }).sender;
        videoSenderRef.current = pc.addTransceiver(videoTrack || 'video', { direction: 'sendrecv' }).sender;
      }

      const incoming = new MediaStream();
      pc.ontrack = ({ track }) => {
        if (!active()) return;
        for (const existing of incoming.getTracks()) {
          if (existing.kind === track.kind && (existing.readyState === 'ended' || existing.id !== track.id)) {
            incoming.removeTrack(existing);
          }
        }
        if (!incoming.getTrackById(track.id)) {
          incoming.addTrack(track);
        }
        track.onended = () => {
          if (!active()) return;
          if (incoming.getTrackById(track.id)) {
            incoming.removeTrack(track);
            setRemoteStream(incoming.getTracks().length ? new MediaStream(incoming.getTracks()) : null);
          }
        };
        setRemoteStream(new MediaStream(incoming.getTracks()));
      };
      pc.onicecandidate = ({ candidate }) => {
        if (candidate) signal({ candidate });
      };
      let restarted = false;
      const triggerIceRestart = () => {
        if (!active() || restarted || pc.signalingState !== 'stable') return;
        restarted = true;
        clearDisconnectRestart();
        setConnectionStatus('connecting');
        void sendOffer({ iceRestart: true });
      };
      pc.onconnectionstatechange = () => {
        if (!active()) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          restarted = false;
          clearConnectionTimeout();
          clearDisconnectRestart();
          emitState();
        } else {
          waitForConnection();
        }
        if (state === 'disconnected' && !restarted && disconnectRestartRef.current === null) {
          const restartDelay = caller ? DISCONNECT_ICE_RESTART_MS : CALLEE_DISCONNECT_ICE_RESTART_MS;
          disconnectRestartRef.current = setTimeout(() => {
            disconnectRestartRef.current = null;
            if (active() && pc.connectionState === 'disconnected') {
              triggerIceRestart();
            }
          }, restartDelay);
        }
        if (state === 'failed' && !restarted && pc.signalingState === 'stable') {
          triggerIceRestart();
          return;
        }
        setConnectionStatus(state === 'new' ? 'connecting' : state);
      };
      emitState();
      if (caller) void sendOffer();
    }

    // Process descriptions and candidates in order for the current peer.
    let signaling = Promise.resolve();
    socket.on('consultation:signal', ({ from, signal }) => {
      const pc = pcRef.current;
      if (!pc || from !== targetSocketIdRef.current || !signal) return;
      signaling = signaling.then(async () => {
        if (pc !== pcRef.current) return;
        if (signal.sdp) {
          // Perfect Negotiation glare handling: if both roles trigger an offer/ICE restart
          // simultaneously, PATIENT acts as polite peer (rolls back local offer) while DOCTOR
          // acts as impolite peer (ignores the colliding remote offer).
          const isOfferCollision = signal.sdp.type === 'offer' && pc.signalingState !== 'stable';
          if (isOfferCollision) {
            const isPolite = roleRef.current !== 'DOCTOR';
            if (!isPolite) return;
            await pc.setLocalDescription({ type: 'rollback' });
            if (pc !== pcRef.current) return;
          }
          await pc.setRemoteDescription(signal.sdp);
          if (pc !== pcRef.current) return;
          for (const candidate of pendingCandidatesRef.current.splice(0)) {
            try {
              await pc.addIceCandidate(candidate);
            } catch {
              // Ignore stale or unresolvable ICE candidates so answer generation continues.
            }
          }
          if (signal.sdp.type === 'offer') {
            for (const transceiver of pc.getTransceivers()) {
              const kind = transceiver.receiver.track.kind;
              const share = kind === 'video' ? screenStreamRef.current?.getVideoTracks()[0] : null;
              const track = share || localStreamRef.current?.getTracks().find((item) => item.kind === kind);
              transceiver.direction = 'sendrecv';
              if (kind === 'audio') audioSenderRef.current = transceiver.sender;
              if (kind === 'video') videoSenderRef.current = transceiver.sender;
              await transceiver.sender.replaceTrack(track || null);
            }
            await pc.setLocalDescription(await pc.createAnswer());
            if (pc === pcRef.current && socket.connected) {
              socket.emit('consultation:signal', {
                appointmentId, to: from, signal: { sdp: pc.localDescription },
              });
            }
          }
        } else if (signal.candidate) {
          if (pc.remoteDescription) {
            try {
              await pc.addIceCandidate(signal.candidate);
            } catch {
              // Ignore individual ICE candidate failures (e.g., stale ufrag during ICE restart).
            }
          } else {
            pendingCandidatesRef.current.push(signal.candidate);
          }
        }
      }).catch(() => {
        if (pc === pcRef.current) setConnectionStatus('failed');
      });
    });

    socket.on('connect', () => {
      setConnectionStatus('waiting');
      socket.emit('consultation:join', { appointmentId });
    });
    const sessionEnded = () => {
      endCall();
      callbacksRef.current.onJoinError?.('You have been signed out. Sign in again to join the consultation.');
      callbacksRef.current.onSessionEnded?.();
    };
    socket.on('session:revoked', sessionEnded);
    socket.on('disconnect', (reason) => {
      if (!callActiveRef.current) return;
      if (reason === 'io server disconnect') {
        sessionEnded();
        return;
      }
      resetPeer();
      setConnectionStatus('connecting');
      waitForConnection();
    });
    socket.on('connect_error', () => {
      if (callActiveRef.current) setConnectionStatus('disconnected');
    });
    socket.on('consultation:join_error', ({ message }) => {
      endCall();
      callbacksRef.current.onJoinError?.(message);
    });
    socket.on('consultation:room_peers', ({ peers }) => {
      clearConnectionTimeout();
      callbacksRef.current.onRoomJoined?.();
      const peer = peers.find((participant) => participant.role !== roleRef.current);
      if (peer) attachPeer(peer, true);
    });
    socket.on('consultation:peer_joined', (peer) => attachPeer(peer, false));
    socket.on('consultation:peer_left', ({ socketId }) => {
      if (targetSocketIdRef.current !== socketId) return;
      resetPeer();
      setConnectionStatus('waiting');
      clearConnectionTimeout();
    });
    socket.on('consultation:peer_state', ({ from, state }) => {
      if (!from || !state) return;
      if (from === targetSocketIdRef.current) {
        setRemoteState((prev) => ({ ...prev, ...state }));
      } else {
        pendingPeerStateRef.current[from] = { ...(pendingPeerStateRef.current[from] || {}), ...state };
      }
    });
    socket.on('consultation:message', ({ message }) => {
      if (!message) return;
      if (message.senderRole !== roleRef.current) playMessagePing();
      sendInCallMessage(message);
    });
    socket.on('consultation:prescription', ({ prescription }) => callbacksRef.current.onPrescriptionIssued?.(prescription));
    socket.on('consultation:vitals_update', () => callbacksRef.current.onVitalsChanged?.());
    socket.on('consultation:ended', ({ completed, replaced, message }) => {
      endCall();
      if (completed) callbacksRef.current.onConsultationEnded?.();
      else if (callbacksRef.current.onConsultationClosed) callbacksRef.current.onConsultationClosed(message, { replaced: Boolean(replaced) });
      else callbacksRef.current.onJoinError?.(message);
    });
    waitForConnection();
    socket.connect();
  };

  // Local Voice Volume Meter
  useEffect(() => {
    if (!localStream || muted) {
      setLocalVolume(0);
      return undefined;
    }
    const cleanup = createAudioMeter(localStream, setLocalVolume);
    return () => cleanup();
  }, [localStream, muted]);

  // Remote Voice Volume Meter
  useEffect(() => {
    if (!remoteStream || remoteState.muted) {
      setRemoteVolume(0);
      return undefined;
    }
    const cleanup = createAudioMeter(remoteStream, setRemoteVolume);
    return () => cleanup();
  }, [remoteStream, remoteState.muted]);

  const publishState = useCallback((state) => {
    localStateRef.current = { ...localStateRef.current, ...state };
    socketRef.current?.emit('consultation:state', { appointmentId, state });
  }, [appointmentId]);

  const toggleMute = useCallback(async () => {
    if (!callActiveRef.current) return;
    let track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        [track] = audioStream.getAudioTracks();
        if (!track || !callActiveRef.current) {
          audioStream.getTracks().forEach((t) => t.stop());
          return;
        }
        const updated = new MediaStream([...(localStreamRef.current?.getTracks() || []), track]);
        localStreamRef.current = updated;
        setLocalStream(updated);
        await audioSenderRef.current?.replaceTrack(track);
        setMuted(false);
        setMediaError('');
        publishState({ muted: false });
      } catch {
        setMediaError('Microphone permission is blocked. Allow microphone access in browser settings.');
      }
      return;
    }
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
    publishState({ muted: !track.enabled });
  }, [publishState]);

  const toggleVideo = useCallback(async () => {
    if (!callActiveRef.current) return;
    let track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
        [track] = videoStream.getVideoTracks();
        if (!track || !callActiveRef.current) {
          videoStream.getTracks().forEach((t) => t.stop());
          return;
        }
        const updated = new MediaStream([...(localStreamRef.current?.getTracks() || []), track]);
        localStreamRef.current = updated;
        setLocalStream(updated);
        if (!screenStreamRef.current) {
          await videoSenderRef.current?.replaceTrack(track);
          publishState({ videoOff: false });
        }
        setVideoOff(false);
        setMediaError('');
      } catch {
        setMediaError('Camera permission is blocked. Allow camera access in browser settings.');
      }
      return;
    }
    track.enabled = !track.enabled;
    setVideoOff(!track.enabled);
    if (!screenStreamRef.current) publishState({ videoOff: !track.enabled });
  }, [publishState]);

  const toggleHandRaise = useCallback(() => {
    if (!callActiveRef.current) return;
    const next = !localStateRef.current.handRaised;
    setHandRaised(next);
    publishState({ handRaised: next });
  }, [publishState]);

  const stopScreenShare = useCallback(async () => {
    const display = screenStreamRef.current;
    if (!display) return;
    screenStreamRef.current = null;
    display.getTracks().forEach((track) => track.stop());
    setScreenStream(null);
    setIsScreenSharing(false);
    const camera = localStreamRef.current?.getVideoTracks()[0];
    publishState({ videoOff: !camera?.enabled });
    try {
      await videoSenderRef.current?.replaceTrack(camera || null);
    } catch {
      setMediaError('Could not restore your camera. Rejoin to restore video.');
    }
  }, [publishState]);

  const startScreenShare = useCallback(async () => {
    if (!callActiveRef.current || sharingRequestRef.current || screenStreamRef.current) return;
    sharingRequestRef.current = true;
    setMediaError('');
    const socket = socketRef.current;
    let display;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (socket !== socketRef.current) return;
      const [track] = display.getVideoTracks();
      await videoSenderRef.current?.replaceTrack(track);
      if (socket !== socketRef.current || track.readyState === 'ended') {
        const camera = localStreamRef.current?.getVideoTracks()[0] || null;
        await videoSenderRef.current?.replaceTrack(camera).catch(() => {});
        return;
      }
      screenStreamRef.current = display;
      track.onended = stopScreenShare;
      setScreenStream(display);
      setIsScreenSharing(true);
      publishState({ videoOff: false });
    } catch (error) {
      if (socket === socketRef.current && error.name !== 'NotAllowedError') {
        setMediaError('Could not share your screen.');
      }
    } finally {
      sharingRequestRef.current = false;
      if (display !== screenStreamRef.current) display?.getTracks().forEach((track) => track.stop());
    }
  }, [publishState, stopScreenShare]);

  const captureSnapshot = useCallback((videoElement) => {
    if (!videoElement) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoElement.videoWidth || 1280;
      canvas.height = videoElement.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }, []);

  const sendInCallMessage = (msg) => {
    if (!msg) return;
    setInCallMessages((prev) => {
      if (msg.id && prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    });
  };

  useEffect(() => stopMedia, [appointmentId, stopMedia]);

  return {
    localStream,
    remoteStream,
    screenStream,
    muted,
    videoOff,
    isScreenSharing,
    handRaised,
    remotePeer,
    remoteState,
    localVolume,
    remoteVolume,
    connectionStatus,
    inCallMessages,
    initCall,
    endCall,
    mediaError,
    toggleMute,
    toggleVideo,
    toggleHandRaise,
    startScreenShare,
    stopScreenShare,
    captureSnapshot,
    sendInCallMessage,
  };
}
