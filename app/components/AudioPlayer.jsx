'use client';

import { useState, useRef, useEffect } from 'react';
import { Volume2, Loader2, Square, Pause, Play, ChevronDown } from 'lucide-react';

// =====================================================
// 🗄️ INDEXEDDB AUDIO CACHE (6 Hour Expiry)
// Caches TTS audio blobs for instant replay
// =====================================================
const DB_NAME = 'DailyDhandoraAudioCache';
const STORE_NAME = 'audioBlobs';
const CACHE_DURATION_MS = 6 * 60 * 60 * 1000; // 6 hours

const openAudioDB = () => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
  });
};

const getCachedAudio = async (textHash) => {
  try {
    const db = await openAudioDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(textHash);
      request.onsuccess = () => {
        const result = request.result;
        if (result && Date.now() - result.timestamp < CACHE_DURATION_MS) {
          console.log('🗄️ [Cache] HIT - Using cached audio');
          resolve(result.blob);
        } else {
          if (result) console.log('🗄️ [Cache] EXPIRED - Fetching fresh');
          resolve(null);
        }
      };
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
};

const setCachedAudio = async (textHash, blob) => {
  try {
    const db = await openAudioDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({ key: textHash, blob, timestamp: Date.now() });
    console.log('🗄️ [Cache] STORED - Audio cached for 6 hours');
  } catch (e) {
    console.warn('🗄️ [Cache] Store failed:', e.message);
  }
};

// Simple hash for text (used as cache key)
const hashText = (text) => {
  let hash = 0;
  for (let i = 0; i < Math.min(text.length, 500); i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return 'tts_' + Math.abs(hash).toString(36);
};
// Clean HTML & entities so device speechSynthesis speaks naturally
const sanitizeSpeechText = (rawText) => {
  if (!rawText) return '';
  return rawText
    .replace(/<[^>]*>?/gm, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, ' और ')
    .replace(/&lt;|&gt;|&quot;|&#\d+;/g, ' ')
    .replace(/https?:\/\/[^\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

// Chunk text into short sentences so mobile speechSynthesis does not stall on long articles
const splitSpeechChunks = (cleanText, maxLen = 220) => {
  if (!cleanText) return [];
  if (cleanText.length <= maxLen) return [cleanText];

  const parts = cleanText.split(/([।?!.\n]+)/);
  const chunks = [];
  let current = '';

  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    if ((current + piece).length > maxLen) {
      if (current.trim()) chunks.push(current.trim());
      current = piece;
    } else {
      current += piece;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
};
// =====================================================

export default function AudioPlayer({ text, audioUrl, articleId = null }) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [isSticky, setIsSticky] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const containerRef = useRef(null);
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const speechCancelledRef = useRef(false);
  const usingSpeechRef = useRef(false);

  // Helper to format seconds -> mm:ss
  const formatTime = (seconds) => {
    if (!seconds) return "00:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleSeek = (e) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  // 4. 🕵️‍♂️ SCROLL OBSERVER (Spotify Logic)
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        // If button is NOT visible (scrolled past) -> Sticky Mode ON
        setIsSticky(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    if (containerRef.current) observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, []);

  // 🧹 CLEANUP: Stop audio on unmount (navigation)
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, []);

  const stopAudio = () => {
    // 1. Stop HTML5 Audio
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      // Detach source to prevent "ERR_FILE_NOT_FOUND" if browser tries to fetch revoked blob
      audioRef.current.src = '';
      audioRef.current.load();
    }

    // 2. Stop Browser Native TTS
    speechCancelledRef.current = true;
    usingSpeechRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    // 3. Cleanup Memory
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    setPlaying(false);
  };

  const playLocalSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('Sorry, your browser does not support audio reading.');
      return false;
    }

    const cleanText = sanitizeSpeechText(text);
    const chunks = splitSpeechChunks(cleanText, 220);
    if (chunks.length === 0) return false;

    window.speechSynthesis.cancel();
    speechCancelledRef.current = false;
    usingSpeechRef.current = true;

    const getHindiVoice = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      return voices.find((v) => v.lang === 'hi-IN' || v.lang?.startsWith('hi') || v.name?.includes('Hindi')) || null;
    };

    const speakChunk = (index) => {
      if (speechCancelledRef.current || index >= chunks.length) {
        usingSpeechRef.current = false;
        setPlaying(false);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = 'hi-IN';
      utterance.rate = 1.0;

      const voice = getHindiVoice();
      if (voice) utterance.voice = voice;

      utterance.onend = () => {
        if (!speechCancelledRef.current) {
          speakChunk(index + 1);
        }
      };
      utterance.onerror = () => {
        usingSpeechRef.current = false;
        setPlaying(false);
      };

      window.speechSynthesis.speak(utterance);
    };

    const startSpeaking = () => {
      setPlaying(true);
      speakChunk(0);
    };

    if ((window.speechSynthesis.getVoices() || []).length === 0) {
      let started = false;
      const runOnce = () => {
        if (started) return;
        started = true;
        window.speechSynthesis.onvoiceschanged = null;
        startSpeaking();
      };
      window.speechSynthesis.onvoiceschanged = runOnce;
      // Fallback in case onvoiceschanged never fires in mobile WebViews
      setTimeout(runOnce, 300);
    } else {
      startSpeaking();
    }

    return true;
  };

  const checkLocalAudioOnlySetting = async () => {
    try {
      const res = await fetch('/api/settings/public');
      if (!res.ok) return false;
      const settings = await res.json();
      return settings?.useLocalAudioOnly === true;
    } catch {
      return false;
    }
  };

  const togglePlay = async () => {
    // ⏸️ PAUSE LOGIC
    if (playing) {
      if (audioRef.current) {
        audioRef.current.pause();
      } else if (usingSpeechRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.pause();
      }
      setPlaying(false);
      return;
    }

    // ▶️ RESUME LOGIC (If already loaded)
    if (audioRef.current || (usingSpeechRef.current && typeof window !== 'undefined' && window.speechSynthesis.paused && window.speechSynthesis.speaking)) {
      if (audioRef.current) {
        await audioRef.current.play();
      } else {
        window.speechSynthesis.resume();
      }
      setPlaying(true);
      return;
    }

    // ▶️ START FRESH LOGIC
    setLoading(true);
    try {
      // Check Admin toggle (browser-cached via max-age=120, zero extra load)
      const useLocalOnly = await checkLocalAudioOnlySetting();
      if (useLocalOnly) {
        playLocalSpeech();
        return;
      }

      let url;

      // 1. CHECK FOR PRE-GENERATED CLOUDINARY URL
      if (audioUrl) {
        console.log("Using pre-generated audio:", audioUrl);
        url = audioUrl;
      } else {
        // 🗄️ CHECK INDEXEDDB CACHE FIRST
        const textHash = hashText(text);
        const cachedBlob = await getCachedAudio(textHash);

        if (cachedBlob) {
          // ⚡ CACHE HIT - Instant playback!
          url = URL.createObjectURL(cachedBlob);
          objectUrlRef.current = url;
        } else {
          // 📡 CACHE MISS - Fetch from API
          console.log('🗄️ [Cache] MISS - Fetching from API');
          const response = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, articleId }),
          });

          if (!response.ok) throw new Error('Server AI Unavailable');

          const respType = response.headers.get('content-type') || '';
          if (respType.includes('application/json')) {
            const payload = await response.json();
            if (payload?.localOnly) {
              playLocalSpeech();
              return;
            }
            if (!payload?.audioUrl) throw new Error('Invalid cached audio response');
            url = payload.audioUrl;
          } else {
            const blob = await response.blob();

            // 💾 Store in cache for next time
            await setCachedAudio(textHash, blob);

            url = URL.createObjectURL(blob);
            objectUrlRef.current = url;
          }
        }
      }

      const audio = new Audio(url);
      audio.loop = false;
      audioRef.current = audio;

      // 🕒 Time Update Listener
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime);
      };

      // 📏 Duration Listener
      audio.onloadedmetadata = () => {
        setDuration(audio.duration);
      };

      audio.onended = () => {
        setPlaying(false);
        audioRef.current = null;
        setCurrentTime(0);
        setDuration(0);
      };

      await audio.play();
      setPlaying(true);

    } catch (error) {
      console.warn("⚠️ Server TTS failed, falling back to Native Browser Speech:", error.message);
      playLocalSpeech();
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* ORIGINAL INLINE BUTTON */}
      <div ref={containerRef}>
        <button
          onClick={togglePlay}
          disabled={loading}
          className={`
            flex items-center justify-center w-12 h-12 rounded-full shadow-lg transition-all duration-300
            ${loading ? 'bg-neutral-800 cursor-wait' : 'bg-white hover:bg-gray-200 hover:scale-110'}
            ${playing ? 'animate-pulse ring-2 ring-primary' : 'hover:rotate-12'}
          `}
          title={playing ? "Pause" : "Listen to Article"}
        >
          {loading ? (
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
          ) : playing ? (
            <Pause className="w-5 h-5 text-black fill-current" />
          ) : (
            <Volume2 className="w-6 h-6 text-black" />
          )}
        </button>
      </div>

      {/* 🎧 STICKY SPOTIFY-STYLE PLAYER (Bottom Fixed) */}
      {/* Show if sticky AND (playing OR audio exists/paused) */}
      {(playing || audioRef.current || usingSpeechRef.current || loading) && isSticky && (
        <div
          onClick={() => setIsExpanded(true)}
          className={`fixed bottom-6 left-4 right-4 lg:left-1/2 lg:-translate-x-1/2 lg:w-[600px] z-[9999] animate-in slide-in-from-bottom-5 duration-300 fade-in
            ${isExpanded ? 'bg-black/90 rounded-3xl cursor-default' : 'cursor-pointer'}
          `}
        >
          <div className={`
            bg-black/80 backdrop-blur-xl border border-white/10 shadow-2xl ring-1 ring-white/20 transition-all duration-300
            ${isExpanded ? 'rounded-2xl flex-col gap-4 p-4' : 'rounded-full px-6 py-2 flex items-center justify-between'}
          `}>

            {/* TOP ROW: Info + Controls */}
            <div className={`flex items-center justify-between w-full ${isExpanded ? 'mb-2' : ''}`}>
              {/* Left: Info */}
              <div className="flex items-center gap-3 overflow-hidden">
                {!isExpanded && (
                  <div className="flex items-center gap-1 h-3">
                    {playing ? (
                      <>
                        <span className="w-1 h-full bg-primary animate-[music-bar_1s_ease-in-out_infinite]"></span>
                        <span className="w-1 h-2/3 bg-primary animate-[music-bar_1.2s_ease-in-out_infinite_0.1s]"></span>
                        <span className="w-1 h-1/2 bg-primary animate-[music-bar_0.8s_ease-in-out_infinite_0.2s]"></span>
                        <span className="w-1 h-3/4 bg-primary animate-[music-bar_1.1s_ease-in-out_infinite_0.3s]"></span>
                      </>
                    ) : (
                      <>
                        <span className="w-1 h-full bg-primary/50"></span>
                        <span className="w-1 h-2/3 bg-primary/50"></span>
                        <span className="w-1 h-1/2 bg-primary/50"></span>
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-col justify-center">
                  <span className="text-xs font-bold text-white tracking-wider">
                    {playing ? 'NOW PLAYING' : 'PAUSED'}
                  </span>
                  <span className={`text-[10px] text-gray-400 truncate ${isExpanded ? 'w-full' : 'max-w-[150px]'}`}>
                    {isExpanded ? text.substring(0, 100) + '...' : text.substring(0, 30) + '...'}
                  </span>
                </div>
              </div>

              {/* Right: Controls */}
              <div className="flex items-center gap-3">
                {/* Collapse Button (Only when expanded) */}
                {isExpanded && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setIsExpanded(false); }}
                    className="p-2 text-gray-400 hover:text-white"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </button>
                )}

                <button
                  onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                  className="w-10 h-10 bg-white rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
                >
                  {playing ? (
                    <Pause className="w-4 h-4 text-black fill-current" />
                  ) : loading ? (
                    <Loader2 className="w-4 h-4 text-black animate-spin" />
                  ) : (
                    <Play className="w-4 h-4 text-black fill-current ml-0.5" />
                  )}
                </button>
              </div>
            </div>

            {/* EXPANDED CONTENT: SEEK BAR */}
            {isExpanded && audioRef.current && (
              <div
                className="w-full flex items-center gap-3 animate-in fade-in duration-300"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-[10px] text-gray-400 min-w-[30px]">
                  {formatTime(currentTime)}
                </span>

                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  value={currentTime}
                  onChange={handleSeek}
                  className="w-full h-1 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-primary hover:h-2 transition-all"
                />

                <span className="text-[10px] text-gray-400 min-w-[30px]">
                  {formatTime(duration)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
