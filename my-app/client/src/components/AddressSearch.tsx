import { useEffect, useRef, useState } from 'react';
import { lookupAddress, type AddressOption, type CustomerProfile } from '../api/customerProfile';
import './AddressSearch.css';

interface Props {
  error: string | null;
  onError: (message: string) => void;
  token: string;
  value: string;
  disabled: boolean;
  saved: boolean;
  onChange: (profile: CustomerProfile) => void;
}

export function AddressSearch({ error, onError, token, value, disabled, saved, onChange }: Props) {
  const [options, setOptions] = useState<AddressOption[]>([]);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [focused, setFocused] = useState(false);
  const open = focused && options.length > 0 && !disabled && !saved;

  function stop() {
    window.clearTimeout(timer.current);
    request.current?.abort();
  }

  useEffect(() => stop, [token, disabled]);

  function close() {
    setOptions([]);
    setActive(-1);
  }

  function fail(error: unknown) {
    setMessage('');
    onError(error instanceof Error ? error.message : 'Address lookup failed. Try again.');
  }

  async function verify(address: string) {
    stop();
    close();
    const controller = new AbortController();
    request.current = controller;
    setMessage('Checking the building...');
    try {
      const match = await lookupAddress(token, address, controller.signal, true);
      if (controller.signal.aborted) return;
      onChange(match);
      setMessage('Building found. Check the blue pin and save your address.');
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    }
  }

  function update(address: string) {
    stop();
    close();
    onChange({ deliveryAddress: address, city: 'Montréal', country: 'Canada', latitude: null, longitude: null });
    const query = address.trim();
    if (query.length < 3) {
      setMessage('Start with the building number and street name.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setMessage('Searching Montréal...');
    timer.current = window.setTimeout(async () => {
      try {
        const matches = await lookupAddress(token, query, controller.signal);
        if (controller.signal.aborted) return;
        setOptions(matches);
        setMessage(matches.length ? 'Choose an address to verify it.' : 'No building found yet. Check the number and street.');
      } catch (error) {
        if (!controller.signal.aborted) fail(error);
      }
    }, 250);
  }

  function choose(option: AddressOption) {
    onChange({ deliveryAddress: option.deliveryAddress, city: option.city, country: option.country,
      latitude: null, longitude: null });
    if (!/^\d/.test(option.deliveryAddress)) {
      close();
      setMessage('Add your building number before the street name.');
      requestAnimationFrame(() => input.current?.setSelectionRange(0, 0));
      return;
    }
    void verify(option.deliveryAddress);
  }

  return (
    <div className="form-row address-search">
      <label htmlFor="delivery-address">Delivery address</label>
      <div className="address-input">
        <input ref={input} id="delivery-address" role="combobox" autoComplete="off" aria-autocomplete="list"
          aria-expanded={open} aria-controls="delivery-options"
          aria-activedescendant={active >= 0 ? 'delivery-option-' + active : undefined}
          aria-describedby={error ? 'delivery-error' : 'address-feedback'} aria-invalid={!!error}
          placeholder="1455 Boulevard De Maisonneuve Ouest" maxLength={200}
          required disabled={disabled} value={value}
          onChange={event => update(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); setActive(-1); }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              stop();
              close();
              setMessage('');
            }
            if (!open) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const delta = event.key === 'ArrowDown' ? 1 : -1;
              const next = active < 0 && delta < 0 ? options.length - 1 : (active + delta + options.length) % options.length;
              setActive(next);
              document.getElementById('delivery-option-' + next)?.scrollIntoView({ block: 'nearest' });
            } else if (event.key === 'Enter') {
              event.preventDefault();
              choose(options[active < 0 ? 0 : active]);
            }
          }} />
        <ul id="delivery-options" role="listbox" aria-label="Montréal addresses" hidden={!open}>
          {options.map((option, index) => (
            <li key={option.deliveryAddress} id={'delivery-option-' + index} role="option"
              aria-selected={active === index}
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(option)}>
              <strong>{option.deliveryAddress}</strong>
              <small>{option.city}, QC {option.postcode}</small>
            </li>
          ))}
        </ul>
      </div>
      <small id="address-feedback" role="status">{error || saved || disabled ? null : message}</small>
    </div>
  );
}
