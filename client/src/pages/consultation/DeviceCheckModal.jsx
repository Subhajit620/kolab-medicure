import { useState, useEffect, useRef } from 'react';
import { motion } from '../../components/motion';
import { playTestChime, createAudioMeter } from './audioUtils';

export default function DeviceCheckModal({
  appointment,
  role,
  onJoin,
  initialMuted = false,
  initialVideoOff = false,
}) {
  const [stream, setStream] = useState(null);
  const [muted, setMuted] = useState(initialMuted);
  const [videoOff, setVideoOff] = useState(initialVideoOff);
  const [audioLevel, setAudioLevel] = useState(0);
  const [speakerTested, setSpeakerTested] = useState(false);
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [selectedCamera, setSelectedCamera] = useState('');
  const [selectedMic, setSelectedMic] = useState('');
  const [permissionState, setPermissionState] = useState('prompt'); // prompt | granted | denied

  const videoRef = useRef(null);

  const transferredStream = useRef(null);
  const capture = useRef(null);

  useEffect(() => {
    const media = navigator.mediaDevices;
    let cancelled = false;
    let preview;
    capture.current = null;
    setStream(null);
    setPermissionState('prompt');

    async function initMedia() {
      if (!media?.getUserMedia) {
        setPermissionState('denied');
        return;
      }
      const video = selectedCamera ? { deviceId: { exact: selectedCamera } } : true;
      const audio = selectedMic ? { deviceId: { exact: selectedMic } } : true;
      try {
        preview = await media.getUserMedia({ video, audio });
      } catch {
        if (cancelled) return;
        const results = await Promise.allSettled([
          media.getUserMedia({ video }),
          media.getUserMedia({ audio }),
        ]);
        const tracks = results.flatMap((result) => result.status === 'fulfilled' ? result.value.getTracks() : []);
        if (tracks.length) preview = new MediaStream(tracks);
      }
      if (cancelled) {
        preview?.getTracks().forEach((track) => track.stop());
        return;
      }
      capture.current = preview || null;
      setStream(capture.current);
      setPermissionState(preview ? 'granted' : 'denied');

      const list = await media.enumerateDevices().catch(() => []);
      if (!cancelled) setDevices({
        cameras: list.filter((device) => device.kind === 'videoinput' && device.deviceId),
        mics: list.filter((device) => device.kind === 'audioinput' && device.deviceId),
      });
    }
    void initMedia();

    return () => {
      cancelled = true;
      if (preview !== transferredStream.current) {
        preview?.getTracks().forEach((track) => track.stop());
      }
    };
  }, [selectedCamera, selectedMic]);

  useEffect(() => {
    stream?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    stream?.getVideoTracks().forEach((track) => { track.enabled = !videoOff; });
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      if (stream && !videoOff) {
        videoRef.current.play?.().catch(() => {});
      }
    }
  }, [stream, muted, videoOff]);

  const join = () => {
    transferredStream.current = capture.current;
    onJoin({ muted, videoOff, stream: transferredStream.current });
  };

  // Connect Audio Level Meter
  useEffect(() => {
    if (!stream?.getAudioTracks().length || muted) {
      setAudioLevel(0);
      return undefined;
    }
    const cleanupMeter = createAudioMeter(stream, (level) => {
      setAudioLevel(level);
    });
    return () => cleanupMeter();
  }, [stream, muted]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleVideo = () => {
    const next = !videoOff;
    setVideoOff(next);
    stream?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleTestSpeaker = () => {
    playTestChime();
    setSpeakerTested(true);
  };

  const isDoctor = role === 'DOCTOR';
  const partnerName = isDoctor ? appointment?.patient?.name : appointment?.doctor?.name;
  const partnerTitle = isDoctor ? 'Patient' : 'Specialist Doctor';

  return (
    <div className="fixed inset-0 z-50 bg-[#070D18]/95 backdrop-blur-md flex items-start sm:items-center justify-center p-2.5 sm:p-6 overflow-y-auto select-none">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-3xl w-full max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100dvh-3rem)] bg-[#0E1726] border border-white/15 rounded-2xl sm:rounded-[32px] overflow-hidden shadow-2xl flex flex-col my-auto"
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-lg sm:text-xl shrink-0">
              🏥
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-white font-display truncate">
                Medical Video Consultation
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Camera, microphone and speaker check
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] sm:text-xs font-bold font-mono max-w-full leading-tight shrink-0">
            <span className="w-2 h-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
            <span>{permissionState === 'prompt' ? 'Checking devices' : stream?.getVideoTracks().length && stream?.getAudioTracks().length ? 'Camera and microphone available' : 'Some devices are unavailable'}</span>
          </div>
        </div>

        {/* Body Split Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 items-center">
          {/* Left: Video Preview Tile (7 cols) */}
          <div className="md:col-span-7 space-y-3">
            <div className="relative aspect-video min-h-[200px] sm:min-h-0 rounded-2xl bg-[#131E30] border border-white/15 overflow-hidden shadow-inner flex items-center justify-center">
              {(permissionState !== 'prompt' && !stream?.getVideoTracks().length) || videoOff ? (
                <div className="text-center p-6 space-y-2">
                  <div className="w-16 h-16 rounded-full bg-white/10 text-slate-400 flex items-center justify-center mx-auto text-2xl font-bold">
                    📷
                  </div>
                  <div className="text-sm font-bold text-white">Camera is Off</div>
                  <p className="text-[11px] text-slate-400 max-w-xs">
                    {permissionState === 'denied'
                      ? 'Camera/mic permissions not granted. You can still join and listen.'
                      : 'You can start your camera at any point during consultation.'}
                  </p>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover mirror"
                  style={{ transform: 'scaleX(-1)' }}
                />
              )}

              {/* Floating Quick Toggles */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-black/60 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/20">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`p-2 rounded-full transition-colors ${
                    muted ? 'bg-red-500 text-white' : 'bg-white/20 hover:bg-white/30 text-white'
                  }`}
                  title={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? '🔇' : '🎙️'}
                </button>
                <button
                  type="button"
                  onClick={toggleVideo}
                  className={`p-2 rounded-full transition-colors ${
                    videoOff ? 'bg-red-500 text-white' : 'bg-white/20 hover:bg-white/30 text-white'
                  }`}
                  title={videoOff ? 'Turn video on' : 'Turn video off'}
                >
                  {videoOff ? '🚫' : '📹'}
                </button>
              </div>
            </div>

            {/* Mic Level Bar Indicator */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                <span>Microphone Activity</span>
                <span className={audioLevel > 5 ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                  {muted ? 'Muted' : audioLevel > 5 ? 'Detecting Voice' : 'Speak to test'}
                </span>
              </div>
              <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-75"
                  style={{ width: `${muted ? 0 : Math.min(100, audioLevel * 1.8)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Right: Equipment Check & Room Info (5 cols) */}
          <div className="md:col-span-5 space-y-4">
            {/* Consultation Summary Badge */}
            <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
              <div className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                Consulting With
              </div>
              <div className="font-extrabold text-base text-white">
                {partnerName || 'Specialist Doctor'}
              </div>
              <div className="text-xs text-slate-300">
                {partnerTitle} &middot; {appointment?.doctor?.speciality || 'Video Teleconsult'}
              </div>
            </div>

            {/* Device Selector Controls */}
            <div className="space-y-2.5 text-xs text-slate-300">
              {/* Speaker Test */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-2">
                  <span>🔊</span>
                  <span className="font-medium">Speaker Test</span>
                </div>
                <button
                  type="button"
                  onClick={handleTestSpeaker}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] transition-colors"
                >
                  {speakerTested ? '✓ Tested' : 'Play Sound'}
                </button>
              </div>

              {/* Camera Switcher (if multiple) */}
              {devices.cameras.length > 1 && (
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-400">Camera Source</label>
                  <select
                    value={selectedCamera}
                    onChange={(e) => setSelectedCamera(e.target.value)}
                    className="w-full bg-[#131E30] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                  >
                    <option value="">System default</option>
                    {devices.cameras.map((c, i) => (
                      <option key={c.deviceId} value={c.deviceId}>
                        {c.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {devices.mics.length > 1 && (
                <label className="block space-y-1 text-[11px] text-slate-400">
                  Microphone Source
                  <select
                    value={selectedMic}
                    onChange={(event) => setSelectedMic(event.target.value)}
                    className="w-full bg-[#131E30] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white"
                  >
                    <option value="">System default</option>
                    {devices.mics.map((mic, index) => (
                      <option key={mic.deviceId} value={mic.deviceId}>{mic.label || `Microphone ${index + 1}`}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Security Guarantee Note */}
            <div className="flex items-start gap-2 text-[11px] text-slate-400">
              <span className="text-emerald-400 text-xs">🔒</span>
              <span>Only the assigned doctor and patient can join this room.</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-6 bg-black/30 border-t border-white/10 flex items-center justify-end gap-3 sticky bottom-0 backdrop-blur-md">
          <button
            type="button"
            onClick={join}
            disabled={permissionState === 'prompt'}
            className="w-full sm:w-auto btn-primary px-6 sm:px-8 py-3 sm:py-3.5 text-sm font-bold shadow-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>{permissionState === 'prompt' ? 'Checking Camera & Microphone…' : 'Enter Consultation Room'}</span>
            <span>→</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
