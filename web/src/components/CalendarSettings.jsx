// Calendar sync: one private link with every deadline and event, which Google
// Calendar (or Apple / Outlook) subscribes to, so new ones appear there by themselves.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Copy } from 'lucide-react';
import { api } from '../lib/api.js';
import { useCalendarLink } from '../features/hooks.js';
import { useToast } from './Toasts.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

const webcal = (url) => url.replace(/^https?:\/\//, 'webcal://');

export function CalendarSettings() {
  const { data } = useCalendarLink();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const url = data?.url;

  const call = async (fn, message) => {
    setBusy(true);
    try {
      const r = await fn();
      qc.setQueryData(['calendar-link'], r);
      if (message) toast.show(message);
    } catch (e) {
      toast.show(e.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show('Link copied');
    } catch {
      toast.show('Could not copy. Select the link and copy it.');
    }
  };

  return (
    <section className="panel" style={{ display: 'grid', gap: 12 }}>
      <b>
        <CalendarPlus size={15} style={{ verticalAlign: '-2px' }} /> Calendar
      </b>
      {!url ? (
        <>
          <p className="muted" style={{ fontSize: 14 }}>
            Put every deadline and event you save into Google Calendar (or Apple Calendar, Outlook). New ones show up there on their own, with a
            reminder the day before each deadline.
          </p>
          <button className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={busy} onClick={() => call(() => api.post('/me/calendar'), 'Calendar link ready')}>
            Connect a calendar
          </button>
        </>
      ) : (
        <>
          <div className="card-row">
            <a className="btn btn-primary" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal(url))}`} target="_blank" rel="noopener noreferrer">
              Add to Google Calendar
            </a>
            <a className="btn" href={webcal(url)}>
              Apple / Outlook
            </a>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="input mono" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Calendar link" style={{ fontSize: 12 }} />
            <button className="btn" onClick={copy}>
              <Copy size={14} /> Copy
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Google Calendar checks this link every few hours, so a new deadline can take a while to appear. Keep the link private: anyone with it
            can see your deadlines and events.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Make a new link?',
                  message: 'The old link stops working. Calendars that use it stop updating until you add the new one.',
                  confirmLabel: 'Make a new link',
                });
                if (ok) call(() => api.post('/me/calendar'), 'New link made. Add it to your calendar again.');
              }}
            >
              New link
            </button>
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => call(() => api.del('/me/calendar'), 'Calendar link turned off')}>
              Turn off
            </button>
          </div>
        </>
      )}
    </section>
  );
}
