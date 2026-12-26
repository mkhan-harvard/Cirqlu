/**
 * A stand-in for Stripe.js (https://js.stripe.com) that pays the dev server's in-memory
 * Stripe. dev-server.ts serves it at /__fake-stripe/stripe.js, with its own address filled
 * in below. The web build loads it in place of Stripe.js when
 * EXPO_PUBLIC_STRIPE_JS_URL points to it (development builds only), which the end-to-end
 * tests do.
 *
 * It has what the web checkout uses: Elements with the Payment Element (one card number
 * field here), elements.submit() and stripe.confirmPayment(). Test cards:
 *   4242 4242 4242 4242   pays
 *   4000 0000 0000 0002   declined
 *   4000 0000 0000 9995   declined: insufficient funds
 * Any other 16 digits pay too.
 */
(function () {
  'use strict';

  var ORIGIN = '__ORIGIN__';
  var DECLINES = {
    4000000000000002: { decline_code: 'generic_decline', message: 'Your card was declined.' },
    4000000000009995: {
      decline_code: 'insufficient_funds',
      message: 'Your card has insufficient funds.',
    },
  };

  function digits(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function unsupported(name) {
    return function () {
      return Promise.reject(new Error('The test Stripe.js has no ' + name + '.'));
    };
  }

  function createPaymentElement(options) {
    var listeners = {};
    var root = null;
    var input = null;
    var message = null;

    function emit(type, event) {
      (listeners[type] || []).slice().forEach(function (listener) {
        listener(event);
      });
    }

    var element = {
      mount: function (target) {
        var node = typeof target === 'string' ? document.querySelector(target) : target;
        var id = 'test-card-' + Math.random().toString(36).slice(2);
        var appearance = (options && options.appearance) || {};
        var variables = appearance.variables || {};

        root = document.createElement('div');
        root.setAttribute('data-testid', 'test-payment-element');
        root.style.cssText =
          'display:flex;flex-direction:column;gap:6px;font:14px ' +
          (variables.fontFamily || 'system-ui, sans-serif') +
          ';color:' +
          (variables.colorText || 'inherit');

        var label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = 'Card number';

        input = document.createElement('input');
        input.id = id;
        input.inputMode = 'numeric';
        input.autocomplete = 'cc-number';
        input.placeholder = '4242 4242 4242 4242';
        input.style.cssText =
          'padding:12px;font-size:16px;font-family:inherit;border:1px solid #c4c4cc;border-radius:' +
          (variables.borderRadius || '8px') +
          ';background:' +
          (variables.colorBackground || '#fff') +
          ';color:inherit';
        input.addEventListener('input', function () {
          message.textContent = '';
          var number = digits(input.value);
          emit('change', {
            elementType: 'payment',
            empty: number.length === 0,
            complete: number.length === 16,
            collapsed: false,
            value: { type: 'card' },
          });
        });

        message = document.createElement('div');
        message.setAttribute('role', 'alert');
        message.style.color = variables.colorDanger || '#df1b41';

        var note = document.createElement('div');
        note.textContent = 'Test payment form. No real card is charged.';
        note.style.opacity = '0.7';

        root.append(label, input, message, note);
        node.appendChild(root);
        setTimeout(function () {
          emit('ready', { elementType: 'payment' });
        }, 0);
      },
      on: function (type, listener) {
        (listeners[type] = listeners[type] || []).push(listener);
        return element;
      },
      off: function (type, listener) {
        listeners[type] = (listeners[type] || []).filter(function (item) {
          return item !== listener;
        });
        return element;
      },
      update: function () {},
      focus: function () {
        if (input) input.focus();
      },
      blur: function () {
        if (input) input.blur();
      },
      clear: function () {
        if (input) input.value = '';
      },
      collapse: function () {},
      unmount: function () {
        if (root) root.remove();
        root = null;
        input = null;
      },
      destroy: function () {
        element.unmount();
        listeners = {};
      },
      cardNumber: function () {
        return input ? digits(input.value) : '';
      },
      showError: function (text) {
        if (message) message.textContent = text;
      },
    };
    return element;
  }

  function Stripe(publishableKey) {
    if (typeof publishableKey !== 'string' || publishableKey.indexOf('pk_') !== 0) {
      throw new Error('Stripe() needs a publishable key (pk_test_…).');
    }

    return {
      elements: function (options) {
        var clientSecret = options && options.clientSecret;
        var payment = null;
        var elements = {
          create: function (type, elementOptions) {
            if (type !== 'payment') {
              throw new Error('The test Stripe.js only has the Payment Element.');
            }
            if (!clientSecret) {
              throw new Error('The Payment Element needs a clientSecret in elements().');
            }
            payment = createPaymentElement(Object.assign({}, options, elementOptions));
            return payment;
          },
          getElement: function (type) {
            return type === 'payment' ? payment : null;
          },
          update: function () {},
          fetchUpdates: function () {
            return Promise.resolve({});
          },
          submit: function () {
            var number = payment ? payment.cardNumber() : '';
            if (number.length === 16) return Promise.resolve({});
            var text =
              number.length === 0
                ? 'Your card number is incomplete.'
                : 'Your card number is invalid.';
            if (payment) payment.showError(text);
            return Promise.resolve({
              error: { type: 'validation_error', code: 'incomplete_number', message: text },
            });
          },
          clientSecret: function () {
            return clientSecret;
          },
          card: function () {
            return payment ? payment.cardNumber() : '';
          },
        };
        return elements;
      },

      confirmPayment: function (params) {
        var elements = params.elements;
        var secret = params.clientSecret || elements.clientSecret();
        var id = String(secret).split('_secret_')[0];
        var number = elements.card();
        var decline = DECLINES[number];
        if (decline) {
          return Promise.resolve({
            error: {
              type: 'card_error',
              code: 'card_declined',
              decline_code: decline.decline_code,
              message: decline.message,
            },
          });
        }
        return fetch(ORIGIN + '/__fake-stripe/confirm/' + encodeURIComponent(id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_secret: secret }),
        })
          .then(function (response) {
            return response.json();
          })
          .then(
            function (body) {
              if (body.error) {
                return {
                  error:
                    typeof body.error === 'string'
                      ? { type: 'invalid_request_error', message: body.error }
                      : body.error,
                };
              }
              return { paymentIntent: body.payment_intent };
            },
            function () {
              return {
                error: {
                  type: 'api_connection_error',
                  message: "Couldn't reach Stripe. Check your connection and try again.",
                },
              };
            },
          );
      },

      // What @stripe/react-stripe-js checks for to accept this as Stripe.
      createToken: unsupported('createToken'),
      createPaymentMethod: unsupported('createPaymentMethod'),
      confirmCardPayment: unsupported('confirmCardPayment'),
      _registerWrapper: function () {},
      registerAppInfo: function () {},
    };
  }

  // The release @stripe/stripe-js expects (it warns about any other).
  Stripe.version = 'endive';
  window.Stripe = Stripe;
})();
