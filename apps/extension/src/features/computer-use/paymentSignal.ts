/**
 * Whether a page is one where money is entered: a card or bank field is present, or a payment
 * processor's own card frame. A wallet button ("Buy with Shop Pay") or a visible total ("Subtotal
 * $48") alone does not make it one: a product page and a cart drawer have both, and adding to a cart,
 * choosing a size or applying a coupon there is routine. Those buttons are purchases by their own
 * names wherever they appear (approvalPolicy.ts), and a checkout address is a payment page by its
 * address; this answers only what the page itself holds. A check that cannot finish does not read as
 * "no payment".
 *
 * The function is serialised and run inside the page by the debugger (in the extension's isolated
 * world, so the page's own prototypes do not answer for it), which is why it uses nothing outside
 * its own body.
 */
export type PaymentSignalResult = 'payment' | 'none' | 'unreadable';

export function detectPaymentSignals(doc: Document): PaymentSignalResult {
  let failed = false;
  const attempt = (check: () => boolean): boolean => {
    try {
      return check();
    } catch {
      failed = true;
      return false;
    }
  };

  // Every element, through open shadow roots as well: a card field inside a web component is a card
  // field. (A closed shadow root cannot be read; the check then falls back on frames and addresses.)
  const everything = (): Element[] => {
    const found: Element[] = [];
    const walk = (root: Document | ShadowRoot, depth: number): void => {
      for (const element of Array.from(root.querySelectorAll('*'))) {
        found.push(element);
        if (element.shadowRoot) walk(element.shadowRoot, depth);
        // A same-origin frame is part of the page: its card fields are the page's. A cross-origin
        // frame cannot be entered; its address and title are judged below.
        if (depth < 4 && /^(?:iframe|frame)$/i.test(element.localName)) {
          try {
            const inner = (element as HTMLIFrameElement).contentDocument;
            if (inner) walk(inner, depth + 1);
          } catch {
            // Cross-origin: nothing to read.
          }
        }
        if (found.length > 20000) return;
      }
    };
    walk(doc, 0);
    return found;
  };

  const cardAttributes =
    /^(?:cc-.+|cardnumber|card[-_ ]?number|cvv2?|cvc2?|cc[-_]?(?:num|number|csc|exp))$/i;
  const bankAttributes =
    /^(?:iban|routing[-_ ]?number|sort[-_ ]?code|sortcode|account[-_ ]?number|accountnumber|bsb)$/i;

  // A field the browser itself would fill with a card, or that is named for one.
  const cardField = (): boolean =>
    everything().some((element) => {
      if (!/^(?:input|select|textarea)$/i.test(element.localName)) return false;
      const autocomplete = (element.getAttribute('autocomplete') ?? '').toLowerCase();
      if (autocomplete.split(/\s+/).some((token) => token.startsWith('cc-'))) return true;
      const name = element.getAttribute('name') ?? '';
      const id = element.getAttribute('id') ?? '';
      return (
        cardAttributes.test(name) || cardAttributes.test(id) || /card.?number|cvv|cvc/i.test(name)
      );
    });

  // A bank field: an IBAN, a routing or sort code, an account number to be debited.
  const bankField = (): boolean =>
    everything().some((element) => {
      if (!/^(?:input|select|textarea)$/i.test(element.localName)) return false;
      const name = element.getAttribute('name') ?? '';
      const id = element.getAttribute('id') ?? '';
      return (
        bankAttributes.test(name) ||
        bankAttributes.test(id) ||
        /iban|routing|sort.?code|account.?number|\bbsb\b/i.test(name)
      );
    });

  // A payment processor's own card frame (the long list of hosted fields), or a frame that says it is
  // a secure card or payment frame. Wallet and instalment buttons (PayPal, Google Pay, Amazon Pay,
  // Klarna) are not listed: they sit on product pages too.
  const processorFrame = (): boolean => {
    const processors =
      /(^|\.)(stripe\.com|stripe\.network|braintreegateway\.com|braintree-api\.com|adyen\.com|adyenpayments\.com|squareup\.com|squarecdn\.com|checkout\.com|razorpay\.com|authorize\.net|authorizenet\.com|mollie\.com|worldpay\.com|cybersource\.com|recurly\.com|chargebee\.com|shopifycs\.com|paddle\.com|lemonsqueezy\.com|gumroad\.com|payu\.com|payu\.in|bluesnap\.com|2checkout\.com|verifone\.com|dlocal\.com|paystack\.co|flutterwave\.com|sumup\.com|nmi\.com|cardinalcommerce\.com|secure-payments\.com|securepay\.com\.au|ebanx\.com|mercadopago\.com|pagseguro\.uol\.com\.br|cloudpayments\.ru|yookassa\.ru|alipay\.com|tenpay\.com|payjp\.jp|komoju\.com)$/i;
    const hint =
      /secure (?:card|payment)|card (?:number|details|input)|payment (?:frame|form|field)|hosted field/i;
    // A processor loads frames on every page for fraud detection (Stripe's metrics controllers, a
    // hidden `m.stripe.network` frame) and for its express checkout button: neither takes a card. They
    // are told apart by the frame's own name and by the PATH of its address (never the query or the
    // fragment: a real card frame's address carries `controllerId=__privateStripeController1`), and
    // a frame that is hidden is judged by how it is drawn, not by an inline `width:1px` that a real
    // card frame also carries with `min-width:100%`.
    const notACardName = /^__privateStripe(?:Metrics)?Controller\d*$/i;
    const notACardPath =
      /(?:^|\/)(?:m-outer|controller-with-preconnect|inner\.html|elements-inner-(?:express-?checkout|payment-request|payment-method-messaging|link)|express-?checkout)/i;
    const layoutAvailable = doc.documentElement.getBoundingClientRect().height > 0;
    // A processor's helper frames that are drawn out of sight (a device or fraud collector, a 3-D Secure
    // challenge, a tracking pixel) take no card.
    const notACardHelper =
      /device|collector|finger-?print|3ds|threeds|challenge|risk|metrics|tracking|pixel|beacon|analytics|telemetry/i;
    // 'self': the frame itself is marked hidden, which a card frame never is. 'drawn': it is not drawn
    // (a zero or 1px box), which is also what a card frame inside a hidden new-card section ("use a new
    // card" under a saved one) looks like, so that kind still counts by its processor host or its title.
    const hiddenFrame = (frame: Element): 'self' | 'drawn' | false => {
      if (frame.getAttribute('aria-hidden') === 'true' || frame.hasAttribute('hidden'))
        return 'self';
      const style = (frame.getAttribute('style') ?? '').replace(/\s+/g, '').toLowerCase();
      if (/display:none|visibility:hidden/.test(style)) return 'self';
      if (layoutAvailable) {
        const box = frame.getBoundingClientRect();
        return box.width <= 1 || box.height <= 1 ? 'drawn' : false;
      }
      const small = (value: string | null): boolean =>
        value !== null && /^(?:0|1)(?:px)?$/.test(value.trim());
      return (small(frame.getAttribute('width')) || /(?:^|;)width:(?:0|1)px/.test(style)) &&
        !/min-width/.test(style)
        ? 'self'
        : false;
    };
    for (const frame of everything().filter((element) => element.localName === 'iframe')) {
      const hidden = hiddenFrame(frame);
      if (hidden === 'self') continue;
      if (notACardName.test(frame.getAttribute('name') ?? '')) continue;
      let host = '';
      let path = '';
      try {
        const url = new URL((frame as HTMLIFrameElement).src, doc.location.href);
        host = url.hostname;
        path = url.pathname;
      } catch {
        // A frame with an unreadable address says nothing either way.
      }
      if (host === 'm.stripe.network' || notACardPath.test(path)) continue;
      const titled = hint.test(
        `${frame.getAttribute('title') ?? ''} ${frame.getAttribute('name') ?? ''}`,
      );
      if (hidden === 'drawn') {
        if (titled || (host && processors.test(host) && !notACardHelper.test(path))) return true;
        continue;
      }
      if (host && processors.test(host)) return true;
      if (titled) return true;
    }
    return false;
  };

  for (const sign of [cardField, bankField, processorFrame]) if (attempt(sign)) return 'payment';
  // A check that could not finish is not an answer: with nothing else to go on, the page is
  // treated as taking payment.
  return failed ? 'unreadable' : 'none';
}
