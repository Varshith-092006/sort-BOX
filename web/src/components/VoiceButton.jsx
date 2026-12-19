// Voice note: speak instead of typing. Uses the browser's own speech recognition
// (Chrome / Edge / Android; Indian English), so no audio is uploaded or stored.
// Hidden where the browser can't do it (e.g. Firefox).
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const voiceSupported = !!Recognition;

/** onText(fullText) is called as you speak; `base` is the text already in the box. */
export function VoiceButton({ base = '', onText, onError }) {
  const [listening, setListening] = useState(false);
  const rec = useRef(null);

  useEffect(() => () => rec.current?.abort(), []);
  if (!Recognition) return null;

  const start = () => {
    const r = new Recognition();
    r.lang = navigator.language?.startsWith('en') ? 'en-IN' : navigator.language || 'en-IN';
    r.interimResults = true;
    r.continuous = true;
    const before = base.trim() ? `${base.trim()} ` : '';
    r.onresult = (e) => {
      let said = '';
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      onText(before + said.trim());
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') onError?.('Allow the microphone to use voice notes.');
      else if (e.error !== 'aborted' && e.error !== 'no-speech') onError?.("Couldn't hear that. Try again.");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };
  const stop = () => rec.current?.stop();

  return (
    <button
      type="button"
      className={`btn${listening ? ' btn-primary recording' : ''}`}
      onClick={listening ? stop : start}
      aria-pressed={listening}
      title={listening ? 'Stop' : 'Speak a note (e.g. "remind me to pay the electricity bill on Friday")'}
    >
      {listening ? <Square size={14} /> : <Mic size={15} />} {listening ? 'Stop' : 'Voice'}
    </button>
  );
}
