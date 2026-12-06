/**
 * Countdown and redirect for /articles/[slug].
 * The destination is read from the visible "Read original publication" link, which the
 * server rendered after validating it. Nothing is taken from the query string or hash.
 */
const root = document.querySelector<HTMLElement>('[data-redirect]');
const link = document.querySelector<HTMLAnchorElement>('[data-destination]');
const counter = document.querySelector<HTMLElement>('[data-counter]');
const statusEl = document.querySelector<HTMLElement>('[data-status]');
const toggle = document.querySelector<HTMLButtonElement>('[data-toggle]');
const bar = document.querySelector<HTMLElement>('[data-bar]');

function isSafe(href: string): boolean {
  try {
    const u = new URL(href);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch {
    return false;
  }
}

if (root && link && counter && toggle && isSafe(link.href)) {
  const slug = root.dataset.slug ?? '';
  const total = Math.max(1, Math.min(30, Number(root.dataset.delay) || 3));
  let remaining = total;
  let timer: number | undefined;
  let stopped = false;

  const render = () => {
    counter.textContent = String(remaining);
  };

  const go = () => {
    window.location.assign(link.href);
  };

  const tick = () => {
    remaining -= 1;
    render();
    if (remaining <= 0) {
      window.clearInterval(timer);
      if (statusEl) statusEl.textContent = 'Opening the original publication.';
      go();
    }
  };

  const start = () => {
    stopped = false;
    timer = window.setInterval(tick, 1000);
    toggle.textContent = 'Stop redirect';
    bar?.setAttribute('data-stopped', 'false');
    if (statusEl) statusEl.textContent = '';
  };

  const stop = () => {
    stopped = true;
    window.clearInterval(timer);
    toggle.textContent = 'Restart countdown';
    bar?.setAttribute('data-stopped', 'true');
    if (statusEl) statusEl.textContent = 'Redirect stopped. Use the link to continue.';
  };

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    if (stopped) {
      remaining = total;
      render();
      if (bar) {
        bar.style.animation = 'none';
        void bar.offsetWidth;
        bar.style.animation = '';
      }
      start();
    } else {
      stop();
    }
  });

  if (slug) {
    void fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
      keepalive: true,
    }).catch(() => undefined);
  }

  render();
  start();
}
