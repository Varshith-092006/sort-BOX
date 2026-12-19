// Ask Sortbox: chat with everything you saved. Every answer shows the saved items it
// used ([1], [2] ...), so you can open and check them.
import { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowUp, MessageCircleQuestion, RotateCcw } from 'lucide-react';
import { api } from '../lib/api.js';
import { CategoryChip } from '../components/CategoryChip.jsx';
import { useUi } from '../components/UiContext.jsx';
import { useMe } from '../features/hooks.js';

// Starter questions that fit who the user is.
function starters(user) {
  const common = ['What deadlines do I have coming up?', 'What did I save this week?'];
  const byProfile = {
    homemaker: ['Which recipes did I save?', 'Any home remedies for a cold?'],
    trades: ['What safety tips did I save?', 'Any labour schemes I can apply for?'],
    farmer: ['Which farmer schemes did I save?', 'What crop tips did I save?'],
    business: ['What marketing ideas did I save?', 'Anything about GST filing?'],
    school: ['What maths notes did I save?', 'Any exam tips?'],
    inter: ['What entrance exam tips did I save?', 'Any notes for my subjects?'],
    professional: ['What AI tools did I save?', 'Any interview tips?'],
  };
  const student = ['Which companies pay freshers well?', 'Any good system design resources?'];
  return [...common, ...(byProfile[user?.profile] || student)];
}

// Renders the answer: "- " lines as a list, **bold**, and [n] as buttons that open the source.
function Answer({ text, sources, onOpen }) {
  const byN = new Map(sources.map((s) => [s.n, s.item]));
  const inline = (line, key) =>
    line.split(/(\*\*[^*]+\*\*|\[\d+\])/g).map((part, i) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) return <b key={`${key}-${i}`}>{part.slice(2, -2)}</b>;
      const m = part.match(/^\[(\d+)\]$/);
      if (m && byN.has(Number(m[1]))) {
        const item = byN.get(Number(m[1]));
        return (
          <button key={`${key}-${i}`} className="cite" title={item.content.title} onClick={() => onOpen(item.id)}>
            {m[1]}
          </button>
        );
      }
      return <Fragment key={`${key}-${i}`}>{part}</Fragment>;
    });

  const blocks = [];
  let list = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const bullet = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bullet) {
      list ??= [];
      list.push(<li key={i}>{inline(bullet[1], i)}</li>);
      return;
    }
    if (list) {
      blocks.push(<ul key={`l${i}`}>{list}</ul>);
      list = null;
    }
    blocks.push(<p key={i}>{inline(line, i)}</p>);
  });
  if (list) blocks.push(<ul key="last">{list}</ul>);
  return <div className="answer">{blocks}</div>;
}

function Sources({ sources, onOpen }) {
  if (!sources.length) return null;
  return (
    <div className="sources">
      {sources.map(({ n, item }) => (
        <button key={item.id} className="source" onClick={() => onOpen(item.id)}>
          <span className="cite">{n}</span>
          <span className="source-title">{item.content.title || item.ai.summary || 'Saved item'}</span>
          <CategoryChip item={item} />
        </button>
      ))}
    </div>
  );
}

export function AskPage() {
  const ui = useUi();
  const { data: user } = useMe();
  const [messages, setMessages] = useState([]); // { role, content, sources?, followUps?, offline? }
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView.
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const send = async (text) => {
    const q = (text ?? question).trim();
    if (q.length < 2 || busy) return;
    setQuestion('');
    setError('');
    const history = messages.map((m) => ({ role: m.role, content: m.content || '' }));
    setMessages((m) => [...m, { role: 'user', content: q }]);
    setBusy(true);
    try {
      const r = await api.post('/ask', { question: q, history });
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: r.offline ? 'These saved items look related (the AI is off, so there is no written answer):' : r.answer,
          sources: r.sources,
          followUps: r.followUps,
        },
      ]);
    } catch (err) {
      setError(err.message);
      setMessages((m) => m.slice(0, -1));
      setQuestion(q);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const last = messages[messages.length - 1];

  return (
    <div className="ask">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h1 className="page-title">Ask Sortbox</h1>
        {messages.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => setMessages([])}>
            <RotateCcw size={14} /> New chat
          </button>
        )}
      </div>

      {!messages.length && (
        <div className="empty" style={{ textAlign: 'left' }}>
          <b>
            <MessageCircleQuestion size={16} style={{ verticalAlign: '-3px' }} /> Ask anything about what you saved.
          </b>
          <p className="muted">
            Answers come only from your own saved items, with numbers like <span className="cite">1</span> that open the item, so you can
            check every answer.
          </p>
          <div className="card-row">
            {starters(user).map((s) => (
              <button key={s} className="filter-chip" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="chat">
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="bubble bubble-user">
              {m.content}
            </div>
          ) : (
            <div key={i} className="bubble bubble-ai">
              <Answer text={m.content} sources={m.sources || []} onOpen={ui.selectItem} />
              <Sources sources={m.sources || []} onOpen={ui.selectItem} />
            </div>
          ),
        )}
        {busy && (
          <div className="bubble bubble-ai">
            <span className="muted">Looking through your saved items…</span>
          </div>
        )}
        {!busy && last?.role === 'assistant' && last.followUps?.length > 0 && (
          <div className="card-row">
            {last.followUps.map((f) => (
              <button key={f} className="filter-chip" onClick={() => send(f)}>
                {f}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="ask-box"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          ref={inputRef}
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about anything you saved…"
          aria-label="Your question"
          maxLength={500}
          autoFocus
        />
        <button className="btn btn-primary" disabled={busy || question.trim().length < 2} aria-label="Ask">
          <ArrowUp size={16} />
        </button>
      </form>
    </div>
  );
}
