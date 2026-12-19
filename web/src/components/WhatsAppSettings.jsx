// Settings → Save from WhatsApp: link your number once with a code, then send links,
// text, photos and PDFs to the Sortbox WhatsApp number.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './Toasts.jsx';

const pretty = (n) => (n ? `+${n.replace(/^(\d{2})(\d{5})(\d+)$/, '$1 $2 $3')}` : '');

export function WhatsAppSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['whatsapp'], queryFn: () => api.get('/me/whatsapp') });
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;

  const getCode = async () => {
    setBusy(true);
    try {
      setCode(await api.post('/me/whatsapp/link-code'));
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };
  const unlink = async () => {
    await api.del('/me/whatsapp');
    setCode(null);
    qc.invalidateQueries({ queryKey: ['whatsapp'] });
    qc.invalidateQueries({ queryKey: ['me'] });
    toast.show('WhatsApp unlinked');
  };
  const number = code?.number || data.number;
  const chatLink = number && code ? `https://wa.me/${number}?text=${encodeURIComponent(`LINK ${code.code}`)}` : null;

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 14 }}>
        <MessageCircle size={14} style={{ verticalAlign: '-2px' }} /> WhatsApp
      </b>
      {!data.enabled ? (
        <p className="muted" style={{ fontSize: 13 }}>
          Saving from WhatsApp isn't switched on for this Sortbox yet. Until then, use Share → Sortbox from WhatsApp on Android.
        </p>
      ) : data.linked ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
          <span style={{ flex: 1 }}>
            Linked to {data.linked.phone}. Send links, text, photos or PDFs to {pretty(data.number) || 'the Sortbox number'} and they're
            saved here.
          </span>
          {data.number && (
            <a className="btn btn-sm" href={`https://wa.me/${data.number}`} target="_blank" rel="noopener noreferrer">
              Open chat
            </a>
          )}
          <button className="btn btn-sm btn-ghost" onClick={unlink}>
            Unlink
          </button>
        </div>
      ) : code ? (
        <div className="hint-box">
          <span>
            Send <b style={{ fontFamily: 'var(--mono)' }}>LINK {code.code}</b> to {pretty(number) || 'the Sortbox number'} on WhatsApp within{' '}
            {code.expiresInMinutes} minutes.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {chatLink && (
              <a className="btn btn-sm btn-primary" href={chatLink} target="_blank" rel="noopener noreferrer">
                Open WhatsApp
              </a>
            )}
            <button className="btn btn-sm btn-ghost" onClick={() => qc.invalidateQueries({ queryKey: ['whatsapp'] })}>
              I've sent it
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 13 }}>
            Forward anything to Sortbox on WhatsApp: links, posts, photos, PDFs. Link your number once.
          </p>
          <button className="btn" style={{ justifySelf: 'start' }} onClick={getCode} disabled={busy}>
            Link my WhatsApp
          </button>
        </>
      )}
    </div>
  );
}
