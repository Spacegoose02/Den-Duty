import { useEffect, useRef, useState, type FormEvent } from 'react';

/**
 * The app's own "Are you sure?" and "Type a note" boxes, in place of the browser's confirm() and prompt(): they match
 * the theme, work in kiosk browsers that block pop-ups, and their button says what it does ("Delete", not "OK").
 *
 *   if (!(await askConfirm('Delete this reminder?'))) return;
 *   const note = await askText('What should Ava fix? (optional)');   // null when cancelled
 */

export interface ConfirmOptions {
  /** The main button's words. By default the message's first word when it's an action ("Delete", "Remove"…), else OK. */
  ok?: string;
  /** The other button's words (default Cancel). */
  cancel?: string;
  /** Red main button. By default on for deleting, removing, clearing and the like. */
  danger?: boolean;
}

export interface TextOptions extends ConfirmOptions {
  /** What's in the box to start with. */
  value?: string;
  placeholder?: string;
  /** Several lines (a note) instead of one (a name). */
  multiline?: boolean;
}

type Ask = { id: number; message: string } & (
  | { kind: 'confirm'; opts: ConfirmOptions; done: (ok: boolean) => void }
  | { kind: 'text'; opts: TextOptions; done: (value: string | null) => void }
  | { kind: 'alert'; opts: ConfirmOptions; done: () => void });

let show: ((a: Ask) => void) | null = null;
const waiting: Ask[] = [];
let nextId = 1;

function open(a: Omit<Ask, 'id'>) {
  const withId = { ...a, id: nextId++ } as Ask;
  if (show) show(withId);
  else waiting.push(withId);
}


/** Resolves true when the main button is pressed, false on Cancel, Escape or a tap outside. */
export function askConfirm(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((done) => open({ kind: 'confirm', message, opts, done }));
}

/** Resolves with what was typed (maybe ''), or null when cancelled. */
export function askText(message: string, opts: TextOptions | string = {}): Promise<string | null> {
  const o = typeof opts === 'string' ? { value: opts } : opts;
  return new Promise((done) => open({ kind: 'text', message, opts: o, done }));
}

/** A message with one button. */
export function tell(message: string, opts: ConfirmOptions = {}): Promise<void> {
  return new Promise((done) => open({ kind: 'alert', message, opts, done }));
}

const VERBS = ['Delete', 'Remove', 'Clear', 'Unlink', 'Unpair', 'Leave', 'End', 'Stop', 'Restore', 'Give', 'Take', 'Move',
  'Make', 'Replace', 'Swap', 'Turn off', 'Close', 'Rename', 'Name'];
const DANGER = /^(Delete|Remove|Clear|Unlink|Unpair|Leave|Turn off|Replace|Restore)\b/;

function okLabel(message: string, opts: ConfirmOptions): string {
  if (opts.ok) return opts.ok;
  const verb = VERBS.find((v) => message.startsWith(`${v} `));
  return verb && verb !== 'Name' && verb !== 'Rename' ? verb : 'OK';
}

/** Renders whichever box is open. Mount it once, near the top of the app. */
export function DialogHost() {
  const [queue, setQueue] = useState<Ask[]>(() => waiting.splice(0));
  useEffect(() => {
    show = (a) => setQueue((q) => [...q, a]);
    return () => { show = null; };
  }, []);
  const cur = queue[0];
  if (!cur) return null;
  const finish = (value: unknown) => {
    setQueue((q) => q.slice(1));
    (cur.done as (v: unknown) => void)(value);
  };
  return <Box key={cur.id} ask={cur} finish={finish} />;
}

function Box({ ask, finish }: { ask: Ask; finish: (v: unknown) => void }) {
  const [text, setText] = useState(ask.kind === 'text' ? ask.opts.value ?? '' : '');
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const okBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (ask.kind === 'text') { input.current?.focus(); input.current?.select(); } else okBtn.current?.focus();
  }, [ask.kind]);
  const cancelValue = ask.kind === 'confirm' ? false : ask.kind === 'text' ? null : undefined;
  const cancel = () => finish(cancelValue);
  // Escape answers this box only, not a form open underneath it (which listens for Escape too).
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      cancelRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    finish(ask.kind === 'confirm' ? true : ask.kind === 'text' ? text : undefined);
  };
  const danger = ask.opts.danger ?? (ask.kind === 'confirm' && DANGER.test(ask.message));
  const lines = ask.message.split('\n');
  return (
    <div className="modal-back ask-back" onClick={cancel}>
      <form className="modal stack ask-box" role="alertdialog" aria-modal aria-label={lines[0]} onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        {lines.map((l, i) => (l ? <p key={i} className={i === 0 ? 'ask-message' : 'ask-more'}>{l}</p> : null))}
        {ask.kind === 'text' && (ask.opts.multiline
          ? <textarea ref={input} rows={3} value={text} placeholder={ask.opts.placeholder} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }} />
          : <input ref={input} value={text} placeholder={ask.opts.placeholder} onChange={(e) => setText(e.target.value)} />)}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {ask.kind !== 'alert' && <button type="button" className="ghost" onClick={cancel}>{ask.opts.cancel ?? 'Cancel'}</button>}
          <button ref={okBtn} type="submit" className={danger ? 'primary danger-fill' : 'primary'}>{okLabel(ask.message, ask.opts)}</button>
        </div>
      </form>
    </div>
  );
}
