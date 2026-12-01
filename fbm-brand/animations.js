// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/**
 * Pixar Luxo Jr.-inspired 2D SVG animations for the fbm / daph microchip mark.
 * Works via classic <script src="./animations.js"> (including file://) via window.FbmBrandAnimations.
 */
(function (global) {
  const CAPTIONS = {
    squash:
      '1. Socket Squash — Hops in from the left with squash-and-stretch, stomps a placeholder dot flat in two bounces, ripples "daph", and settles with a proud tilt.',
    hopper:
      '2. Letter-Hopper — Enters from the right and bounces across h → p → a → d (each letter ducks on contact) before leaping into its resting spot.',
    pinwalk:
      '3. Pin-Walk & Snap — Bottom pins scuttle like tiny legs, then the chip crouches, does a 90° flip-hop, and all 8 pins tuck in and snap out on landing.',
    peer:
      '4. Curious Peer — Snappy ~1.4s entrance: drops in with a rubbery bounce, leans curiously toward "daph" like Luxo Jr., gives one happy hop, and settles.',
  };

  function getParts(root) {
    return {
      chip: root.querySelector('.chip-actor'),
      dot: root.querySelector('.socket-dot'),
      letters: ['d', 'a', 'p', 'h'].map((k) => root.querySelector(`[data-l="${k}"]`)).filter(Boolean),
      pins: {
        t1: root.querySelector('.pin-t1'),
        t2: root.querySelector('.pin-t2'),
        b1: root.querySelector('.pin-b1'),
        b2: root.querySelector('.pin-b2'),
        l1: root.querySelector('.pin-l1'),
        l2: root.querySelector('.pin-l2'),
        r1: root.querySelector('.pin-r1'),
        r2: root.querySelector('.pin-r2'),
      },
    };
  }

  function createController(root) {
    const { chip, dot, letters, pins } = getParts(root);
    const allPins = Object.values(pins).filter(Boolean);
    let activeAnims = [];

    function track(anim) {
      activeAnims.push(anim);
      return anim;
    }

    function reset() {
      for (const a of activeAnims) a.cancel();
      activeAnims = [];
      chip.style.transform = '';
      chip.style.opacity = '1';
      if (dot) {
        dot.style.opacity = '0';
        dot.style.transform = '';
      }
      for (const l of letters) l.style.transform = '';
      for (const p of allPins) {
        p.style.transform = '';
        p.style.opacity = '1';
      }
    }

    function play(id, options = {}) {
      const slow = Boolean(options.slow);
      const dur = (ms) => (slow ? ms * 2 : ms);
      reset();

      if (id === 'squash') {
        if (dot) {
          track(
            dot.animate(
              [
                { opacity: 0.9, transform: 'scale(1, 1)', offset: 0 },
                { opacity: 0.9, transform: 'scale(1, 1)', offset: 0.54 },
                { opacity: 0.9, transform: 'scale(1.5, 0.45)', offset: 0.58 },
                { opacity: 0.9, transform: 'scale(1.15, 0.7)', offset: 0.65 },
                { opacity: 0.85, transform: 'scale(1.9, 0.12)', offset: 0.72 },
                { opacity: 0, transform: 'scale(2.1, 0)', offset: 0.78 },
                { opacity: 0, transform: 'scale(2.1, 0)', offset: 1 },
              ],
              { duration: dur(2200), fill: 'forwards', easing: 'linear' },
            ),
          );
        }

        track(
          chip.animate(
            [
              { opacity: 0, transform: 'translate(-96px, 0px) scale(1, 1) rotate(0deg)', offset: 0 },
              { opacity: 1, transform: 'translate(-88px, 0px) scale(1.15, 0.82) rotate(0deg)', offset: 0.06 },
              { opacity: 1, transform: 'translate(-66px, -24px) scale(0.86, 1.18) rotate(8deg)', offset: 0.16 },
              { opacity: 1, transform: 'translate(-44px, 0px) scale(1.22, 0.76) rotate(0deg)', offset: 0.26 },
              { opacity: 1, transform: 'translate(-44px, 0px) scale(0.95, 1.06) rotate(0deg)', offset: 0.31 },
              { opacity: 1, transform: 'translate(-44px, 1px) scale(1.18, 0.78) rotate(-4deg)', offset: 0.36 },
              { opacity: 1, transform: 'translate(-20px, -28px) scale(0.84, 1.2) rotate(10deg)', offset: 0.46 },
              { opacity: 1, transform: 'translate(0px, -2px) scale(1.26, 0.72) rotate(0deg)', offset: 0.56 },
              { opacity: 1, transform: 'translate(0px, -18px) scale(0.88, 1.16) rotate(-5deg)', offset: 0.64 },
              { opacity: 1, transform: 'translate(0px, 1px) scale(1.28, 0.7) rotate(0deg)', offset: 0.72 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(0.94, 1.08) rotate(0deg)', offset: 0.79 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(9deg)', offset: 0.87 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(9deg)', offset: 0.93 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(0deg)', offset: 1 },
            ],
            { duration: dur(2200), fill: 'forwards', easing: 'ease-in-out' },
          ),
        );

        letters.forEach((el, i) => {
          track(
            el.animate(
              [
                { transform: 'translateY(0px) scaleY(1)' },
                { transform: 'translateY(-3px) scaleY(1.08)' },
                { transform: 'translateY(0.5px) scaleY(0.95)' },
                { transform: 'translateY(0px) scaleY(1)' },
              ],
              {
                duration: dur(320),
                delay: dur(1560 + i * 55),
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              },
            ),
          );
        });
      } else if (id === 'hopper') {
        track(
          chip.animate(
            [
              { opacity: 0, transform: 'translate(104px, -22px) scale(0.88, 1.14) rotate(-10deg)', offset: 0 },
              { opacity: 1, transform: 'translate(84px, -26px) scale(0.86, 1.16) rotate(-8deg)', offset: 0.08 },
              { opacity: 1, transform: 'translate(65px, -11px) scale(1.2, 0.76) rotate(0deg)', offset: 0.16 },
              { opacity: 1, transform: 'translate(59px, -28px) scale(0.86, 1.16) rotate(-10deg)', offset: 0.24 },
              { opacity: 1, transform: 'translate(53px, -11px) scale(1.2, 0.76) rotate(0deg)', offset: 0.32 },
              { opacity: 1, transform: 'translate(47px, -28px) scale(0.86, 1.16) rotate(-10deg)', offset: 0.40 },
              { opacity: 1, transform: 'translate(42px, -10px) scale(1.2, 0.76) rotate(0deg)', offset: 0.48 },
              { opacity: 1, transform: 'translate(36px, -28px) scale(0.86, 1.16) rotate(-10deg)', offset: 0.56 },
              { opacity: 1, transform: 'translate(31px, -12px) scale(1.22, 0.74) rotate(0deg)', offset: 0.64 },
              { opacity: 1, transform: 'translate(14px, -32px) scale(0.84, 1.2) rotate(-14deg)', offset: 0.75 },
              { opacity: 1, transform: 'translate(0px, 1px) scale(1.28, 0.7) rotate(0deg)', offset: 0.85 },
              { opacity: 1, transform: 'translate(0px, -2px) scale(0.92, 1.1) rotate(3deg)', offset: 0.92 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(0deg)', offset: 1 },
            ],
            { duration: dur(2100), fill: 'forwards', easing: 'linear' },
          ),
        );

        const hitOffsets = [0.16, 0.32, 0.48, 0.64];
        [...letters].reverse().forEach((el, idx) => {
          track(
            el.animate(
              [
                { transform: 'scale(1, 1) translateY(0)' },
                { transform: 'scale(1.16, 0.66) translateY(2px)' },
                { transform: 'scale(0.94, 1.1) translateY(-1px)' },
                { transform: 'scale(1, 1) translateY(0)' },
              ],
              {
                duration: dur(320),
                delay: dur(2100 * hitOffsets[idx] - 10),
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              },
            ),
          );
        });
      } else if (id === 'pinwalk') {
        track(
          chip.animate(
            [
              { opacity: 0, transform: 'translate(-84px, 0px) rotate(0deg) scale(1, 1)', offset: 0 },
              { opacity: 1, transform: 'translate(-74px, -2px) rotate(-4deg) scale(1, 1)', offset: 0.06 },
              { opacity: 1, transform: 'translate(-60px, 0px) rotate(4deg) scale(1, 1)', offset: 0.14 },
              { opacity: 1, transform: 'translate(-46px, -2px) rotate(-4deg) scale(1, 1)', offset: 0.22 },
              { opacity: 1, transform: 'translate(-32px, 0px) rotate(4deg) scale(1, 1)', offset: 0.30 },
              { opacity: 1, transform: 'translate(-18px, -2px) rotate(-4deg) scale(1, 1)', offset: 0.38 },
              { opacity: 1, transform: 'translate(-4px, 0px) rotate(3deg) scale(1, 1)', offset: 0.46 },
              { opacity: 1, transform: 'translate(0px, 0px) rotate(0deg) scale(1, 1)', offset: 0.52 },
              { opacity: 1, transform: 'translate(0px, 1px) rotate(0deg) scale(1.2, 0.78)', offset: 0.61 },
              { opacity: 1, transform: 'translate(0px, -24px) rotate(45deg) scale(0.9, 1.12)', offset: 0.71 },
              { opacity: 1, transform: 'translate(0px, -2px) rotate(90deg) scale(1.22, 0.78)', offset: 0.82 },
              { opacity: 1, transform: 'translate(0px, -1px) rotate(90deg) scale(0.95, 1.06)', offset: 0.90 },
              { opacity: 1, transform: 'translate(0px, 0px) rotate(90deg) scale(1, 1)', offset: 1 },
            ],
            { duration: dur(2100), fill: 'forwards', easing: 'ease-in-out' },
          ),
        );

        if (pins.b1 && pins.b2) {
          track(
            pins.b1.animate(
              [{ transform: 'translateY(0px)' }, { transform: 'translateY(-14px)' }, { transform: 'translateY(0px)' }],
              { duration: dur(180), iterations: 6, easing: 'ease-in-out' },
            ),
          );
          track(
            pins.b2.animate(
              [{ transform: 'translateY(-14px)' }, { transform: 'translateY(0px)' }, { transform: 'translateY(-14px)' }],
              { duration: dur(180), iterations: 6, easing: 'ease-in-out' },
            ),
          );
        }

        const tuckVectors = [
          [pins.t1, 'translateY(26px)'],
          [pins.t2, 'translateY(26px)'],
          [pins.b1, 'translateY(-26px)'],
          [pins.b2, 'translateY(-26px)'],
          [pins.l1, 'translateX(26px)'],
          [pins.l2, 'translateX(26px)'],
          [pins.r1, 'translateX(-26px)'],
          [pins.r2, 'translateX(-26px)'],
        ];
        tuckVectors.forEach(([el, vec]) => {
          if (!el) return;
          track(
            el.animate([{ transform: 'translate(0, 0)' }, { transform: vec }, { transform: 'translate(0, 0)' }], {
              duration: dur(280),
              delay: dur(2100 * 0.81),
              easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
            }),
          );
        });
      } else if (id === 'peer') {
        track(
          chip.animate(
            [
              { opacity: 0, transform: 'translateY(-30px) scale(0.86, 1.18) rotate(0deg)', offset: 0 },
              { opacity: 1, transform: 'translateY(-18px) scale(0.88, 1.14) rotate(0deg)', offset: 0.12 },
              { opacity: 1, transform: 'translateY(1px) scale(1.24, 0.74) rotate(0deg)', offset: 0.28 },
              { opacity: 1, transform: 'translateY(-5px) scale(0.94, 1.08) rotate(0deg)', offset: 0.38 },
              { opacity: 1, transform: 'translateY(0px) scale(1, 1) rotate(0deg)', offset: 0.46 },
              { opacity: 1, transform: 'translate(2px, 0px) scale(1, 1) rotate(12deg)', offset: 0.58 },
              { opacity: 1, transform: 'translate(2px, 0px) scale(1, 1) rotate(12deg)', offset: 0.70 },
              { opacity: 1, transform: 'translate(0px, 1px) scale(1.14, 0.84) rotate(0deg)', offset: 0.76 },
              { opacity: 1, transform: 'translate(0px, -10px) scale(0.92, 1.1) rotate(-3deg)', offset: 0.85 },
              { opacity: 1, transform: 'translate(0px, 1px) scale(1.12, 0.88) rotate(0deg)', offset: 0.93 },
              { opacity: 1, transform: 'translate(0px, 0px) scale(1, 1) rotate(0deg)', offset: 1 },
            ],
            { duration: dur(1450), fill: 'forwards', easing: 'ease-in-out' },
          ),
        );
      }
    }

    return { play, reset };
  }

  function brandMarkup() {
    return `
      <span class="logo-slot">
        <span class="socket-dot"></span>
        <svg class="chip-actor" viewBox="92 92 328 328" width="22" height="22" aria-hidden="true">
          <rect x="128" y="128" width="256" height="256" rx="32" />
          <rect class="pin-t1" x="198" y="92" width="20" height="28" rx="4" />
          <rect class="pin-t2" x="294" y="92" width="20" height="28" rx="4" />
          <rect class="pin-b1" x="198" y="392" width="20" height="28" rx="4" />
          <rect class="pin-b2" x="294" y="392" width="20" height="28" rx="4" />
          <rect class="pin-l1" x="92" y="198" width="28" height="20" rx="4" />
          <rect class="pin-l2" x="92" y="294" width="28" height="20" rx="4" />
          <rect class="pin-r1" x="392" y="198" width="28" height="20" rx="4" />
          <rect class="pin-r2" x="392" y="294" width="28" height="20" rx="4" />
        </svg>
      </span>
      <span class="wordmark">
        <span class="letter" data-l="d">d</span><span class="letter" data-l="a">a</span><span class="letter" data-l="p">p</span><span class="letter" data-l="h">h</span>
      </span>
    `;
  }

  global.FbmBrandAnimations = { CAPTIONS, createController, brandMarkup };
})(window);
