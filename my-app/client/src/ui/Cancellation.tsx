import { useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Order } from '../types/order';
import './Cancellation.css';

const reasons = {
  customer: [
    'I ordered by mistake',
    'I need to change my delivery address',
    'I want to change my items',
    'The delivery will take too long',
    'I placed a duplicate order',
  ],
  restaurant: [
    'An item is sold out',
    'The kitchen is closing early',
    'We cannot meet the preparation time',
    'We cannot accommodate a dietary request',
    'A kitchen equipment issue prevents preparation',
  ],
};

interface Props {
  orderId: number;
  role: keyof typeof reasons;
  disabled?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}

export function CancelOrderButton({ orderId, role, disabled, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [selection, setSelection] = useState('');
  const [custom, setCustom] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const reason = selection === 'Other' ? custom.trim() : selection;
  const recipient = role === 'customer' ? 'restaurant' : 'customer';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason || pending) return;
    setPending(true);
    setError('');
    try {
      await onConfirm(reason);
      dialog.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel this order.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" disabled={disabled || pending}
        onClick={() => {
          setSelection('');
          setCustom('');
          setError('');
          dialog.current?.showModal();
        }}>Cancel order</button>
      {createPortal(
        <dialog ref={dialog} className="cancel-dialog" aria-labelledby={title}
          onCancel={event => { if (pending) event.preventDefault(); }}>
          <form onSubmit={submit}>
            <h2 id={title}>Cancel order #{orderId}?</h2>
            <p>The {recipient} will see your reason in Order History. You cannot undo this action.</p>
            <label>
              Reason for cancellation
              <select required value={selection} disabled={pending}
                onChange={event => setSelection(event.target.value)}>
                <option value="" disabled>Choose a reason</option>
                {reasons[role].map(reason => <option key={reason}>{reason}</option>)}
                <option>Other</option>
              </select>
            </label>
            {selection === 'Other' && (
              <label>
                Message to the {recipient}
                <textarea required maxLength={300} rows={4} value={custom} disabled={pending}
                  placeholder="Explain why you need to cancel"
                  onChange={event => setCustom(event.target.value)} />
                <small>{custom.length} / 300</small>
              </label>
            )}
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <div className="cancel-buttons">
              <button type="button" className="btn btn-secondary" disabled={pending}
                onClick={() => dialog.current?.close()}>Keep order</button>
              <button type="submit" className="btn" disabled={!reason || pending}>
                {pending ? 'Cancelling...' : 'Confirm cancellation'}
              </button>
            </div>
          </form>
        </dialog>, document.body)}
    </>
  );
}

export function CancellationNote({ order }: { order: Order }) {
  if (!order.cancellation) return null;
  return (
    <div className="cancellation-note">
      <strong>Cancelled by the {order.cancellation.by}</strong>
      <div>{order.cancellation.reason}</div>
    </div>
  );
}
