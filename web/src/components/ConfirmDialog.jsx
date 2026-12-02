// A friendly confirmation dialog that replaces the browser's confirm()/prompt() boxes.
//
// Usage:
//   const confirm = useConfirm();
//   if (await confirm({ title: 'Delete this item?', message: '...', confirmLabel: 'Delete', tone: 'danger' })) { ... }
//
// Options:
//   title, message      what to ask
//   confirmLabel        text on the main button (default "Confirm")
//   cancelLabel         text on the other button (default "Cancel")
//   tone                'danger' (trash icon) | 'merge' | 'default'
//   details             optional list of short lines shown as a summary ("12 items will move")
//   requireText         the user must type this word first (e.g. "DELETE")
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, GitMerge, HelpCircle, Trash2 } from 'lucide-react';

const ConfirmContext = createContext(null);

const ICONS = { danger: Trash2, merge: GitMerge, warning: AlertTriangle, default: HelpCircle };

function Dialog({ options, onDone }) {
  const [typed, setTyped] = useState('');
  const [leaving, setLeaving] = useState(false);
  const confirmRef = useRef(null);
  const inputRef = useRef(null);
  const Icon = ICONS[options.tone] || ICONS.default;
  const needsText = !!options.requireText;
  const ready = !needsText || typed.trim() === options.requireText;

  useEffect(() => {
    (needsText ? inputRef : confirmRef).current?.focus();
  }, [needsText]);

  // Play the closing animation, then answer.
  const close = (answer) => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => onDone(answer), 140);
  };

  return (
    <div
      className={`overlay confirm-overlay${leaving ? ' leaving' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter' && ready && e.target.tagName !== 'BUTTON') close(true);
      }}
    >
      <div className="dialog confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
        <div className={`confirm-icon tone-${options.tone || 'default'}`} aria-hidden="true">
          <Icon size={22} strokeWidth={1.75} />
        </div>
        <div className="confirm-text">
          <h2 id="confirm-title">{options.title}</h2>
          {options.message && <p id="confirm-message">{options.message}</p>}
        </div>

        {options.details?.length > 0 && (
          <ul className="confirm-details">
            {options.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}

        {needsText && (
          <label className="field confirm-type">
            <span>
              Type <kbd>{options.requireText}</kbd> to confirm
            </span>
            <input
              ref={inputRef}
              className="input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}

        <div className="confirm-actions">
          <button className="btn btn-lg" onClick={() => close(false)}>
            {options.cancelLabel || 'Cancel'}
          </button>
          <button
            ref={confirmRef}
            className={`btn btn-lg btn-primary${options.tone === 'danger' ? ' btn-solid-danger' : ''}`}
            onClick={() => close(true)}
            disabled={!ready}
          >
            {options.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null); // { options, resolve }

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        setRequest({ options, resolve });
      }),
    [],
  );

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <Dialog
          key={request.options.title}
          options={request.options}
          onDone={(answer) => {
            request.resolve(answer);
            setRequest(null);
          }}
        />
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
