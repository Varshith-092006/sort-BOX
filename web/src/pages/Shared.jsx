// Shown after saving from the Android Share menu. Closes itself after 1.5 seconds.
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { pendingSaves } from '../features/hooks.js';

export function Shared() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const status = params.get('status');
  const id = params.get('id');

  useEffect(() => {
    if (status === 'saved' && id) pendingSaves.add(id);
    const t = setTimeout(() => {
      navigate('/', { replace: true });
    }, 1500);
    return () => clearTimeout(t);
  }, [status, id, navigate]);

  return (
    <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ display: 'grid', gap: 10, justifyItems: 'center', textAlign: 'center' }}>
        {status === 'error' ? (
          <>
            <b>Could not save</b>
            <p className="muted">{params.get('message')}</p>
          </>
        ) : (
          <>
            <span className="save-fab" style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--accent)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Check size={24} />
            </span>
            <b>{status === 'duplicate' ? 'Already saved' : 'Saved'}</b>
            <p className="muted">It will be sorted in a moment.</p>
          </>
        )}
      </div>
    </div>
  );
}
