/** @jsxImportSource preact */
import { render } from 'preact';
import CartDrawer from './CartDrawer';

let host: HTMLElement | undefined;
/** Render the drawer once, on first open, on any page. */
export function mountCart() {
  if (host) return;
  host = document.createElement('div');
  document.body.appendChild(host);
  render(<CartDrawer />, host);
}
