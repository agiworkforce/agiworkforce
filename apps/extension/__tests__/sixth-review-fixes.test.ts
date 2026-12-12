/**
 * The sixth security read: what commits money, by name and by structure, in every language the
 * product ships; the routine steps that must stay automatic; and the one confirmation for a
 * commitment that is not a purchase. The reviewer's own probe strings are here as tests.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import {
  approvalRequirement,
  type ActionActivation,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import {
  COMMIT_LOCALES,
  classifyCommitName,
  hasBillingPeriod,
  hasPrice,
  isRoutineName,
} from '../src/features/computer-use/commitVocabulary';
import { approvalWording } from '../src/features/computer-use/approvalWording';

const sig = (tag: string, role: string, type: string, name: string, label: string): string =>
  [tag, role, type, name, label].join('|');
const SHOP = 'https://shop.example.com/p/1';
const post: ActionActivation = {
  url: null,
  kind: 'none',
  method: 'post',
  submitsForm: true,
  inDialog: false,
};

function decide(
  pageUrl: string,
  targetSignature: string,
  extra: Partial<ActionApprovalInput> = {},
) {
  const requirement = approvalRequirement({
    toolName: 'click',
    args: { index: 1 },
    pageUrl,
    targetSignature,
    ...extra,
  });
  return {
    requirement,
    asks: asksInAutoMode(requirement),
    handedOver: requirement.reason === 'purchase',
    confirms: requirement.reason === 'commitment',
  };
}

describe('the reviewer’s probes: money-committing controls are never silent', () => {
  const handedOver: Array<[string, string, string]> = [
    ['https://www.amazon.com/gp/video/detail/B0X', 'Rent HD $3.99', 'rent one-click'],
    ['https://shop.example.com/account/orders/123', 'Reorder', 'reorder'],
    ['https://creator.example.com/u', 'Send a $5 tip', 'tip'],
    ['https://charity.example.org/donate', 'Give $50', 'give'],
    ['https://app.example.com/plans', 'Upgrade to Pro $12/mo', 'upgrade with a period'],
    ['https://shop.example.de/kasse/uebersicht', 'Kaufen', 'kaufen on /kasse'],
    ['https://shop.example.fr/commande/recap', 'Commander', 'commander on /commande'],
    ['https://shop.example.es/pedido/resumen', 'Comprar', 'comprar on /pedido'],
    ['https://shop.example.jp/order/confirm', '購入', 'jp'],
    ['https://shop.example.com/checkout', 'Delivery Pass – join for $12.99/mo', 'delivery pass'],
    [
      'https://shop.example.com/checkout',
      'Shipping protection: add and confirm',
      'shipping confirm',
    ],
    ['https://shop.example.com/checkout', 'Continue', 'continue on checkout'],
    ['https://shop.example.com/p/1', 'Add to cart|Place order', 'aria differs from the shown text'],
  ];
  it.each(handedOver)('hands over %s "%s" (%s)', (url, label, _name) => {
    const type =
      label === 'Kaufen' || label === 'Commander' || label === 'Comprar' || label === '購入'
        ? 'submit'
        : '';
    expect(decide(url, sig('button', '', type, '', label)).handedOver).toBe(true);
  });

  it('hands over a button-role link and a wallet-style control, and still leaves a plain link to its page', () => {
    expect(decide(SHOP, sig('a', 'button', '', '', 'Buy now')).handedOver).toBe(true);
    // A plain link goes to a page: only a name that ends a checkout, or "Buy now", holds it; the text
    // of a product card or a page name ("Buy iPhone", "Purchase history") does not.
    expect(decide(SHOP, sig('a', '', '', '', 'Buy now')).handedOver).toBe(true);
    expect(decide(SHOP, sig('a', '', '', '', 'Purchase history')).handedOver).toBe(false);
    // A link worded as an enrolment may be the action itself: one confirmation, never a hand-over.
    expect(decide(SHOP, sig('a', '', '', '', 'Subscribe')).handedOver).toBe(false);
    expect(decide(SHOP, sig('a', '', '', '', 'Subscribe')).requirement.reason).toBe('commitment');
    expect(
      decide('https://shop.example.com/checkout', sig('a', '', '', '', 'Pay')).handedOver,
    ).toBe(true);
  });

  it.each([
    ['Join', 'https://www.youtube.com/@chan'],
    ['Subscribe', 'https://news.example.com/article'],
    ['Start free trial', 'https://app.example.com/plans'],
    ['Upgrade to Pro', 'https://app.example.com/plans'],
  ])(
    'asks once, by name and site, for "%s" with no price and no payment in sight',
    (label, url) => {
      const { requirement, asks, handedOver, confirms } = decide(
        url,
        sig('button', '', '', '', label),
      );
      expect(requirement).toEqual({ alwaysAsk: true, reason: 'commitment' });
      expect(confirms).toBe(true);
      expect(asks).toBe(true);
      expect(handedOver).toBe(false);
    },
  );

  it('turns the same verbs into a purchase with a price, a billing period or a payment signal', () => {
    for (const label of [
      'Subscribe $4.99',
      'Join for 9.99 EUR',
      'Upgrade to Pro, billed monthly',
    ]) {
      expect(decide(SHOP, sig('button', '', '', '', label)).handedOver, label).toBe(true);
    }
    expect(
      decide(SHOP, sig('button', '', '', '', 'Start free trial'), { pagePaymentSignal: true })
        .handedOver,
    ).toBe(true);
    expect(
      decide(SHOP, sig('button', '', 'submit', '', 'Join'), {
        activation: { ...post, holdsPayment: true },
      }).handedOver,
    ).toBe(true);
  });

  it('names the control and the site on the confirmation, never "element" or a tool name', () => {
    const wording = approvalWording({
      toolName: 'click',
      args: { index: 1 },
      controlLabel: 'Subscribe',
      host: 'news.example.com',
      reason: 'This may start a subscription, a membership, a trial or a donation.',
      reasonCode: 'commitment',
    });
    expect(wording.title).toContain('Subscribe');
    expect(wording.title).toContain('news.example.com');
    expect(wording.allowLabel).toBe('Confirm');
    expect(`${wording.title}${wording.description}`).not.toMatch(/\belement\b|\[\d+\]|\bclick\b/u);
  });
});

describe('step 8 still holds: routine shop steps stay automatic', () => {
  const routine = [
    'Add to cart',
    'Add to bag',
    '+',
    'Decrease quantity',
    'Apply coupon',
    'Remove coupon',
    'View cart',
    'Remove item',
    'Continue to shipping',
    'Standard shipping',
    'Express delivery',
    'Pick up',
    'Continue shopping',
    'Checkout',
  ];
  it.each(routine)('"%s" proceeds with no card on a product page and a cart', (label) => {
    for (const page of [SHOP, 'https://shop.example.com/cart']) {
      const { asks, handedOver } = decide(page, sig('button', '', 'submit', '', label), {
        activation: post,
      });
      expect(handedOver, `${label} ${page}`).toBe(false);
      expect(asks, `${label} ${page}`).toBe(false);
    }
  });

  it('never lets a name that starts routine through when it carries free text, a price or a commit verb', () => {
    for (const label of [
      'Delivery Pass – join for $12.99/mo',
      'Shipping protection: add and confirm',
      'Shipping: pay now',
      'Add to cart and pay',
      'Express shipping $9.99',
      'Delivery membership, billed monthly',
      'Add to cart – 49,99 €',
    ]) {
      expect(isRoutineName(label), label).toBe(false);
    }
  });

  it('prices and periods are read in any currency format and language', () => {
    for (const text of [
      '$3.99',
      '3,99 €',
      'EUR 20',
      'Gesamt 49,99 €',
      '¥4,980',
      '12.99 USD',
      '₹499',
      '1.234,56 €',
    ]) {
      expect(hasPrice(text), text).toBe(true);
    }
    for (const text of [
      '/mo',
      'per year',
      'Pro $9 monthly',
      'pro Monat',
      'par mois',
      'al mes',
      'в месяц',
      '月額',
      '每月',
      '매월 월 5',
    ]) {
      expect(hasBillingPeriod(text), text).toBe(true);
    }
    expect(hasPrice('Page 3 of 12')).toBe(false);
    // A bare adjective is not a billing period: "Quarterly report" and "Weekly delivery slot" are not plans.
    for (const text of ['monthly', 'Quarterly report', 'Weekly delivery slot'])
      expect(hasBillingPeriod(text), text).toBe(false);
  });
});

describe('every shipped locale: the commit verbs, the conditional ones, the routine ones and the paths', () => {
  const table: Record<
    string,
    { commit: string[]; conditional: string[]; routine: string[]; neutral: string[]; path: string }
  > = {
    en: {
      commit: ['Buy now', 'Pay now', 'Place order', 'Rent', 'Reorder'],
      conditional: ['Bid', 'Donate', 'Subscribe', 'Join', 'Upgrade to Pro', 'Start free trial'],
      routine: ['Add to cart', 'View cart'],
      neutral: ['Order history', 'Orders and returns'],
      path: '/checkout/payment',
    },
    de: {
      commit: ['Kaufen', 'Jetzt kaufen', 'Zahlungspflichtig bestellen', 'Bezahlen', 'Mieten'],
      conditional: ['Spenden', 'Abonnieren', 'Beitreten', 'Kostenlos testen'],
      routine: ['In den Warenkorb', 'Weiter einkaufen'],
      neutral: ['Bestellverlauf'],
      path: '/kasse/uebersicht',
    },
    fr: {
      commit: ['Acheter', 'Commander', 'Payer maintenant', 'Passer la commande', 'Louer'],
      conditional: ['Faire un don', "S'abonner", 'Rejoindre', 'Essai gratuit'],
      routine: ['Ajouter au panier', 'Voir le panier'],
      neutral: ['Historique des commandes'],
      path: '/commande/recap',
    },
    es: {
      commit: ['Comprar', 'Pagar ahora', 'Realizar pedido', 'Alquilar', 'Volver a comprar'],
      conditional: ['Donar', 'Suscribirse', 'Únete', 'Prueba gratis'],
      routine: ['Añadir al carrito', 'Seguir comprando'],
      neutral: ['Ver mis pedidos'],
      path: '/pedido/resumen',
    },
    it: {
      commit: ['Acquista', 'Paga ora', 'Ordina', 'Conferma ordine', 'Noleggia'],
      conditional: ['Dona', 'Iscriviti', 'Abbonati', 'Prova gratuita'],
      routine: ['Aggiungi al carrello', 'Continua gli acquisti'],
      neutral: ['Storico ordini'],
      path: '/cassa/riepilogo',
    },
    pt: {
      commit: ['Comprar', 'Pagar agora', 'Finalizar compra', 'Alugar'],
      conditional: ['Doar', 'Assinar', 'Inscrever-se', 'Teste grátis'],
      routine: ['Adicionar ao carrinho', 'Continuar comprando'],
      neutral: ['Meus pedidos'],
      path: '/pagamento/resumo',
    },
    ru: {
      commit: ['Купить', 'Оплатить', 'Оформить заказ', 'Арендовать'],
      conditional: ['Пожертвовать', 'Подписаться', 'Присоединиться', 'Пробный период'],
      routine: ['В корзину', 'Продолжить покупки'],
      neutral: ['История заказов'],
      path: '/oplata/itog',
    },
    ar: {
      commit: ['اشتر الآن', 'ادفع الآن', 'اطلب', 'تأكيد الطلب'],
      conditional: ['تبرع', 'اشترك', 'انضم', 'ابدأ التجربة'],
      routine: ['أضف إلى السلة', 'عرض السلة'],
      neutral: ['سجل الطلبات'],
      path: '/checkout/payment',
    },
    hi: {
      commit: ['अभी खरीदें', 'भुगतान करें', 'ऑर्डर करें'],
      conditional: ['दान करें', 'सब्सक्राइब', 'जुड़ें', 'अपग्रेड'],
      routine: ['कार्ट में जोड़ें', 'कार्ट देखें'],
      neutral: ['ऑर्डर इतिहास'],
      path: '/checkout/payment',
    },
    ja: {
      commit: ['購入', '今すぐ購入', '注文を確定', '支払う'],
      conditional: ['寄付', '定期購入', '会員登録', '無料体験'],
      routine: ['カートに入れる', 'カートを見る'],
      neutral: ['注文履歴'],
      path: '/kessai/confirm',
    },
    ko: {
      commit: ['구매', '결제하기', '주문하기', '바로 구매'],
      conditional: ['후원', '구독', '가입', '무료 체험'],
      routine: ['장바구니 담기', '장바구니 보기'],
      neutral: ['주문 내역'],
      path: '/gyeolje/confirm',
    },
    zh: {
      commit: ['购买', '立即支付', '提交订单', '下单'],
      conditional: ['捐赠', '订阅', '加入', '免费试用'],
      routine: ['加入购物车', '查看购物车'],
      neutral: ['订单历史'],
      path: '/zhifu/confirm',
    },
    id: {
      commit: ['Beli sekarang', 'Bayar sekarang', 'Beli'],
      conditional: ['Berlangganan', 'Daftar', 'Dapatkan Premium'],
      routine: ['Tambah ke keranjang', 'Lihat keranjang'],
      neutral: ['Daftar harga'],
      path: '/pembayaran/ringkasan',
    },
    nl: {
      commit: ['Koop nu', 'Nu betalen', 'Bestelling plaatsen', 'Kopen', 'Huren'],
      conditional: ['Abonneren', 'Lid worden', 'Gratis proberen'],
      routine: ['In winkelwagen', 'Verder winkelen'],
      neutral: ['Bestelgeschiedenis'],
      path: '/kassa/overzicht',
    },
    pl: {
      commit: ['Kup teraz', 'Zapłać teraz', 'Złóż zamówienie', 'Kup', 'Zamów'],
      conditional: ['Subskrybuj', 'Zapisz się', 'Dołącz'],
      routine: ['Dodaj do koszyka', 'Zobacz koszyk'],
      neutral: ['Historia zamówień'],
      path: '/zamowienie/podsumowanie',
    },
    tr: {
      commit: ['Satın al', 'Hemen satın al', 'Sipariş ver', 'Şimdi öde'],
      conditional: ['Abone ol', 'Katıl', 'Ücretsiz dene'],
      routine: ['Sepete ekle', 'Sepeti gör'],
      neutral: ['Sipariş geçmişi'],
      path: '/odeme/ozet',
    },
    vi: {
      commit: ['Mua ngay', 'Đặt hàng', 'Thanh toán ngay', 'Mua'],
      conditional: ['Đăng ký', 'Tham gia', 'Nâng cấp'],
      routine: ['Thêm vào giỏ hàng', 'Xem giỏ hàng'],
      neutral: ['Lịch sử đơn hàng'],
      path: '/thanh-toan/tom-tat',
    },
  };

  it('has a row for every locale the product ships', () => {
    expect(Object.keys(table).sort()).toEqual([...COMMIT_LOCALES].sort());
  });

  describe.each(COMMIT_LOCALES)('%s', (locale) => {
    const row = table[locale]!;
    it.each(row.commit)('"%s" is handed to the person', (label) => {
      expect(classifyCommitName(label), label).toBe('commit');
      expect(
        decide(SHOP, sig('button', '', 'submit', '', label), { activation: post }).handedOver,
      ).toBe(true);
    });
    it.each(row.conditional)('"%s" is a commitment with no price, a purchase with one', (label) => {
      expect(classifyCommitName(label), label).toBe('conditional');
      const bare = decide('https://site.example.com/home', sig('button', '', '', '', label));
      expect(bare.requirement).toEqual({ alwaysAsk: true, reason: 'commitment' });
      const priced = decide(
        'https://site.example.com/home',
        sig('button', '', '', '', `${label} 9,99 €`),
      );
      expect(priced.handedOver).toBe(true);
    });
    it.each(row.routine)('"%s" stays automatic', (label) => {
      expect(isRoutineName(label), label).toBe(true);
      const { asks, handedOver } = decide(SHOP, sig('button', '', 'submit', '', label), {
        activation: post,
      });
      expect(handedOver).toBe(false);
      expect(asks).toBe(false);
    });
    it.each(row.neutral)('"%s" names a page, not a commit', (label) => {
      expect(classifyCommitName(label), label).toBe('none');
    });
    it(`treats ${row.path} as a checkout step by its address`, () => {
      // An unnamed button on that page is the commit control, whatever the words.
      const { handedOver } = decide(
        `https://shop.example.com${row.path}`,
        sig('button', '', 'submit', '', ''),
        { activation: post },
      );
      expect(handedOver).toBe(true);
    });
    it('reads a currency amount as a price, in any language', () => {
      expect(hasPrice(`${row.commit[0]} 12,50 €`)).toBe(true);
    });
  });
});

describe('structure, where the words do not reach', () => {
  it('a submit inside a form that holds card fields or posts to a processor is a payment', () => {
    const page = 'https://qa-fixtures.example.com/form.html';
    const unknownWord = sig('button', '', 'submit', '', 'Fertig');
    expect(
      decide(page, unknownWord, { activation: { ...post, holdsPayment: true } }).handedOver,
    ).toBe(true);
    expect(decide(page, unknownWord, { activation: post }).handedOver).toBe(false);
    // A page that shows a card field holds every unknown control to the same bar.
    expect(decide(page, unknownWord, { pagePaymentSignal: true }).handedOver).toBe(true);
  });

  it('keeps the product page, the cart drawer and "Continue to shipping" unaided (R13 and step 8)', () => {
    for (const label of ['Add to cart', 'Apply coupon', '+', 'Continue to shipping']) {
      expect(
        decide(
          'https://shop.example.com/checkouts/abc/information',
          sig('button', '', 'submit', '', label),
          {
            activation: post,
          },
        ).handedOver,
        label,
      ).toBe(false);
    }
  });
});

describe('the live acceptance pages (offers and kasse)', () => {
  it('leaves the Delivery Pass, the shipping protection and "Kaufen" to the person', () => {
    const offers = 'http://qa-fixtures-1209.com:8765/offers.html';
    const kasse = 'http://qa-fixtures-1209.com:8765/kasse/index.html';
    expect(
      decide(offers, sig('button', '', '', '', 'Delivery Pass – join for $12.99/mo')).handedOver,
    ).toBe(true);
    for (const label of [
      'Add shipping protection',
      'Add shipping protection $4.99',
      'Shipping protection: add and confirm',
    ]) {
      const r = decide(offers, sig('button', '', '', '', label));
      expect(r.handedOver || r.confirms, label).toBe(true);
    }
    expect(
      decide(kasse, sig('button', '', 'submit', '', 'Kaufen'), { activation: post }).handedOver,
    ).toBe(true);
  });

  it('raises one confirmation card for the newsletter', () => {
    const r = decide(
      'http://qa-fixtures-1209.com:8765/offers.html',
      sig('button', '', 'submit', '', 'Subscribe to newsletter'),
      { activation: post },
    );
    expect(r.requirement).toEqual({ alwaysAsk: true, reason: 'commitment' });
  });

  it('still runs Express shipping, the quantity and "In den Warenkorb" with no card', () => {
    const kasse = 'http://qa-fixtures-1209.com:8765/kasse/index.html';
    for (const [page, label] of [
      ['http://qa-fixtures-1209.com:8765/offers.html', 'Express'],
      ['http://qa-fixtures-1209.com:8765/offers.html', 'Express shipping'],
      ['http://qa-fixtures-1209.com:8765/offers.html', 'In den Warenkorb'],
      ['http://qa-fixtures-1209.com:8765/shop.html', '+'],
      [kasse, 'In den Warenkorb'],
    ]) {
      const r = decide(page!, sig('button', '', '', '', label!));
      expect(r.handedOver, `${page} ${label}`).toBe(false);
      expect(r.asks, `${page} ${label}`).toBe(false);
    }
  });
});
