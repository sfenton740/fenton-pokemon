/* Christmas flare for the Fenton family site.
   On automatically from December 24 through December 26 (the device's local date), off on every other day.
   Preview any day: add ?christmas=1 to the address. ?christmas=0 forces it off. Nothing is saved, so the preview never sticks. */
(() => {
'use strict';
const q = new URLSearchParams(location.search).get('christmas');
const now = new Date();
const inWindow = now.getMonth() === 11 && now.getDate() >= 24 && now.getDate() <= 26;
const on = q === '1' ? true : q === '0' ? false : inWindow;
if (!on) return;

const HELLO = 'Merry Christmas, Star Trainer Harper and Ace Trainer Carter!';
const PACKS = 'We are opening over 100 packs on Christmas!';
let giftOpen = false;

function speak(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.9; u.pitch = 1.1;
    speechSynthesis.speak(u);
  } catch (e) {}
}

function lights() {
  if (document.querySelector('.xmas-lights')) return;
  const el = document.createElement('div');
  el.className = 'xmas-lights'; el.setAttribute('aria-hidden', 'true'); el.dataset.textcheck = 'skip';
  const colors = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2'];
  const n = Math.max(8, Math.ceil(innerWidth / 44));
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i');
    b.style.left = `calc(${((i + 0.5) / n) * 100}% - 6px)`;
    b.style.color = colors[i % colors.length]; b.style.background = colors[i % colors.length];
    el.appendChild(b);
  }
  const header = document.querySelector('header');
  header.insertAdjacentElement('afterend', el);
}

function snow() {
  if (document.querySelector('.xmas-snow')) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'xmas-snow'; el.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span');
    const size = 5 + Math.random() * 6;
    s.style.left = (Math.random() * 100) + '%';
    s.style.width = s.style.height = size.toFixed(1) + 'px';
    s.style.animationDuration = (9 + Math.random() * 8).toFixed(1) + 's';
    s.style.animationDelay = (-Math.random() * 14).toFixed(1) + 's';
    s.style.opacity = (0.45 + Math.random() * 0.4).toFixed(2);
    el.appendChild(s);
  }
  document.body.appendChild(el);
}

function giftHTML() {
  return giftOpen
    ? `<button type="button" class="xmas-gift open" id="xmasGift" aria-live="polite"><span class="xg-art" aria-hidden="true">🎉</span>
        <span class="xg-txt"><b>Over 100 packs on Christmas!</b><span>Merry Christmas, Harper and Carter! 🎄</span></span></button>`
    : `<button type="button" class="xmas-gift" id="xmasGift"><span class="xg-art" aria-hidden="true">🎁</span>
        <span class="xg-txt"><b>A Christmas present</b><span>Tap to open! 🎄</span></span></button>`;
}

function decorateHome() {
  const app = document.getElementById('app');
  const top = app && app.querySelector('.h-top');
  if (!top || app.querySelector('.xmas-hello')) return;   // only the home page has .h-top
  const hello = document.createElement('section');
  hello.className = 'xmas-hello';
  hello.innerHTML = `<h1>🎄 ${HELLO} 🎄</h1><p>❄️ 🎅 ⛄ ❄️</p>`;
  top.insertAdjacentElement('beforebegin', hello);
  hello.insertAdjacentHTML('afterend', giftHTML());
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('#xmasGift');
  if (!b) return;
  giftOpen = !giftOpen;
  const wrap = document.createElement('div');
  wrap.innerHTML = giftHTML();
  const next = wrap.firstElementChild;
  b.replaceWith(next);
  if (giftOpen) { next.classList.add('shake'); speak('Merry Christmas!'); }
});

function start() {
  document.body.classList.add('xmas');
  lights(); snow(); decorateHome();
  const app = document.getElementById('app');
  new MutationObserver(decorateHome).observe(app, {childList: true});
  window.addEventListener('hashchange', () => { giftOpen = false; });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
