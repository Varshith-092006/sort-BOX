// Settings → Resume: used only to score how well you match saved jobs and internships.
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

export function ResumeSettings({ user }) {
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef(null);
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (body) => {
    setBusy(true);
    try {
      const r = await api.put('/me/resume', body);
      qc.setQueryData(['me'], r.user);
      qc.invalidateQueries({ queryKey: ['items'] });
      setPaste(false);
      setText('');
      toast.show('Resume saved. Open a job and tap "How well do I match?"');
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };
  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    save(form);
  };
  const remove = async () => {
    const r = await api.del('/me/resume');
    qc.setQueryData(['me'], r.user);
    toast.show('Resume removed');
  };

  return (
    <section className="panel" style={{ display: 'grid', gap: 12 }}>
      <b>Resume</b>
      <p className="muted" style={{ fontSize: 13 }}>
        Add your resume to see how well you match each saved job, internship or hackathon: a score, what you have, what is missing, and one
        tip. It is only used for that, and you can remove it any time.
      </p>
      {user.resume && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <FileText size={16} />
          <span style={{ flex: 1 }}>
            {user.resume.fileName} <span className="muted">· updated {new Date(user.resume.updatedAt).toLocaleDateString()}</span>
          </span>
          <button className="icon-btn" onClick={remove} aria-label="Remove resume" title="Remove">
            <Trash2 size={15} />
          </button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={onFile} />
        <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={14} /> {busy ? 'Reading…' : user.resume ? 'Upload a new PDF' : 'Upload resume (PDF)'}
        </button>
        <button className="btn btn-ghost" onClick={() => setPaste(!paste)}>
          Paste text instead
        </button>
      </div>
      {paste && (
        <>
          <textarea className="textarea" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your resume text…" />
          <button className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={busy || text.trim().length < 100} onClick={() => save({ text })}>
            Save resume
          </button>
        </>
      )}
    </section>
  );
}
