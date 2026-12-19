// "Save something": paste a link or any text, optional note, or upload a screenshot / PDF.
import { useEffect, useRef, useState } from 'react';
import { FileText, Image, X } from 'lucide-react';
import { VoiceButton } from './VoiceButton.jsx';

const PICKABLE_SOURCES = [
  ['', 'Detect automatically'],
  ['chatgpt', 'ChatGPT answer'],
  ['claude', 'Claude answer'],
  ['telegram', 'Telegram'],
  ['whatsapp', 'WhatsApp'],
];

export function SaveDialog({ initialText = '', onSave, onClose }) {
  const [text, setText] = useState(initialText);
  const [voiceError, setVoiceError] = useState('');
  const [note, setNote] = useState('');
  const [source, setSource] = useState('');
  const [file, setFile] = useState(null);
  const [over, setOver] = useState(false);
  const textRef = useRef(null);
  const fileRef = useRef(null);
  const [accept, setAccept] = useState('image/*,application/pdf');

  useEffect(() => textRef.current?.focus(), []);

  const hasLink = /https?:\/\//i.test(text);
  const canSave = !!file || text.trim().length > 0;

  const submit = (e) => {
    e?.preventDefault();
    if (!canSave) return;
    if (file) {
      const form = new FormData();
      form.append('file', file);
      if (note || text) form.append('note', [text, note].filter(Boolean).join(' ').slice(0, 1000));
      onSave(form, file.name);
    } else {
      const trimmed = text.trim();
      const isOnlyLink = /^https?:\/\/\S+$/i.test(trimmed);
      onSave(isOnlyLink ? { url: trimmed, note } : { text: trimmed, note, source: source || undefined }, trimmed);
    }
  };

  // Open the file picker right inside the click (browsers block pickers opened later).
  const pickFile = (kind) => {
    const value = kind === 'pdf' ? 'application/pdf' : 'image/*';
    if (fileRef.current) {
      fileRef.current.accept = value;
      fileRef.current.click();
    }
    setAccept(value);
  };

  return (
    <div className="overlay sheet-on-mobile" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Save something"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) setFile(f);
        }}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <div className="dialog-head">
          <h2>Save something</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {file ? (
          <div className="drop-zone" style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text)' }}>
              {file.type === 'application/pdf' ? <FileText size={16} /> : <Image size={16} />} {file.name}
            </span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFile(null)}>
              Remove
            </button>
          </div>
        ) : (
          <textarea
            ref={textRef}
            className="textarea"
            placeholder="Paste a link or any text…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            aria-label="Link or text"
          />
        )}

        <input className="input" placeholder="Add a note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" maxLength={1000} />

        {!file && text.trim() && !hasLink && (
          <label className="field">
            <span>Where is this from?</span>
            <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>
              {PICKABLE_SOURCES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => pickFile('image')}>
            <Image size={15} /> Screenshot
          </button>
          <button type="button" className="btn" onClick={() => pickFile('pdf')}>
            <FileText size={15} /> PDF
          </button>
          {!file && <VoiceButton base={text} onText={setText} onError={setVoiceError} />}
          <input
            ref={fileRef}
            type="file"
            accept={accept}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = '';
            }}
          />
        </div>
        {voiceError && <p className="error-text">{voiceError}</p>}
        <div className={`drop-zone desktop-only${over ? ' over' : ''}`}>or drop a file here</div>

        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={!canSave}>
          Save
        </button>
        <p className="meta desktop-only" style={{ textAlign: 'center' }}>
          Tip: paste a link anywhere on the page (<kbd>Ctrl</kbd> + <kbd>V</kbd>) to save it instantly.
        </p>
      </form>
    </div>
  );
}
