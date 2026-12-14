/* Laptop navigation (public/rl/nav.js). On a wide screen the bottom tab bar becomes one "Menu" button in the header. It opens the
 * same four links as a small glass panel under the header. While the person reads down the page the header slides away. It comes
 * back when they scroll up, when the pointer reaches the top edge, or when the keyboard reaches into it. Phones keep the floating
 * tab bar, and nothing here changes them. Plain ES module, no framework. */

export const WIDE_QUERY = "(min-width: 42rem)";   // the same breakpoint as app.css and components.css
export const HIDE_AFTER = 96;                      // px: the header never hides in the first 96 px of the page
export const MIN_SCROLL = 6;                       // px: smaller moves are jitter and keep the current state
export const REVEAL_ZONE = 48;                     // px: a pointer this close to the top edge brings the header back

/* The rule for hiding the header, as a pure function so it can be tested without a browser. */
export function headerHidden({ wasHidden = false, lastY = 0, y = 0, keepOpen = false, pointerNearTop = false } = {}) {
  if (keepOpen || pointerNearTop) return false;   // an open menu, focus in the bar, or the pointer at the top keeps it in view
  if (y <= HIDE_AFTER) return false;              // the top of the page always shows the bar
  const dy = y - lastY;
  if (Math.abs(dy) < MIN_SCROLL) return wasHidden;
  return dy > 0;                                  // scrolling down hides it; scrolling up shows it
}

export function initNav({ doc = document, win = window } = {}) {
  const header = doc.querySelector(".rl-header");
  const button = doc.getElementById("rl-menu-btn");
  const menu = doc.getElementById("rl-tabbar");
  if (!header || !button || !menu) return null;
  const wide = win.matchMedia(WIDE_QUERY);
  let hidden = false;
  let lastY = win.scrollY || 0;
  let pointerNearTop = false;
  let frame = 0;

  const isOpen = () => menu.classList.contains("rl-tabbar--open");
  const focusInBar = () => header.contains(doc.activeElement) || menu.contains(doc.activeElement);

  function setHidden(h) {
    hidden = h;
    header.classList.toggle("rl-header--hidden", h);
  }

  function setOpen(open, { returnFocus = false } = {}) {
    menu.classList.toggle("rl-tabbar--open", open);
    button.setAttribute("aria-expanded", String(open));
    if (open) setHidden(false);
    if (!open && returnFocus) button.focus();
  }

  button.addEventListener("click", () => setOpen(!isOpen()));
  // A link in the panel changes the screen, so the panel closes with it.
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  // A click anywhere else closes the panel without moving focus.
  doc.addEventListener("click", (e) => {
    if (isOpen() && !menu.contains(e.target) && !button.contains(e.target)) setOpen(false);
  });
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen()) return;
    const inside = menu.contains(doc.activeElement) || doc.activeElement === button;
    setOpen(false, { returnFocus: inside });
  });

  // Keyboard focus that reaches the hidden header brings it back.
  header.addEventListener("focusin", () => { if (wide.matches) setHidden(false); });

  // The pointer at the top edge brings the header back, and it stays while the pointer is there.
  doc.addEventListener("pointermove", (e) => {
    const near = e.clientY < REVEAL_ZONE;
    if (near === pointerNearTop) return;
    pointerNearTop = near;
    if (near && wide.matches && hidden) setHidden(false);
  });
  doc.documentElement.addEventListener("pointerleave", () => { pointerNearTop = false; });

  function update() {
    frame = 0;
    if (!wide.matches) { setHidden(false); lastY = win.scrollY || 0; return; }
    const y = Math.max(0, win.scrollY || 0);
    setHidden(headerHidden({ wasHidden: hidden, lastY, y, keepOpen: isOpen() || focusInBar(), pointerNearTop }));
    lastY = y;
  }
  win.addEventListener("scroll", () => { if (!frame) frame = win.requestAnimationFrame(update); }, { passive: true });

  // Crossing the breakpoint resets the panel and the header; the phone bar never hides.
  wide.addEventListener("change", () => { setOpen(false); setHidden(false); });

  return { isOpen, isHidden: () => hidden, setOpen };
}
