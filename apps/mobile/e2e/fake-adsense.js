/**
 * A stand-in for Google's AdSense script in the end-to-end tests, served in its place
 * (fakeAdSense in helpers.ts) so no test reaches Google.
 *
 * Like AdSense, each push fills the next empty <ins class="adsbygoogle"> and then marks it
 * data-ad-status="filled". It also stands in for the consent tools AdSense loads: the
 * googlefc callback queue, googlefc.showRevocationMessage (counted in
 * window.__adChoicesShown) and the IAB's __tcfapi, which says the GDPR applies when a test
 * has set window.__fakeGdprApplies.
 */
(() => {
  'use strict';

  function fillNext() {
    const unit = [...document.querySelectorAll('ins.adsbygoogle')].find(
      (element) => !element.hasAttribute('data-adsbygoogle-status'),
    );
    if (!unit) {
      throw new Error(
        "adsbygoogle.push() error: All 'ins' elements in the DOM with class=adsbygoogle already have ads in them.",
      );
    }
    unit.setAttribute('data-adsbygoogle-status', 'done');
    // Real ads are iframes; this box would otherwise get <ins>'s underline.
    unit.style.textDecoration = 'none';
    const ad = document.createElement('div');
    ad.textContent = 'Test ad';
    ad.style.cssText =
      'display:flex;align-items:center;justify-content:center;border-radius:8px;' +
      'background:#e7ecf8;color:#2b3a67;font:600 14px system-ui,sans-serif;height:' +
      (unit.getAttribute('data-ad-format') === 'horizontal' ? '90px' : '200px');
    unit.appendChild(ad);
    setTimeout(() => unit.setAttribute('data-ad-status', 'filled'), 50);
  }

  const queued = window.adsbygoogle || [];
  window.adsbygoogle = { loaded: true, push: () => fillNext() };
  queued.forEach(() => fillNext());

  window.__adChoicesShown = 0;
  window.__tcfapi = (command, version, callback) => {
    if (command === 'addEventListener') {
      const data = {
        gdprApplies: !!window.__fakeGdprApplies,
        eventStatus: 'tcloaded',
        listenerId: 1,
        tcString: '',
      };
      callback(data, true);
    } else if (command === 'removeEventListener') {
      callback(true);
    }
  };

  const tools = (window.googlefc = window.googlefc || {});
  const waiting = tools.callbackQueue || [];
  tools.showRevocationMessage = () => {
    window.__adChoicesShown += 1;
  };
  const run = (callbacks) => {
    if (typeof callbacks === 'function') callbacks();
    else if (typeof callbacks?.CONSENT_API_READY === 'function') callbacks.CONSENT_API_READY();
  };
  tools.callbackQueue = { push: (...items) => items.forEach(run) };
  waiting.forEach(run);
})();
