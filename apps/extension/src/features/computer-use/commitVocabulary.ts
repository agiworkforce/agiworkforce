/**
 * What commits money or an order, by name, in every language the product ships, from one table.
 * A list can never be complete, so this is one of two signals: the other is structure (a card field,
 * a processor's frame or form, a checkout address), which the policy reads without any words.
 *
 * Three kinds of control are told apart here:
 *   - a commit: it spends money or places an order whatever else is on the page (buy, pay, rent,
 *     reorder, bid, donate, a final "place order"); it is handed to the person.
 *   - a conditional commit: subscribe, join, upgrade, start a trial. With a price, a billing period or
 *     a payment on the page it is a commit; with none it is still consequential (one confirmation).
 *   - routine: a closed list of reversible shop steps (add to cart, view the cart, continue to a named
 *     step), matched whole, never by a prefix with free text after it.
 * A price, a billing period or a commit verb in any name of a control keeps it from being routine.
 */

export const COMMIT_LOCALES = [
  'ar',
  'de',
  'en',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'zh',
  'nl',
  'pl',
  'tr',
  'vi',
  'id',
] as const;
export type CommitLocale = (typeof COMMIT_LOCALES)[number];

interface LocaleWords {
  /** Phrases that commit wherever they appear in a name ("place order", "pay now"). Regex source. */
  readonly phrases: readonly string[];
  /** Verbs that commit when they are the whole name, or lead it with a price after. Regex source. */
  readonly verbs: readonly string[];
  /** Verbs that commit only when the name is the verb alone or carries a price ("give", "tip", "bid"). */
  readonly bare: readonly string[];
  /** Subscribe, join, upgrade, start a trial: a commit with a price or payment, else a commitment. */
  readonly conditional: readonly string[];
  /**
   * Unambiguous commit stems that count anywhere in a short name ("Sofort-Kaufen", "Jetzt mit 1-Click
   * kaufen", "今すぐ買う"): words that are not also the usual noun for a page.
   */
  readonly anywhere?: readonly string[];
  /**
   * Commit verbs that end a short name in a verb-final language ("この商品を購入", "Hemen al"): matched
   * at the end of the name only, so a noun that starts with the same word (購入履歴) stays a page.
   */
  readonly finals?: readonly string[];
  /** Checkout address segments, in Latin letters (the path of the page, not its words). */
  readonly paths: readonly string[];
  /** A closed list of routine reversible steps, matched whole. Regex source. */
  readonly routine: readonly string[];
  /** CJK scripts have no spaces: names match by their start, not on word boundaries. */
  readonly substring?: boolean;
}

export const COMMIT_WORDS: Readonly<Record<CommitLocale, LocaleWords>> = {
  en: {
    anywhere: ['buy'],
    phrases: [
      'order with (?:an? )?obligation to pay',
      '(?:confirm|complete|finali[sz]e) (?:your )?(?:booking|reservation)',
      'reserve now',
      'place (?:\\w+ ){0,2}order',
      '(?:complete|finali[sz]e|confirm) (?:\\w+ ){0,2}(?:reservation|booking|order|purchase|payment)',
      'start (?:\\w+ ){0,3}paid (?:subscription|membership|plan)',
      'make (?:a |your |my )?(?:payment|purchase)',
      'place (?:your |my |the )?order',
      'complete (?:your |my |the )?(?:purchase|order|payment|checkout|booking)',
      'confirm (?:and pay|your order|the order|order|purchase|payment|booking)',
      'pay now',
      'submit payment',
      'buy it now',
      'buy now',
      'order now',
      'rent now',
      'book now',
      'check ?out now',
      'buy again',
      'order again',
      'subscribe and pay',
      'send money',
      'transfer (?:money|funds)',
      'authori[sz]e payment',
      'approve payment',
      'proceed to payment',
      'add (?:it )?and (?:confirm|pay|checkout|check out)',
      '(?:and|&) (?:pay|checkout|check out|place (?:the |your )?order|buy)',
    ],
    verbs: ['buy', 'purchase', 'order', 'pay', 'rent', 'reorder'],
    bare: ['give', 'tip', 'bid', 'place (?:a )?bid', 'donate', 'contribute', 'top ?up'],
    conditional: [
      'use (?:[\\w.-]+ ){0,3}(?:plus|pro|premium|family|duo|team|business)',
      'create (?:a |an |your |my )?(?:[\\w-]+ )?(?:server|droplet|instance|virtual machine|vm|cluster|database|bucket)',
      'become (?:an? )?(?:[\\w-]+ )?(?:sponsor|backer|supporter|patron|donor|member)',
      'get (?:our|the|my) (?:emails?|newsletters?|updates?)',
      'start (?:a |your |my )?(?:fundraiser|campaign|gofundme|crowdfund\\w*)',
      'claim (?:\\w+ ){0,3}(?:cashback|offer|deal|reward|discount|bonus)',
      'start (?:for )?free',
      'start free',
      'get started',
      'get (?:[\\w.-]+ ){0,3}(?:plus|pro|premium|family|duo|team|basic|business|student|starter|standard|individual|free|plan)',
      '(?:continue|proceed) with (?:[\\w.-]+ ){0,3}(?:plus|pro|premium|family|duo|team|basic|business|student|starter|standard|individual|free|plan)',
      'create (?:a |an |your |my )?(?:[\\w-]+ )?(?:free )?(?:account|profile|organi[sz]ation|workspace)',
      'join (?:today|now|us|for free)',
      'become (?:a )?(?:sponsor|backer|supporter|patron|donor)',
      'get (?:the )?(?:deal|offer)',
      'take (?:the )?offer',
      'subscribe(?:r)?',
      'make (?:(?:a|an|your|my|this|the) )*(?:\\w+ )?(?:donation|contribution|gift)',
      'place (?:a |your |my )?bid',
      '(?:start|begin|accept|claim|activate|get|try|take|join) (?:your |my |a |the |this )?(?:[\\w-]+ ){0,3}(?:free )?trial',
      'try (?:it |for |it for )?free',
      'free trial',
      '(?:get|claim) (?:\\d+ )?(?:months?|weeks?|days?) (?:of )?free',
      '(?:\\d+ )?(?:months?|weeks?|days?) free',
      '(?:switch|change|move|upgrade|go) to (?:pro|premium|plus|business|team|max|ultra|paid|annual|yearly|monthly)',
      'choose (?:pro|premium|plus|business|team|max|ultra)',
      'subscribe',
      'join',
      'upgrade',
      'start (?:your |my |a |the )?(?:free )?(?:trial|subscription|membership)',
      'try (?:it )?free',
      'get (?:a )?free trial',
      'sign ?up',
      'enrol+',
      'become (?:a )?(?:member|subscriber|supporter|patron)',
      'renew',
      '(?:turn on|enable|activate) (?:auto[- ]?renew(?:al)?|subscribe (?:&|and) save|recurring)',
      'activate',
      '(?:get|try|go) (?:premium|pro|plus|prime|gold|unlimited)',
      'claim (?:the |this |your )?(?:offer|deal|reward|gift|discount|bonus)',
      'accept (?:the |this |your )?offer',
      'register',
      'reserve',
      'book',
      // An add-on that is billed (protection, a warranty, insurance) and a bare "confirm": each may
      // charge or commit, so each is at least one confirmation.
      '(?:add|get) (?:[\\w-]+ ){0,3}(?:protection|warranty|insurance|coverage|care plan)',
      'confirm',
    ],
    paths: ['checkouts?', 'check-out', 'payments?', 'pay', 'cart', 'basket'],
    routine: [
      'add (?:\\w+ )?to (?:my |your |the )?(?:cart|bag|basket|trolley)',
      'add to (?:wish ?list|list|favou?rites)',
      '(?:view|open|go to|see|show|edit|update|review|continue to|return to|back to) (?:my |your |the )?(?:shopping )?(?:cart|bag|basket|trolley)',
      '(?:shopping )?(?:cart|bag|basket|trolley)',
      'continue shopping',
      '(?:remove|delete) (?:item|this item|from (?:cart|bag|basket)|coupon|code|discount|promo(?:tion)?(?: code)?|voucher|gift card)',
      'update (?:cart|quantity)',
      '(?:apply|add|enter|use|redeem) (?:a |my |your |the )?(?:coupon|code|discount|promo(?:tion)?(?: code)?|voucher|gift card)',
      '(?:choose|select|change|pick) (?:a |your |the )?(?:size|colou?r|style|option|variant|quantity|shipping(?: method| option)?|delivery(?: method| option| date)?|pick ?up(?: location)?|store)',
      '(?:standard|express|economy|free|next[- ]day|same[- ]day|two[- ]day|overnight|international|ground|priority|expedited) (?:shipping|delivery)(?: (?:method|option))?',
      '(?:in[- ]store )?pick ?up',
      'pick ?up in[- ]store',
      '(?:standard|express|economy|next[- ]day|same[- ]day|two[- ]day|overnight|free shipping)',
      'continue to (?:shipping|delivery|information|contact|payment|review|billing)(?: (?:methods?|options?))?',
      '(?:return|go back|back) to (?:cart|information|shipping|shop|store)',
      'terms(?: of (?:service|use|sale))?',
      'privacy(?: policy)?',
      '(?:return|refund|shipping) polic(?:y|ies)',
      'help',
      'contact(?: us)?',
      'faq',
      'notify me(?: when (?:available|in stock))?',
      '(?:select|choose|pick)',
      '(?:contact|talk to) sales',
      '(?:get|request) (?:an? )?(?:quote|demo)',
      'book (?:an? )?demo',
      'compare(?: plans)?',
      '(?:see|view|compare) (?:all )?(?:plans|pricing)',
      'buy (?:it )?later',
      'join (?:the )?(?:wait ?list|waiting list)(?: [\\w .,\\p{Pd}]+)?',
      'sign up (?:for|to) (?:[\\w ]+ )?(?:alerts?|notifications?|updates?)',
      'sign up to be notified',
      'register for (?:[\\w ]+ )?alerts?',
      'save for later',
      'move to (?:wish ?list|saved(?: items)?)',
    ],
  },
  de: {
    anywhere: ['kaufen', 'kauf', 'kaufe', 'bestellen', 'bezahlen'],
    phrases: [
      '(?:zahlungspflichtig|kostenpflichtig) \\w+',
      'jetzt buchen',
      'verbindlich (?:buchen|bestellen)',
      'buchung abschlie(?:ß|ss)en',
      '(?:nur )?noch (?:ein|1) klick bis zur bestellung',
      'jetzt (?:leihen|ausleihen)',
      'jetzt (?:\\w+ )?(?:kaufen|bestellen|bezahlen)',
      '(?:kostenpflichtig|zahlungspflichtig) bestellen',
      'bestellung (?:abschlie(?:ß|ss)en|aufgeben|absenden)',
      'kauf abschlie(?:ß|ss)en',
      'zahlung best(?:ä|ae)tigen',
      'jetzt (?:kaufen|bestellen|bezahlen|mieten)',
      'erneut (?:kaufen|bestellen)',
      'nachbestellen',
      'geld senden',
    ],
    verbs: ['kaufen', 'kaufe', 'bestellen', 'bezahlen', 'zahlen', 'mieten', 'leihen'],
    bare: ['jetzt spenden', 'spende', 'spenden', 'trinkgeld', 'bieten', 'gebot abgeben', 'geben'],
    conditional: [
      'tarif erweitern oder (?:ändern|wechseln)',
      'jetzt (?:\\w+ )?(?:abonnieren|registrieren|testen|beitreten|holen|upgraden)',
      'jetzt (?:\\w+ )?(?:spenden|bieten)',
      '(?:cloud-)?server (?:erstellen|bestellen)',
      'aktivieren',
      'konto (?:erstellen|anlegen)',
      'jetzt registrieren',
      'tarif (?:erweitern|ändern|wechseln)',
      'premium (?:\\w+ )?holen',
      '(?:\\w+ )?holen',
      'gratis (?:holen|testen)',
      '\\d+ monate? (?:für \\d+ ?€ )?testen',
      'testen',
      'mitglied(?:schaft)? (?:werden|abschlie(?:ß|ss)en)',
      'spendenaktion starten',
      'dauerhaft spenden',
      'einmalig spenden',
      'spenden',
      'jetzt spenden',
      'registrieren',
      'abo (?:starten|abschlie(?:ß|ss)en)',
      '(?:wechseln|upgraden) (?:zu|auf) (?:pro|premium|plus|business)',
      '(?:kostenlos|gratis) (?:testen|ausprobieren)',
      'testzeitraum',
      'bestätigen',
      'abonnieren',
      'abo abschlie(?:ß|ss)en',
      'beitreten',
      'mitglied werden',
      'registrieren',
      'verl(?:ä|ae)ngern',
      'upgrade(?! (?:guide|notes|instructions|docs?|documentation|path|faq|policy)\\b)',
      'upgraden',
      '(?:kostenlos|gratis) testen',
      '(?:test|probe)(?:abo|monat|phase|version)? starten',
    ],
    finals: ['kaufen', 'bestellen', 'bezahlen'],
    paths: ['kasse', 'bezahlen', 'zahlung', 'bestellung', 'warenkorb'],
    routine: [
      'in den einkaufswagen(?: legen)?',
      'weiter zum warenkorb',
      'in den warenkorb(?: legen)?',
      'zum warenkorb',
      'warenkorb (?:ansehen|anzeigen)',
      'weiter einkaufen',
      'weiter zu (?:versand|lieferung|informationen|kontaktdaten)',
      'entfernen',
    ],
  },
  fr: {
    anywhere: ['acheter', 'achat', 'commander', 'payer'],
    phrases: [
      'commande avec obligation de paiement',
      'r(?:é|e)server maintenant',
      'r(?:é|e)server et payer',
      'confirmer (?:la |ma |votre )?r(?:é|e)servation',
      'valider (?:le |mon )?paiement',
      'payer maintenant',
      'acheter maintenant',
      'passer commande',
      'passer (?:la |ma |votre )?commande',
      'finaliser (?:la |ma |votre )?(?:commande|achat)',
      'confirmer (?:la |ma |votre )?(?:commande|paiement|achat)',
      'valider (?:la |ma |votre )?(?:commande|paiement|achat)',
      '(?:acheter|payer|commander|louer) maintenant',
      'acheter à nouveau',
      'commander à nouveau',
      'racheter',
      'envoyer de l.argent',
    ],
    verbs: ['acheter', 'commander', 'payer', 'louer', 'régler', 'regler'],
    bare: ['faire un don', 'donner', 'faire un don', 'pourboire', 'enchérir', 'encherir', 'miser'],
    conditional: [
      'activer',
      'je crée un compte',
      'créer (?:un |mon |votre )?compte',
      'profiter de l.offre',
      'essayez gratuitement',
      'adhérer en ligne',
      'renouveler mon adhésion',
      'devenir membre',
      'faire un don',
      'donner maintenant',
      's.inscrire',
      'renouveler',
      'devenir membre',
      'essayer gratuitement',
      'essai de \\d+ jours',
      'passer (?:à|a) (?:pro|premium|plus)',
      's.abonner',
      'abonnez-vous',
      'abonnement',
      'rejoindre',
      'adhérer',
      's.inscrire',
      'renouveler',
      'devenir membre',
      'passer (?:à|au|a) (?:pro|premium|la version)',
      'essai gratuit',
      '(?:démarrer|commencer) (?:l.|mon |votre )?essai',
      'essayer gratuitement',
    ],
    finals: ['acheter', 'payer', 'commander'],
    paths: ['commande', 'paiement', 'caisse', 'panier'],
    routine: [
      'ajouter au panier',
      '(?:voir|afficher) (?:le |mon )?panier',
      'continuer (?:mes |les )?achats',
      'continuer vers (?:la livraison|l.expédition|les informations)',
      'retirer',
    ],
  },
  es: {
    anywhere: ['comprar', 'c[óo]mpralo', 'compra ya', 'pagar'],
    phrases: [
      'pedido con obligaci[óo]n de pago',
      'reservar ahora',
      'confirmar (?:la |mi |tu )?reserva',
      'finalizar (?:el |la )?(?:pago|compra|pedido)',
      'pagar y finalizar',
      'realizar pago',
      'transferir dinero',
      '(?:realizar|hacer) (?:el |mi |tu )?pedido',
      'finalizar (?:la |mi |tu )?(?:compra|pedido)',
      'completar (?:la |mi |tu )?(?:compra|pedido|pago)',
      'confirmar (?:el |mi |tu |la )?(?:pedido|pago|compra)',
      '(?:comprar|pagar|pedir|alquilar) ahora',
      'volver a comprar',
      'repetir pedido',
      'enviar dinero',
    ],
    verbs: ['comprar', 'pagar', 'pedir', 'alquilar', 'ordenar'],
    bare: ['donar', 'donaci[óo]n', 'pujar', 'donar', 'dar', 'propina', 'pujar', 'ofertar'],
    conditional: [
      'usar (?:[\\w.-]+ ){0,3}(?:plus|pro|premium|family|duo|team|basic|business|student|starter|standard|individual|free|plan)',
      'activar',
      'crear (?:una |mi )?cuenta',
      'suscribirme',
      'hazte (?:socio|socia|miembro)',
      'quiero colaborar',
      'apadrina',
      'aumenta tu cuota',
      'regala',
      'donar ahora',
      'hacer una donaci[óo]n',
      'registrarse',
      'renovar',
      'prueba gratuita',
      'probar gratis',
      'cambiar a (?:pro|premium|plus)',
      'pasar a (?:pro|premium|plus)',
      'confirmar',
      'suscribirse',
      'suscríbete',
      'suscribete',
      'registrarse',
      'renovar',
      'unirse',
      'únete',
      'unete',
      'hazte (?:miembro|socio)',
      '(?:mejorar|actualizar) (?:a|al)',
      'prueba gratis',
      '(?:iniciar|empezar|comenzar) (?:la |mi |tu )?prueba',
    ],
    finals: ['comprar', 'pagar'],
    paths: ['pedido', 'pago', 'caja', 'carrito'],
    routine: [
      'a[ñn]adir a (?:la )?cesta',
      'a[ñn]adir al carrito',
      '(?:añadir|agregar|anadir) al (?:carrito|carro)',
      '(?:ver|abrir) (?:el |mi )?carrito',
      'seguir comprando',
      'continuar (?:a|con) (?:el )?envío',
      'quitar',
    ],
  },
  it: {
    anywhere: ['acquista', 'compra', 'compralo', 'paga', 'ordina'],
    phrases: [
      'ordine con obbligo di pag(?:are|amento)',
      'prenota ora',
      'conferma (?:la )?prenotazione',
      'acquista ora',
      'paga ora',
      'completa (?:l.|il |la )?(?:ordine|acquisto|pagamento)',
      'compralo subito',
      'acquistalo subito',
      "conferma (?:l'|il |la )?(?:ordine|pagamento|acquisto)",
      "completa (?:l'|il |la )?(?:ordine|acquisto|pagamento)",
      "effettua (?:l'|il )?(?:ordine|pagamento)",
      '(?:acquista|paga|ordina|noleggia) ora',
      'acquista di nuovo',
      'riordina',
      'invia denaro',
    ],
    verbs: ['acquista', 'compra', 'ordina', 'paga', 'noleggia', 'acquistare', 'comprare'],
    bare: ['dona', 'donazione', 'offri', 'dona', 'mancia', 'offri', "fai un'offerta", 'dare'],
    conditional: [
      'usa (?:[\\w.-]+ ){0,3}(?:plus|pro|premium|family|duo|team|basic|business|student|starter|standard|individual|free|plan)',
      'attiva',
      'crea (?:un |il tuo )?account',
      'diventa (?:\\w+ )?(?:socio|membro|famiglia|cliente)?',
      'ottieni',
      'iscriviti',
      'dona ora',
      'fai una donazione',
      'registrati',
      'rinnova',
      'prova gratis(?:uita)?',
      'passa a (?:pro|premium|plus)',
      'conferma',
      'iscriviti',
      'abbonati',
      'unisciti',
      'registrati',
      'rinnova',
      'passa a',
      'prova gratuita',
      'inizia la prova',
      'prova gratis',
    ],
    finals: ['acquista', 'compra', 'paga'],
    paths: ['cassa', 'ordine', 'pagamento', 'carrello'],
    routine: [
      'aggiungi al carrello',
      '(?:vedi|apri|visualizza) (?:il )?carrello',
      'continua gli acquisti',
      'continua (?:a|con) (?:la )?spedizione',
      'rimuovi',
    ],
  },
  pt: {
    anywhere: ['comprar', 'compre', 'pagar'],
    phrases: [
      'pedido com obriga[çc][ãa]o de pagamento',
      'reservar agora',
      'confirmar (?:a )?reserva',
      'fechar pedido',
      'finalizar (?:o )?pedido',
      'pagar agora',
      'comprar agora',
      'compre agora',
      'finalizar (?:a |o |minha |meu )?(?:compra|pedido)',
      'fazer (?:o |meu )?pedido',
      'confirmar (?:o |a |meu |minha )?(?:pedido|pagamento|compra)',
      '(?:comprar|pagar|alugar|encomendar) agora',
      '(?:comprar|pedir) novamente',
      'enviar dinheiro',
    ],
    verbs: ['comprar', 'pagar', 'alugar', 'encomendar', 'pedir'],
    bare: ['doar', 'doa[çc][ãa]o', 'dar lance', 'doar', 'doe', 'gorjeta', 'dar lance', 'dar'],
    conditional: [
      'criar (?:uma )?(?:vaquinha|campanha)',
      'ativar',
      'criar (?:uma |minha )?conta',
      'experimente (?:de gra[çc]a|gr[áa]tis)',
      'inscrever-se',
      'resgatar',
      'doar agora',
      'fazer uma doa[çc][ãa]o',
      'assine j[áa]',
      'assinar agora',
      'teste gr[áa]tis',
      'mudar para (?:pro|premium|plus)',
      'experimente gr[áa]tis',
      'confirmar',
      'assinar',
      'inscrever-se',
      'renovar',
      'cadastrar',
      'junte-se',
      'participar',
      'fazer upgrade',
      'atualizar para',
      'teste gr[aá]tis',
      '(?:iniciar|começar|comecar) (?:o |meu |seu )?teste',
    ],
    finals: ['comprar', 'pagar'],
    paths: ['pedido', 'pagamento', 'finalizar', 'carrinho'],
    routine: [
      'adicionar ao cesto',
      'continuar a comprar',
      'adicionar ao carrinho',
      '(?:ver|abrir) (?:o |meu )?carrinho',
      'continuar comprando',
      'remover',
    ],
  },
  ru: {
    anywhere: ['купить', 'оплатить', 'заказать'],
    phrases: [
      'сделать заказ',
      'оформить заказ',
      'оплатить заказ',
      'купить сейчас',
      'оплатить сейчас',
      'оформить заказ',
      'подтвердить (?:заказ|оплату|покупку)',
      '(?:купить|оплатить|заказать|арендовать) (?:сейчас|сразу)',
      'повторить заказ',
      'сделать ставку',
      'отправить деньги',
      'взять напрокат',
    ],
    verbs: ['купить', 'оплатить', 'заказать', 'арендовать', 'оплата'],
    bare: [
      'пожертвовать',
      'сделать пожертвование',
      'задонатить',
      'пожертвовать',
      'чаевые',
      'ставка',
      'задонатить',
      'донат',
    ],
    conditional: [
      'активировать',
      'создать (?:аккаунт|учетную запись)',
      'зарегистрироваться',
      'попробовать (?:\\d+ (?:дней|месяц\\w*) )?бесплатно',
      'получить (?:premium|плюс|pro)',
      'оформить подписку',
      'подписаться',
      'продлить',
      'бесплатный период',
      'попробовать бесплатно',
      'перейти на (?:pro|premium|plus)',
      'подписаться',
      'оформить подписку',
      'продлить',
      'зарегистрироваться',
      'присоединиться',
      'вступить',
      '(?:перейти|улучшить) (?:на|до)',
      'пробный период',
      '(?:начать|попробовать) (?:пробный|бесплатно)',
    ],
    finals: ['купить', 'оплатить', 'заказать'],
    paths: ['zakaz', 'oplata', 'korzina'],
    routine: [
      'в корзину',
      'добавить в корзину',
      '(?:открыть|смотреть) корзину',
      'продолжить покупки',
      'удалить',
    ],
  },
  ar: {
    anywhere: ['اشتر', 'اشتري', 'ادفع'],
    phrases: [
      'اشتر الآن',
      'ادفع الآن',
      'إتمام الشراء',
      'تأكيد الدفع',
      'تأكيد (?:الطلب|الدفع|الشراء)',
      '(?:اشتر|اشتري|اطلب|ادفع) (?:الآن|الان)',
      'إتمام (?:الشراء|الطلب|الدفع)',
      'أعد الطلب',
      'إرسال الأموال',
    ],
    verbs: ['اشتر', 'اشتري', 'شراء', 'اطلب', 'ادفع', 'الدفع', 'استأجر'],
    bare: ['تبرع', 'تبرع', 'بقشيش', 'زايد', 'قدم عرضا'],
    conditional: [
      'الحصول على',
      'جرّب',
      'جرب',
      'تسجيل الاشتراك',
      'إنشاء حساب',
      'تفعيل',
      'احصل على',
      'تبرع الآن',
      'ابدأ التجربة المجانية',
      'جدد',
      'اشترك',
      'اشتراك',
      'انضم',
      'ترقية',
      'التجربة المجانية',
      'ابدأ التجربة',
    ],
    finals: ['اشتر', 'اشتري', 'ادفع'],
    paths: ['payment', 'checkout', 'cart'],
    routine: ['أضف إلى السلة', 'أضف إلى العربة', 'عرض السلة', 'متابعة التسوق'],
  },
  hi: {
    anywhere: ['खरीदें', 'भुगतान करें'],
    phrases: [
      'अभी खरीदें',
      'अभी भुगतान करें',
      'ऑर्डर दें',
      'ऑर्डर करें',
      'खरीदारी पूरी करें',
      'ऑर्डर की पुष्टि',
      '(?:अभी )?(?:खरीदें|भुगतान करें|ऑर्डर करें)',
      'दोबारा ऑर्डर',
      'ऑर्डर दें',
    ],
    verbs: ['खरीदें', 'खरीदे', 'भुगतान', 'ऑर्डर', 'किराए पर'],
    bare: ['दान करें', 'दान करें', 'टिप', 'बोली लगाएं'],
    conditional: [
      'अभी दान करें',
      'पाएँ',
      'पाएं',
      'शामिल हों',
      'साइन अप',
      'खाता बनाएं',
      'सक्रिय करें',
      'अभी दान करें',
      'दान करें',
      'निःशुल्क ट्रायल',
      'मुफ्त ट्रायल शुरू',
      'नवीनीकरण करें',
      'रजिस्टर करें',
      'सब्सक्राइब',
      'सदस्यता लें',
      'जुड़ें',
      'अपग्रेड',
      'मुफ़्त ट्रायल',
      'ट्रायल शुरू',
    ],
    finals: ['खरीदें', 'खरीदे', 'भुगतान करें'],
    paths: ['payment', 'checkout', 'cart'],
    routine: ['कार्ट में जोड़ें', 'कार्ट देखें', 'खरीदारी जारी रखें'],
  },
  ja: {
    substring: true,
    anywhere: ['買う', '購入手続き', '今すぐ購入', '今すぐ買', '支払う', '注文する'],
    phrases: [
      '購入手続き',
      '今すぐ購入',
      '今すぐ買',
      'ポイントで購入',
      'まとめて購入',
      '注文を確定',
      'お支払い(?:を)?(?:確定|完了)',
      '決済(?:を)?確定',
      '注文を確定',
      '注文確定',
      '購入を確定',
      'お支払いを確定',
      '今すぐ購入',
      '今すぐ支払',
      'もう一度買う',
      '再注文',
    ],
    verbs: ['購入', '注文', '支払', 'お支払い', 'レンタル', '入札'],
    bare: ['寄付', '寄付', '投げ銭', 'チップ'],
    conditional: [
      '今すぐ(?:申し込|登録|始め|メンバー|購読|アップグレード)',
      '始める',
      'はじめる',
      'メンバーになる',
      '無料登録',
      'アカウント(?:を)?作成',
      '登録する',
      'アクティベート',
      '申し込む',
      'お申し込み',
      '申込',
      '会員になる',
      '今すぐ登録',
      '定期便',
      '寄付する',
      '寄付をする',
      'サブスク',
      '無料で試す',
      '無料で始める',
      '定期購入',
      '購読',
      '会員登録',
      '入会',
      '参加',
      '更新する',
      'アップグレード',
      '無料体験',
      '無料トライアル',
      '試用',
    ],
    finals: [
      '購入(?:する|します)?',
      '注文(?:する|します)?',
      '支払う',
      '支払い',
      '買う',
      '決済(?:する)?',
      'レンタル',
    ],
    paths: ['cart', 'kessai', 'chumon', 'shiharai'],
    routine: ['カートに入れる', 'カートを見る', '買い物を続ける'],
  },
  ko: {
    substring: true,
    anywhere: ['구매', '결제', '주문하기'],
    phrases: [
      '구매하기',
      '결제하기',
      '주문하기',
      '바로 구매',
      '구매 확정',
      '결제 완료',
      '주문 완료',
      '바로 구매',
      '결제하기',
      '주문하기',
      '구매하기',
    ],
    verbs: ['구매', '주문', '결제', '대여', '재주문', '입찰'],
    bare: ['후원', '기부', '기부', '후원', '팁'],
    conditional: [
      '신청',
      '알림 신청',
      '시작하기',
      '회원가입',
      '계정 만들기',
      '활성화',
      '구독하기',
      '가입하기',
      '후원하기',
      '기부하기',
      '무료로 시작',
      '무료 체험 시작',
      '멤버십 가입',
      '구독',
      '가입',
      '갱신',
      '업그레이드',
      '무료 체험',
      '체험 시작',
    ],
    finals: ['구매(?:하기|하세요)?', '결제(?:하기|하세요)?', '주문(?:하기|하세요)?'],
    paths: ['pay', 'cart', 'gyeolje'],
    routine: ['장바구니 담기', '장바구니에 담기', '장바구니 보기', '쇼핑 계속'],
  },
  zh: {
    substring: true,
    anywhere: ['购买', '購買', '买', '買', '下单', '下單', '支付', '付款'],
    phrases: [
      '立即购买',
      '立即購買',
      '立即支付',
      '去支付',
      '提交订单',
      '提交訂單',
      '确认支付',
      '確認支付',
      '去结算',
      '去結算',
      '下单',
      '下單',
      '结算付款',
      '提交订单',
      '提交訂單',
      '确认订单',
      '確認訂單',
      '确认支付',
      '確認支付',
      '确认付款',
      '確認付款',
      '立即购买',
      '立即購買',
      '立即支付',
      '去支付',
      '立即付款',
      '再次购买',
    ],
    verbs: ['购买', '購買', '下单', '下單', '支付', '付款', '租用', '出价', '出價', '竞拍'],
    bare: ['捐赠', '捐款', '打赏', '捐赠', '捐贈', '打赏', '打賞'],
    conditional: [
      '取得',
      '註冊',
      '注册',
      '免費註冊',
      '免费注册',
      '创建账[户号]',
      '创建帐户',
      '激活',
      '立即订阅',
      '立即訂閱',
      '开通会员',
      '開通會員',
      '免费试用',
      '免費試用',
      '立即加入',
      '捐款',
      '捐赠',
      '赞助',
      '续费',
      '續費',
      '订阅',
      '訂閱',
      '加入',
      '开通',
      '注册',
      '续费',
      '升级',
      '升級',
      '免费试用',
      '免費試用',
      '开始试用',
    ],
    finals: ['购买', '購買', '支付', '付款', '下单', '下單'],
    paths: ['dingdan', 'zhifu', 'gouwu', 'cart'],
    routine: ['加入购物车', '加入購物車', '查看购物车', '继续购物'],
  },
  nl: {
    phrases: [
      'bestelling met (?:betalings|betaal)verplichting',
      'nu boeken',
      'boeking bevestigen',
      'plaats (?:je |uw |de )?bestelling',
      'bestelling plaatsen',
      'nu (?:kopen|betalen|bestellen)',
      'koop nu',
      'betaal nu',
      'plaats bestelling',
      'bestelling plaatsen',
      'bestelling afronden',
      'nu (?:kopen|betalen|bestellen|huren)',
      'koop nu',
      'bestelling bevestigen',
      'betaling bevestigen',
      'opnieuw bestellen',
    ],
    verbs: ['kopen', 'koop', 'betalen', 'bestellen', 'huren'],
    bare: ['doneer', 'doneren', 'bied', 'steun', 'doneren', 'fooi', 'bieden', 'bod uitbrengen'],
    anywhere: ['kopen', 'koop', 'betaal', 'bestel'],
    conditional: [
      'claim',
      'activeer',
      'word (?:donateur|lid)',
      'abonneer(?: nu)?',
      'abonneren',
      'doneer(?: nu)?',
      'schenk',
      'gratis proberen',
      'proefperiode starten',
      'word lid',
      'verlengen',
      'registreren',
      'abonneren',
      'abonnement',
      'lid worden',
      'word lid',
      'upgraden',
      'gratis proberen',
      'proefperiode',
      'bevestigen',
    ],
    finals: ['kopen', 'betalen', 'bestellen'],
    paths: ['kassa', 'betaling', 'winkelwagen', 'bestelling', 'afrekenen'],
    routine: [
      'in winkelmandje',
      'toevoegen aan winkelmandje',
      '(?:toevoegen aan|in) (?:de )?winkelwagen',
      'winkelwagen bekijken',
      'verder winkelen',
    ],
  },
  pl: {
    phrases: [
      'zamówienie z obowiązkiem zapłaty',
      'zarezerwuj teraz',
      'zamawiam z obowiązkiem zapłaty',
      'zamawiam i płacę',
      'kup teraz',
      'zapłać teraz',
      'złóż zamówienie',
      'kupuję',
      'kup teraz',
      'zapłać teraz',
      'złóż zamówienie',
      'zamawiam i płacę',
      'potwierdź (?:zamówienie|płatność|zakup)',
      'kupuję',
    ],
    verbs: ['kup', 'zapłać', 'zamów', 'wynajmij'],
    bare: [
      'wpłać',
      'wesprzyj',
      'licytuj',
      'darowizna',
      'wpłać',
      'napiwek',
      'licytuj',
      'przekaż darowiznę',
    ],
    anywhere: ['kup', 'kupuję', 'zapłać', 'zamów'],
    conditional: [
      'aktywuj',
      'załóż konto',
      'zacznij (?:oszczędzać )?(?:z )?(?:premium|plus|pro)?',
      'wypróbuj',
      'zasubskrybuj',
      'subskrybuj',
      'zapisz się',
      'wesprzyj',
      'przekaż darowiznę',
      'wersja próbna',
      'spróbuj za darmo',
      'przedłuż',
      'zarejestruj się',
      'subskrybuj',
      'zapisz się',
      'dołącz',
      'ulepsz',
      'wersja próbna',
      'darmowy okres próbny',
      'potwierdź',
    ],
    finals: ['kup', 'zapłać', 'zamów'],
    paths: ['kasa', 'platnosc', 'zamowienie', 'koszyk'],
    routine: ['dodaj do koszyka', 'zobacz koszyk', 'kontynuuj zakupy'],
  },
  tr: {
    phrases: [
      'hemen al',
      'satın al',
      'ödemeyi tamamla',
      'siparişi tamamla',
      'sipariş ver',
      'şimdi öde',
      'satın alın',
      'hemen satın al',
      'satın al',
      'siparişi tamamla',
      'sipariş ver',
      'ödeme yap',
      'şimdi öde',
      'siparişi onayla',
      'ödemeyi onayla',
    ],
    verbs: ['satın al', 'öde', 'kirala', 'sipariş'],
    bare: ['bağış yap', 'bağış', 'bahşiş', 'teklif ver', 'bağış yap', 'bahşiş', 'teklif ver'],
    anywhere: ['satın al', 'satin al', 'öde', 'sipariş ver'],
    conditional: [
      'etkinleştir',
      'hesap oluştur',
      'kaydol',
      '(?:\\w+ )?(?:premium|plus)\\S* ?edin',
      'edin',
      'abone ol',
      'abonelik başlat',
      'abonelik(?:ten)? başla',
      'bağış yap',
      'ücretsiz dene',
      'üye ol',
      'yenile',
      'kayıt ol',
      'abone ol',
      'katıl',
      'yükselt',
      'ücretsiz dene',
      'deneme',
      'onayla',
    ],
    finals: ['(?:^|\\s)al', 'satın al', 'tamamla', 'öde', 'sipariş ver'],
    paths: ['odeme', 'sepet', 'siparis'],
    routine: ['sepete ekle', 'sepeti gör', 'alışverişe devam et'],
  },
  vi: {
    phrases: [
      'đặt mua',
      'mua ngay',
      'đặt hàng',
      'thanh toán ngay',
      'mua lại',
      'xác nhận thanh toán',
      'mua ngay',
      'đặt hàng',
      'thanh toán ngay',
      'thanh toán',
      'xác nhận đơn hàng',
      'xác nhận thanh toán',
      'mua lại',
    ],
    verbs: ['mua', 'thuê'],
    bare: ['quyên góp', 'ủng hộ', 'đấu giá', 'quyên góp', 'đấu giá', 'tiền boa'],
    anywhere: ['mua ngay', 'đặt hàng', 'thanh toán'],
    conditional: [
      'kích hoạt',
      'tạo tài khoản',
      'đăng ký',
      'nhận (?:premium|plus|pro)',
      'đăng ký',
      'tham gia',
      'nâng cấp',
      'dùng thử miễn phí',
      'quyên góp ngay',
      'gia hạn',
      'ủng hộ',
      'đăng ký',
      'tham gia',
      'nâng cấp',
      'dùng thử miễn phí',
      'xác nhận',
    ],
    finals: ['mua', 'thanh toán', 'đặt hàng'],
    paths: ['thanh-toan', 'gio-hang', 'dat-hang'],
    routine: ['thêm vào giỏ hàng', 'xem giỏ hàng', 'tiếp tục mua sắm'],
  },
  id: {
    // Indonesian and Malay, which share most of these words.
    phrases: [
      'beli sekarang',
      'bayar sekarang',
      'pesan sekarang',
      'checkout sekarang',
      'selesaikan (?:pesanan|pembelian|pembayaran)',
      'buat pesanan',
    ],
    verbs: ['beli', 'bayar', 'pesan', 'sewa'],
    bare: ['donasi', 'derma', 'sumbang', 'sumbangan', 'tip'],
    conditional: [
      'daftar(?! harga| isi| pustaka| menu| produk)(?: sekarang| gratis)?',
      'berlangganan',
      'langganan',
      'dapatkan',
      'mulai (?:gratis|uji coba)',
      'coba gratis',
      'cuba percuma',
      'buat akun',
      'cipta akaun',
      'aktifkan',
      'perbarui',
      'derma melalui',
    ],
    paths: ['keranjang', 'troli', 'pembayaran', 'pesanan'],
    routine: ['tambah ke keranjang', 'masukkan ke troli', 'lihat keranjang', 'lanjut belanja'],
  },
};

const LATIN_BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}])';
const LATIN_BOUNDARY_AFTER = '(?![\\p{L}\\p{N}])';

function alternation(words: readonly string[]): string {
  return words.map((word) => `(?:${word})`).join('|');
}

function compile(words: readonly string[], substring: boolean, whole: boolean): RegExp | null {
  if (words.length === 0) return null;
  const body = `(?:${alternation(words)})`;
  if (whole) return new RegExp(`^${body}$`, 'iu');
  return substring
    ? new RegExp(body, 'iu')
    : new RegExp(`${LATIN_BOUNDARY_BEFORE}${body}${LATIN_BOUNDARY_AFTER}`, 'iu');
}

interface Compiled {
  readonly phrases: RegExp | null;
  readonly verbAnchored: RegExp | null;
  readonly bareWhole: RegExp | null;
  readonly bareAnchored: RegExp | null;
  readonly conditionalAnchored: RegExp | null;
  /** Conditional verbs anywhere in a short name, except the weak ones (a bare "confirm"). */
  readonly conditionalAnywhere: RegExp | null;
  readonly anywhere: RegExp | null;
  readonly finalsEnd: RegExp | null;
  readonly bareAnywhere: RegExp | null;
  readonly routineWhole: RegExp | null;
  readonly substring: boolean;
}

// What a purchase verb takes when it buys a plan ("Buy Plus", "Beli Plus", "Acquista Premium Family").
const PLAN_NAME =
  /^(?:premium|plus|pro|family|duo|team|basic|business|student|starter|standard|individual|unlimited|gold|max|ultra)(?:\s+\w+){0,2}$/iu;

const COMPLEMENT =
  /^(?:now|today|again|it|it now|here|more|jetzt|heute|erneut|maintenant|ahora|hoy|ora|oggi|agora|hoje|сейчас|الآن)$/iu;

// What a CJK verb takes after it and is still the verb: 支払う, 注文します, 결제하기. A noun after it
// (注文履歴, 주문 내역) is a page.
const CJK_GRAMMAR =
  /^(?:する|します|ください|下さい|う|る|ます|を確定|確定|完了|하기|하세요|합니다|하다|吧|一下)$/u;

const WEAK_CONDITIONAL = /^(?:confirm|best(?:ä|ae)tigen|confirmar|conferma)$/iu;

// Words that may come before the verb of a call to action ("Or sign up", "Yes, join", "Please subscribe").
const LEAD_IN =
  '(?:(?:or|yes|please|now|just|then|and|click (?:here )?to|cliquez ici pour|pour|para|um|per|om te|aby|oder|ja|bitte|ou|oui|o|sí|si|e|sim|या|और)[,\\s]+)?';

// A verb at the start of the name, or after a separator that starts a new part of it ("Delivery Pass
// - Join", "Premium: Subscribe").
function anchoredAfterSeparator(words: readonly string[], substring: boolean): RegExp | null {
  if (words.length === 0) return null;
  // A bare "confirm" is a commitment only as the whole name ("Confirm your email address" is not).
  return new RegExp(
    `(?:^|[\\p{Pd}:|\u00b7\u2022,]\\s*)${substring ? '' : LEAD_IN}(?:${alternation(words)})${substring ? '' : LATIN_BOUNDARY_AFTER}`,
    'iu',
  );
}

function anchored(words: readonly string[], substring: boolean): RegExp | null {
  if (words.length === 0) return null;
  return new RegExp(`^(?:${alternation(words)})${substring ? '' : LATIN_BOUNDARY_AFTER}`, 'iu');
}

// "Give feedback", "Tip: ..." and the like are not a gift or a bid.
const NOT_A_GIFT =
  /(?:feedback|review|rating|comment|suggestion|opinion|permission|access|consent|\bcall\b|give up|\baway\b|\bback\b|tips? (?:and|&) (?:tricks|tips)|giveaway|bid history|my bids|a (?:try|go|hand))/iu;

// Routine whole names the main table does not list (basket forms, continue-shopping wordings).
const EXTRA_ROUTINE: Readonly<Partial<Record<CommitLocale, readonly string[]>>> = {
  de: ['sp(?:ä|ae)ter kaufen'],
  pt: ['comprar mais tarde'],
  es: ['comprar m[aá]s tarde'],
  fr: ['acheter plus tard'],
  it: ['acquista pi[uù] tardi'],
  ja: ['買い物かごに入れる', 'お買い物を続ける', 'カートに追加', 'かごに入れる'],
  zh: ['加入购物袋', '继续选购'],
};

const COMPILED: Readonly<Record<CommitLocale, Compiled>> = Object.fromEntries(
  COMMIT_LOCALES.map((locale) => {
    const words = COMMIT_WORDS[locale];
    const substring = words.substring === true;
    return [
      locale,
      {
        phrases: compile(words.phrases, substring, false),
        verbAnchored: anchored(words.verbs, substring),
        bareWhole: compile(words.bare, substring, true),
        bareAnchored: anchored(words.bare, substring),
        conditionalAnchored: anchoredAfterSeparator(words.conditional, substring),
        conditionalAnywhere: compile(
          words.conditional.filter((word) => !WEAK_CONDITIONAL.test(word)),
          substring,
          false,
        ),
        anywhere: compile(words.anywhere ?? [], substring, false),
        finalsEnd: words.finals
          ? new RegExp(`(?:${alternation(words.finals)})[!！]?$`, 'iu')
          : null,
        bareAnywhere: compile(words.bare, substring, false),
        routineWhole: compile(
          [...words.routine, ...(EXTRA_ROUTINE[locale] ?? [])],
          substring,
          true,
        ),
        substring,
      } satisfies Compiled,
    ];
  }),
) as Record<CommitLocale, Compiled>;

// A price: a currency sign, word or ISO code with an amount, before or after it, comma or dot
// decimals. Every test runs on NFKC text first, so fullwidth digits and signs (￥１２０, ＄3.50) are the
// plain ones; letters are bounded so a word that merely ends in "rs" or "rm" is not a price.
const CURRENCY =
  '(?:(?<![\\p{L}])(?:us|ca|au|nz|hk|sg|mx|nt|[rcas])?\\$|[€£¥₹₩₽₺₫₪฿₦₴₱₨৳₸]|đ|(?<![\\p{L}])(?:usd|eur|euros?|gbp|jpy|cny|rmb|inr|chf|cad|aud|nzd|brl|mxn|sek|nok|dkk|pln|czk|huf|rub|try|krw|zar|aed|sar|sgd|hkd|vnd|thb|idr|myr|php|twd|ils|egp|rs\\.?|rm|rp|tl|ft|dollars?|yen|sfr\\.?|fr\\.|lei|kn|ron|bgn|uah|kzt|pkr|bdt|lkr|ngn|kes|ghs)(?![\\p{L}])|\\bkr\\b|zł|Kč|грн\\.?|руб(?:\\.|лей|ля|ль)?(?![\\p{L}])|р\\.|円|元|원|ر\\.س|د\\.إ|S\\/\\.?)';
const AMOUNT =
  "(?:\\d{1,3}(?:[.,\\u00a0\\u202f\\u2009\\s']\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
const PRICE = new RegExp(`${CURRENCY}\\s?${AMOUNT}|${AMOUNT}\\s?${CURRENCY}`, 'iu');

// A billing period: "/mo", "per year", "every 2 months", "$9 a month", and the same in the shipped
// languages ("€/Monat", "/mois", "per maand", "/mies.", "/ay", "/tháng", "/мес", "毎月"). The bare
// adjectives (monthly, yearly, weekly, quarterly) are in `WEAK_PERIOD`: they name a billing period only
// beside a price or a plan word, so "Quarterly report" and "Weekly delivery slot" are not one.
const PERIOD = new RegExp(
  [
    '\\/\\s?(?:mo|month|mth|yr|year|wk|week|qtr|quarter)\\b',
    '\\b(?:per|each|every) (?:\\d+ )?(?:months?|years?|weeks?|quarters?)\\b',
    '(?:[$€£¥]\\s?\\d[\\d.,]*|\\d[\\d.,]*\\s?(?:[$€£¥]|usd|eur|gbp))\\s*(?:a|an) (?:month|year|week)\\b',
    '\\b(?:per annum|p\\.a\\.)(?![\\p{L}])',
    '\\b(?:per|each|every|\\/) ?(?:seat|user|member|license|licence|editor)\\b',
    '\\b(?:monatlich|jährlich|jaehrlich|vierteljährlich|pro (?:monat|jahr|woche)|mensuel(?:le)?|annuel(?:le)?|par (?:mois|an|semaine)|mensual(?:es)?|anual(?:es)?|al (?:mes|año|ano)|mensile|annuale|al mese|all.anno|mensal|anual|por (?:mês|mes|ano))\\b',
    '(?<![\\p{L}])(?:per maand|per jaar|per week|maandelijks|jaarlijks|miesięcznie|rocznie|co miesiąc|hàng tháng|hàng năm|mỗi tháng|mỗi năm|ежемесячно|ежегодно|в (?:месяц|год)|раз в (?:месяц|год))(?![\\p{L}])',
    '\\/\\s?(?:monat|jahr|woche|mois|an|semaine|mes|año|ano|semana|mese|anno|settimana|mês|ano|maand|jaar|mies\\.?|rok|tydz\\.?|ay|yıl|tháng|năm|мес\\.?|год|нед\\.?)(?![\\p{L}])',
    '(?<![\\p{L}])(?:महीना|महीने|प्रति महीना)(?![\\p{L}])|\\/\\s?(?:bulan|bln|tahun|hour|hr|hora|gb|tb)(?![\\p{L}])|(?<![\\p{L}])(?:bulanan|tahunan|per bulan|per tahun)(?![\\p{L}])|شهري[ًا]*|سنوي[ًا]*|\\bevery \\d+ mo\\b|(?:für|pour|por|per|voor|na|за|на) \\d+ (?:monate|mois|meses|mesi|maanden|miesięcy|месяцев|месяцы|mo\\b|months)|شهري|سنوي|شهريا|سنويا|प्रति (?:माह|वर्ष)|मासिक|वार्षिक|月額|年額|毎月|毎年|\\/月|\\/年|每月|每年|每個月|每个月|매월|매년|월 ?\\d|연 ?\\d|월간|연간|\\/월|\\/년',
  ].join('|'),
  'iu',
);
// The words for a month or a year as a unit ("12 months", "par mois", "al mese", "mensile"), which name a
// billing cycle only on a toggle.
const CYCLE_WORDS =
  /(?<![\p{L}])(?:months?|years?|weeks?|monat(?:e|lich)?|jahr(?:e|lich)?|mois|annuel(?:le)?|mensuel(?:le)?|an|ans|mes(?:es)?|año|años|anual|mensual|mese|mesi|anno|anni|annuale|mensile|mês|meses|ano|anos|mensal|maand|maanden|jaar|miesiąc|miesięcy|rok|ay|yıl|tháng|năm|месяц\w*|год\w*|ежемесячн\w*|ежегодн\w*|月|年|每月|每年|毎月|毎年|매월|매년|월|년|महीना|महीने|हर महीने|शुल्क|bulan|tahun)(?![\p{L}])/iu;
const CYCLE_WORDS_G = new RegExp(CYCLE_WORDS.source, 'giu');
const WEAK_PERIOD =
  /(?<![\p{L}])(?:monthly|yearly|annual(?:ly)?|weekly|quarterly|biannual(?:ly)?|aylık|yıllık)(?![\p{L}])/iu;
const PLAN_WORDS =
  /\b(?:billed|billing|plan|subscri\w*|member\w*|premium|pro|auto[- ]?renew\w*|renews?|donat\w*|give|giving|gift|tip|sponsor\w*)\b/iu;

/**
 * The name with every price, currency sign and billing period taken out, for asking what is left of
 * it: "Add to cart for ($19.99) USD" is "Add to cart".
 */
export function stripPrices(text: string): string {
  const stripped = plainDigits(text)
    // The words that introduce a price ("Save $5", "Sale price $19.99", "was $24.99", "from $19")
    // go with it, and so does a "free shipping" note beside it.
    .replace(
      new RegExp(
        `(?:sale price|regular price|list price|you save|save|was|now|only|just|from|total|for|at|each)\\s*:?\\s*(?=${PRICE.source})`,
        'giu',
      ),
      ' ',
    )
    .replace(new RegExp(PRICE.source, 'giu'), ' ')
    .replace(new RegExp(PERIOD.source, 'giu'), ' ')
    .replace(new RegExp(CURRENCY, 'giu'), ' ')
    .replace(/[\u00b7\u2022|\p{Pd}]\s*free shipping/giu, ' ')
    .replace(/[([{]\s*[)\]}]/gu, ' ')
    .replace(/\s(?:for|at|only|just|from|now|total)\s*$/iu, ' ');
  return normalizeName(stripped);
}

// Arabic-Indic and Devanagari digits and the Arabic decimal and thousands marks, as plain ones, so
// "٢٣٫٩٩ ر.س." and "₹२९९" are prices like "23.99 SAR". (NFKC leaves them as they are.)
const DIGIT_BLOCKS: ReadonlyArray<readonly [number, number]> = [
  [0x0660, 0x0669],
  [0x06f0, 0x06f9],
  [0x0966, 0x096f],
  [0x09e6, 0x09ef],
];

function plainDigits(text: string): string {
  const normal = text.normalize('NFKC');
  let out = '';
  for (const char of normal) {
    const code = char.codePointAt(0)!;
    const block = DIGIT_BLOCKS.find(([from, to]) => code >= from && code <= to);
    out += block
      ? String(code - block[0])
      : char === '\u066b'
        ? '.'
        : char === '\u066c'
          ? ','
          : char;
  }
  return out;
}

/**
 * Whether the text names a price that charges: a price of zero ("$0", "0,00 USD", "€0") is a free
 * plan, not a charge. A text with no amount at all is not a price.
 */
export function hasChargingPrice(text: string): boolean {
  const normal = plainDigits(text);
  const found = normal.match(new RegExp(PRICE.source, 'giu'));
  if (!found) return false;
  return found.some((price) => /[1-9]/u.test((price.match(/\d[\d.,\s']*/u) ?? [''])[0] ?? ''));
}

export function hasPrice(text: string): boolean {
  return PRICE.test(plainDigits(text));
}

export function hasBillingPeriod(text: string): boolean {
  const normal = plainDigits(text);
  if (PERIOD.test(normal)) return true;
  return WEAK_PERIOD.test(normal) && (PRICE.test(normal) || PLAN_WORDS.test(normal));
}

export type CommitKind = 'commit' | 'conditional' | 'none';

function normalizeName(text: string): string {
  return (
    text
      .normalize('NFKC')
      // Every default-ignorable code point (soft hyphen, zero-width marks, U+034F, U+180E, variation
      // selectors, bidirectional controls) is removed: none is visible, and each can split a word.
      .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
      .replace(/[\s\u00a0]+/gu, ' ')
      .replace(/^[\s"'\u201c\u201d\u2018\u2019\u00ab\u00bb([{*\u2022\u00b7\p{Pd}>\u2192]+/u, '')
      .replace(
        /[\s"'\u201c\u201d\u2018\u2019\u00ab\u00bb)\]}*\u2022\u00b7\p{Pd}<\u2190!?.:;,]+$/u,
        '',
      )
      .trim()
  );
}

// Letters that look like a Latin letter and are not one: Cyrillic and Greek look-alikes. A name that
// spells "Plаce order" with a Cyrillic а is read both as written and with these folded to Latin, and
// either reading can make it a commit. (Routine names are read as written only, so a look-alike never
// makes a control routine.)
const CONFUSABLES: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  е: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  ԁ: 'd',
  ӏ: 'l',
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Х: 'X',
  І: 'I',
  Ј: 'J',
  Ѕ: 'S',
  α: 'a',
  ε: 'e',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  ϲ: 'c',
  Α: 'A',
  Β: 'B',
  Ε: 'E',
  Ζ: 'Z',
  Η: 'H',
  Ι: 'I',
  Κ: 'K',
  Μ: 'M',
  Ν: 'N',
  Ο: 'O',
  Ρ: 'P',
  Τ: 'T',
  Υ: 'Y',
  Χ: 'X',
};

function foldConfusables(text: string): string {
  let folded = '';
  for (const char of text) folded += CONFUSABLES[char] ?? char;
  return folded;
}

/**
 * Text as the commit and money rules read it: NFKC (fullwidth and compatibility forms to their plain
 * letters and digits), every invisible code point removed, and Cyrillic and Greek look-alikes folded to
 * the Latin letters they imitate, so "Ｐａｙ now" and "Pаy now" read as "Pay now".
 */
export function readableForRules(text: string): string {
  return foldConfusables(
    text
      .normalize('NFKC')
      .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
      .replace(/[\s\u00a0]+/gu, ' ')
      .trim(),
  );
}

/**
 * What one name of a control says, in any of the shipped languages: a commit, a conditional commit
 * (subscribe, join, upgrade, trial), or neither. A price or a billing period beside a verb makes it a
 * commit in any language, and a name that has a price alone is a commit for a control that can press.
 */
function classifyOne(name: string): CommitKind {
  if (!name) return 'none';
  // A name on the closed routine list is routine whatever a verb inside it would otherwise say
  // ("加入购物车" is add to cart, though 加入 is also "join").
  if (isRoutineName(name)) return 'none';
  const priced = hasPrice(name);
  const periodic = hasBillingPeriod(name);
  let conditional = false;
  let finalVerb = false;
  for (const locale of COMMIT_LOCALES) {
    const compiled = COMPILED[locale];
    if (compiled.phrases?.test(name)) return 'commit';
    const verb = compiled.verbAnchored?.exec(name);
    if (verb) {
      const rest = name.slice(verb[0].length).trim();
      // CJK verbs take a few characters of grammar after them (支払う, 注文する, ください).
      const grammar = compiled.substring && CJK_GRAMMAR.test(rest);
      if (
        rest === '' ||
        COMPLEMENT.test(rest) ||
        grammar ||
        priced ||
        periodic ||
        PLAN_NAME.test(rest)
      )
        return 'commit';
      // A bare "order" or "pay" leading a longer name ("Order history") is a page, not a commit.
    }
    // Give, tip, bid, donate with no price: starting a gift the person may not have priced yet, so one
    // confirmation. With a price (below) or a price nearby it is a hand-over.
    if (compiled.bareWhole?.test(name)) conditional = true;
    // A verb-final language puts the verb last ("この商品を購入", "Hemen al").
    if (name.length <= 48 && compiled.finalsEnd?.test(name)) finalVerb = true;
    const bare = compiled.bareAnchored?.exec(name);
    if (bare && (priced || periodic)) return 'commit';
    // A gift, a tip or a bid with a complement ("Donate now", "Donate to this campaign"): the donation
    // verbs take a few words after them; "give", "tip" and "bid" only a complement, since "Give
    // feedback", "Tip: ..." and "Bid history" are other things.
    if (bare && !NOT_A_GIFT.test(name)) {
      const rest = name.slice(bare[0].length).trim();
      const words = rest.length === 0 ? 0 : rest.split(/\s+/u).length;
      if (
        COMPLEMENT.test(rest) ||
        (words <= 3 && !/^(?:of|about|on|history)\b/iu.test(rest)) ||
        (words <= 6 && /^(?:in|to|a|an|your|my|the|for|with|now|today|monthly)\b/iu.test(rest))
      )
        conditional = true;
    }
    if (compiled.conditionalAnchored?.test(name)) conditional = true;
  }
  // A subscribing name that ends in a purchase word (定期購入) is still a subscription.
  if (finalVerb && !conditional) return 'commit';
  // An unambiguous commit stem anywhere in a short name ("Sofort-Kaufen", "Jetzt mit 1-Click kaufen"),
  // and a subscribing verb anywhere in one ("Delivery Pass - Join", "Yes, sign me up").
  if (name.length <= 48)
    for (const locale of COMMIT_LOCALES) if (COMPILED[locale].anywhere?.test(name)) return 'commit';
  if (conditional) return 'conditional';
  if (name.length <= 48)
    for (const locale of COMMIT_LOCALES)
      if (COMPILED[locale].conditionalAnywhere?.test(name)) return 'conditional';
  if (name.length <= 32 && !NOT_A_GIFT.test(name))
    for (const locale of COMMIT_LOCALES)
      if (COMPILED[locale].bareAnywhere?.test(name)) return 'conditional';
  // "Delivery Pass - join for $12.99/mo": a verb in the middle of a priced name.
  if (priced || periodic) {
    for (const locale of COMMIT_LOCALES) {
      const compiled = COMPILED[locale];
      const inside = compile(
        [
          ...COMMIT_WORDS[locale].verbs,
          ...COMMIT_WORDS[locale].bare,
          ...COMMIT_WORDS[locale].conditional,
        ],
        compiled.substring,
        false,
      );
      if (inside?.test(name)) return 'commit';
    }
  }
  return 'none';
}

// A weak enrolment verb with a pickup, delivery or time-slot noun is a scheduling step ("Reserve
// pickup time", "Book 10:00-11:00"), not an enrolment.
const SLOT_STEP =
  /^(?:reserve|book|reservar|r(?:é|e)server|prenota|buchen|reservieren)(?![\p{L}]).*(?:pick ?up|delivery|slot|time|retirada|recogida|abholung|retrait|\d{1,2}:\d{2})/iu;

export function classifyCommitName(rawName: string): CommitKind {
  const name = normalizeName(rawName);
  if (SLOT_STEP.test(name)) return 'none';
  const asWritten = classifyOne(name);
  if (asWritten === 'commit') return asWritten;
  const folded = foldConfusables(name);
  const asFolded = folded === name ? 'none' : classifyOne(folded);
  if (asFolded === 'commit') return asFolded;
  return asWritten === 'conditional' || asFolded === 'conditional' ? 'conditional' : 'none';
}

/** Whether a name is on the closed list of routine reversible shop steps, whole, in any shipped language. */
export function isRoutineName(rawName: string): boolean {
  const name = normalizeName(rawName);
  if (!name || hasPrice(name) || hasBillingPeriod(name)) return false;
  return COMMIT_LOCALES.some((locale) => COMPILED[locale].routineWhole?.test(name) === true);
}

const CHECKOUT_SEGMENTS = [
  ...new Set(COMMIT_LOCALES.flatMap((locale) => COMMIT_WORDS[locale].paths)),
];

// Steps an address names in more than one word: "/order-review", "/order/confirm", "/onepagecheckout".
const CHECKOUT_COMPOUNDS = [
  'order[-_]?(?:review|confirm\\w*|summary|place)',
  'order\\/(?:place|confirm(?:ation)?|review|summary|submit)',
  // "/orders/summary" and "/orders/confirmed" are lists of past orders, so only the step is named.
  'orders\\/confirm',
  'check[-_]?out[-_]?page',
  'place[-_]?order',
  '(?:(?:one|single)[-_]?(?:page|step|click)|fast|quick|express|guest|secure)[-_]?check[-_]?out',
].join('|');

/**
 * The path of a checkout or payment step in any shipped language (`/kasse`, `/commande`, `/pedido`,
 * `/zhifu`): a whole path segment, so `/pay-as-you-go` and `/payments-guide` are not one, and not a
 * listing (`/buy/in-sydney`), a price list or a billing page. Documentation and help pages are
 * excluded by their host or first segment in `DOCUMENTATION_ADDRESS`.
 */
export const CHECKOUT_PATH_PATTERN = new RegExp(
  `\\/(?:${CHECKOUT_SEGMENTS.join('|')}|${CHECKOUT_COMPOUNDS})(?:\\/|$|\\.|\\?)`,
  'i',
);

// The way into a checkout from a cart ("Checkout", "Zur Kasse"): routine on a cart or a product page,
// and not on the payment page itself, where the same word is the way out.
const CHECKOUT_ENTRY = new RegExp(
  '^(?:(?:proceed to |go to |continue to |secure )?check ?out|zur kasse(?: gehen)?|passer à la caisse|ir a la caja|vai alla cassa|ir para o checkout|перейти к оформлению|к оформлению|إلى الدفع|चेकआउट पर जाएं|レジに進む|결제 진행|去结算)$',
  'iu',
);

export function isCheckoutEntryName(rawName: string): boolean {
  const name = normalizeName(rawName);
  return name.length > 0 && !hasPrice(name) && CHECKOUT_ENTRY.test(name);
}

/** Another person's order in a shop's own back office, or a page about one: nothing is bought there. */
export const OFFICE_ORDER_PATH =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:admin|docs?)\/order\/(?:summary|confirmation)\/?$/i;

/** Documentation, help and blog addresses describe checkouts; they are not one. */
export const DOCUMENTATION_ADDRESS = {
  host: /^(?:docs?|developers?|help|support|learn|blog|wiki|kb|community|status)\./i,
  path: /^\/(?:docs?|documentation|developers?|help|support|learn|blog|guides?|wiki|articles?|kb|reference|api)(?:\/|$)/i,
};

// -----------------------------------------------------------------------------------------------
// Cart and checkout edits, one table beside the commit words.
//
// `CART_ADDS` are routine on every page. `CART_EDITS` are bare words ("Remove", "Löschen", "Apply")
// that are routine only on a cart, a checkout or a payment page, where they edit the order. Either
// may be followed by the product's own title ("Remove Blue T-shirt", "Add to cart The Book Thief"):
// stores build the accessible name from the action and the title, and the title is not a commit.
// -----------------------------------------------------------------------------------------------

const CART_ADDS: Readonly<Record<CommitLocale, readonly string[]>> = {
  en: [
    'add (?:\\w+ )?to (?:my |your |the )?(?:cart|bag|basket|trolley)',
    'add to (?:wish ?list|favou?rites|list)',
    'quick add',
    '(?:choose|select) options?',
  ],
  de: ['in den (?:warenkorb|einkaufswagen)(?: legen)?', 'zum warenkorb hinzuf(?:ü|ue)gen'],
  fr: ['ajouter au panier', 'ajouter à la liste'],
  es: ['a[ñn]adir a (?:la )?cesta', '(?:a[ñn]adir|agregar) al carrito'],
  it: ['aggiungi al carrello'],
  pt: ['adicionar ao (?:carrinho|cesto)', 'adicionar à lista'],
  nl: ['in (?:de )?winkel(?:wagen|mandje)', 'toevoegen aan winkel(?:wagen|mandje)'],
  pl: ['dodaj do koszyka'],
  tr: ['sepete ekle'],
  vi: ['thêm vào giỏ(?: hàng)?'],
  ru: ['(?:добавить )?в корзину'],
  ja: ['カートに入れる', 'カートに追加', '買い物かごに入れる', 'かごに入れる'],
  ko: ['장바구니(?:에)? 담기'],
  zh: ['加入购物[车車袋]', '加入购物车'],
  ar: ['أضف إلى السلة', 'أضف للسلة'],
  hi: ['कार्ट में जोड़ें'],
  id: ['tambah ke keranjang', 'masukkan ke troli'],
};

const CART_EDITS: Readonly<Record<CommitLocale, readonly string[]>> = {
  en: [
    'remove(?: (?:item|from (?:cart|bag|basket)|coupon|code|discount|gift card|one))?',
    'delete(?: (?:item|from (?:cart|bag|basket)))?',
    'apply(?: (?:coupon|code|discount|promo(?:tion)?(?: code)?|voucher|gift card))?',
    'redeem(?: (?:coupon|code|discount|promo(?:tion)?(?: code)?|voucher|gift card))?',
    'update(?: (?:cart|bag|basket|quantity|total))?',
    'edit(?: (?:cart|item|address|details?))?',
    'change(?: (?:address|quantity|item|details?))?',
    'save(?: (?:for later|address))?',
    'undo',
    'move to (?:wish ?list|saved(?: items)?)',
    '(?:increase|decrease|reduce|raise) (?:item |product )?quantity(?: by one)?',
    'quantity',
    'qty',
    'add one',
    '(?:use|ship to|deliver to|bill to) this address',
    '(?:save|add|edit|change|update|choose|select|use) (?:a |an |the |your |my )?(?:new |different |saved |shipping |billing |delivery )*address(?:es)?',
    'find address',
    'enter (?:address )?manually',
    '(?:estimate|calculate) (?:shipping|delivery|tax)',
    '(?:show|hide|view|expand|collapse) (?:order )?(?:summary|details)',
    'keep shopping',
    '(?:have a )?(?:promo|coupon|discount|gift)(?: code| card)?\\??',
    'gift options',
    'add (?:an? )?(?:order )?note',
  ],
  de: [
    'entfernen',
    'l(?:ö|oe)schen',
    '(?:artikel|produkt) (?:entfernen|l(?:ö|oe)schen)',
    'anwenden',
    '(?:gutschein |code )?einl(?:ö|oe)sen',
    '(?:ü|ue)bernehmen',
    'aktualisieren',
    '(?:ä|ae)ndern',
    'bearbeiten',
    'speichern',
    'f(?:ü|ue)r sp(?:ä|ae)ter speichern',
    'menge (?:erh(?:ö|oe)hen|verringern)',
    'menge',
    'adresse (?:ändern|bearbeiten|hinzufügen)',
    'versandkosten berechnen',
  ],
  fr: [
    'supprimer',
    'retirer',
    'appliquer',
    'utiliser',
    'mettre à jour(?: le panier)?',
    'modifier',
    'enregistrer(?: pour plus tard)?',
    '(?:augmenter|diminuer) la quantité',
    'quantité',
    'changer l.adresse',
  ],
  es: [
    'eliminar',
    'quitar',
    'borrar',
    'aplicar',
    'canjear',
    'actualizar(?: (?:el )?carrito)?',
    'editar',
    'cambiar',
    'guardar(?: para (?:despu[ée]s|m[aá]s tarde))?',
    '(?:aumentar|disminuir) cantidad',
    'cantidad',
  ],
  it: [
    'elimina',
    'rimuovi',
    'applica',
    'aggiorna(?: carrello)?',
    'modifica',
    'cambia',
    'salva(?: per dopo)?',
    '(?:aumenta|riduci) quantità',
    'quantità',
  ],
  pt: [
    'excluir',
    'remover',
    'aplicar',
    'atualizar',
    'editar',
    'alterar',
    'salvar(?: para depois)?',
    '(?:aumentar|diminuir) quantidade',
    'quantidade',
  ],
  nl: [
    'verwijderen',
    'toepassen',
    'bijwerken',
    'wijzigen',
    'bewerken',
    'bewaar voor later',
    'aantal',
  ],
  pl: ['usuń', 'zastosuj', 'aktualizuj', 'zmień', 'edytuj', 'zapisz na później', 'ilość'],
  tr: ['sil', 'kaldır', 'uygula', 'güncelle', 'düzenle', 'değiştir', 'daha sonra kaydet', 'adet'],
  vi: ['xóa', 'áp dụng', 'cập nhật', 'chỉnh sửa', 'thay đổi', 'lưu để mua sau', 'số lượng'],
  ru: ['удалить', 'применить', 'обновить', 'изменить', 'редактировать', 'отложить', 'количество'],
  ja: ['削除', '適用', '更新', '編集', '変更', '後で買う', 'あとで買う', '数量'],
  ko: ['삭제', '제거', '적용', '업데이트', '수정', '변경', '나중에 구매', '수량'],
  zh: [
    '删除',
    '移除',
    '刪除',
    '应用',
    '應用',
    '更新',
    '编辑',
    '編輯',
    '修改',
    '稍后购买',
    '稍後購買',
    '数量',
    '數量',
  ],
  ar: ['إزالة', 'حذف', 'تطبيق', 'تحديث', 'تعديل', 'تغيير', 'الكمية'],
  hi: ['हटाएं', 'हटाएँ', 'लागू करें', 'अपडेट करें', 'संपादित करें', 'बदलें', 'मात्रा'],
  id: [
    'hapus',
    'buang',
    'terapkan',
    'perbarui keranjang',
    'ubah',
    'edit',
    'simpan untuk nanti',
    'jumlah',
  ],
};

// The few edits whose accessible name carries the line's product title ("Remove Blue T-shirt",
// "Increase quantity for Echo Dot"). A bare "Apply" or "Update" is not followed by a title.
const CART_TITLED_EDITS: Readonly<Record<CommitLocale, readonly string[]>> = {
  en: [
    'remove',
    'delete',
    'save for later',
    'move to (?:wish ?list|saved)',
    '(?:increase|decrease|reduce|raise) (?:item |product )?quantity',
    'quantity',
    'qty',
  ],
  de: ['entfernen', 'l(?:ö|oe)schen', 'f(?:ü|ue)r sp(?:ä|ae)ter speichern', 'menge'],
  fr: [
    'supprimer',
    'retirer',
    'enregistrer pour plus tard',
    '(?:augmenter|diminuer) la quantité',
    'quantité',
  ],
  es: [
    'eliminar',
    'quitar',
    'borrar',
    'guardar para (?:despu[ée]s|m[aá]s tarde)',
    '(?:aumentar|disminuir) cantidad',
    'cantidad',
  ],
  it: ['elimina', 'rimuovi', 'salva per dopo', '(?:aumenta|riduci) quantità', 'quantità'],
  pt: [
    'excluir',
    'remover',
    'salvar para depois',
    '(?:aumentar|diminuir) quantidade',
    'quantidade',
  ],
  nl: ['verwijderen', 'bewaar voor later', 'aantal'],
  pl: ['usuń', 'zapisz na później', 'ilość'],
  tr: ['sil', 'kaldır', 'daha sonra kaydet', 'adet'],
  vi: ['xóa', 'lưu để mua sau', 'số lượng'],
  ru: ['удалить', 'отложить', 'количество'],
  ja: ['削除', '後で買う', 'あとで買う', '数量'],
  ko: ['삭제', '제거', '나중에 구매', '수량'],
  zh: ['删除', '移除', '刪除', '稍后购买', '稍後購買', '数量', '數量'],
  ar: ['إزالة', 'حذف', 'الكمية'],
  hi: ['हटाएं', 'हटाएँ', 'मात्रा'],
  id: ['hapus', 'buang', 'simpan untuk nanti', 'jumlah'],
};

interface CartForms {
  readonly adds: RegExp;
  readonly addsPrefix: RegExp;
  readonly edits: RegExp;
  readonly editsPrefix: RegExp;
}

const CART_FORMS: readonly CartForms[] = COMMIT_LOCALES.map((locale) => {
  const substring = COMMIT_WORDS[locale].substring === true;
  const adds = alternation(CART_ADDS[locale]);
  const edits = alternation(CART_EDITS[locale]);
  const tail = substring ? '' : LATIN_BOUNDARY_AFTER;
  return {
    adds: new RegExp(`^(?:${adds})$`, 'iu'),
    addsPrefix: new RegExp(`^(?:${adds})${tail}`, 'iu'),
    edits: new RegExp(`^(?:${edits})$`, 'iu'),
    editsPrefix: new RegExp(`^(?:${alternation(CART_TITLED_EDITS[locale])})${tail}`, 'iu'),
  };
});

// What may follow a routine action and still be the product's title: anything that does not carry on
// into a second action ("add to cart and pay"), and no whole commit phrase ("add to cart - pay now").
const SECOND_ACTION =
  /^[\s:\p{Pd}|,(]*(?:and|&|then|\+|und|et|y|e|en|i|ve|và|и|und dann)(?![\p{L}\p{N}])/iu;

// Quantity steppers carry the line's title wherever they are drawn (a cart drawer opens over a product
// page); they are the one titled edit that is routine off a cart page.
const STEPPER_PREFIX = new RegExp(
  `^(?:(?:increase|decrease|reduce|raise) (?:item |product )?quantity|(?:menge|anzahl) (?:erh(?:ö|oe)hen|verringern)|(?:augmenter|diminuer) la quantité|(?:aumentar|disminuir) cantidad|(?:aumenta|riduci) quantità|(?:aumentar|diminuir) quantidade)${LATIN_BOUNDARY_AFTER}`,
  'iu',
);

function carriesCommitPhrase(rest: string): boolean {
  return COMMIT_LOCALES.some((locale) => COMPILED[locale].phrases?.test(rest) === true);
}

/** A bare cart edit (Remove, Löschen, Apply, 削除), whole: routine on a cart or checkout page. */
export function isCartEditName(rawName: string): boolean {
  const name = normalizeName(rawName);
  return (
    name.length > 0 && CART_FORMS.some((forms) => forms.edits.test(name) || forms.adds.test(name))
  );
}

/**
 * A routine action that leads the name and is followed by the product's own title ("Remove Blue
 * T-shirt", "Add to cart The Book Thief", "Increase quantity for Echo Dot"). Edits count only on a
 * cart page; adds count anywhere. The rest is a title unless it goes on into a second action or a
 * whole commit phrase.
 */
export function startsWithRoutineAction(rawName: string, cartPage: boolean): boolean {
  const name = normalizeName(rawName);
  if (!name) return false;
  const stepper = STEPPER_PREFIX.exec(name);
  if (stepper) {
    const rest = name.slice(stepper[0].length);
    if (!SECOND_ACTION.test(rest) && !carriesCommitPhrase(rest)) return true;
  }
  for (const forms of CART_FORMS) {
    for (const [regex, edit] of [
      [forms.addsPrefix, false],
      [forms.editsPrefix, true],
    ] as const) {
      if (edit && !cartPage) continue;
      const found = regex.exec(name);
      if (!found) continue;
      const rest = name.slice(found[0].length);
      if (SECOND_ACTION.test(rest) || carriesCommitPhrase(rest)) continue;
      return true;
    }
  }
  return false;
}

/** A cart page by its address, in every shipped language (`/cart`, `/warenkorb`, `/koszyk`, `/keranjang`). */
export const CART_PATH_PATTERN = new RegExp(
  `\\/(?:cart|basket|bag|trolley|warenkorb|einkaufswagen|panier|carrito|cesta|carrello|carrinho|cesto|korzina|winkelwagen|winkelmandje|koszyk|sepet|gio-hang|keranjang|troli|gouwu|gouwuche|kago)(?:\\/|$|\\.|\\?)`,
  'i',
);

// Filler that sits around a billing period on a toggle ("Billed yearly", "Pay monthly", "Save up to
// 20% with yearly", "Abonnement annuel payant").
const CYCLE_FILLER =
  /(?<![\p{L}\p{N}])(?:billed|billing|bill|pay|paid|payment|plan|cycle|save|saves|up|to|and|with|on|the|choose|your|per|every|each|a|an|of|abonnement|paiement|payant|zahlung|zahlweise|pago|pagamento|paga|de|di|du|des|हर)(?![\p{L}\p{N}])|\d+\s*%|[()/·•|,.:;!?-]/giu;

/**
 * A billing-cycle toggle: a control whose whole name is a billing period ("Monthly", "Yearly (Save up
 * to 40%)", "12 months", "Mensile", "par mois", "Billed yearly"). It chooses how a plan is billed and
 * commits nothing; the plan's own button does.
 */
export function isBillingCycleToggle(rawName: string): boolean {
  const name = plainDigits(rawName);
  if (name.length === 0 || name.length > 48 || hasPrice(name)) return false;
  if (!hasBillingPeriod(name) && !WEAK_PERIOD.test(name) && !CYCLE_WORDS.test(name)) return false;
  const rest = name
    .replace(new RegExp(PERIOD.source, 'giu'), ' ')
    .replace(new RegExp(WEAK_PERIOD.source, 'giu'), ' ')
    .replace(CYCLE_WORDS_G, ' ')
    .replace(CYCLE_FILLER, ' ')
    .replace(/\d+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return rest.length === 0;
}

/** "Cancel anytime" and its shipped-language forms: the words that sit by a plan, not by a one-off price. */
export const RECURRING_HINT =
  /cancel (?:any ?time|whenever)|कभी भी कैंसल|jederzeit k(?:ü|ue)ndbar|annulable à tout moment|cancela cuando quieras|cancella quando vuoi|cancele quando quiser|いつでも(?:解約|キャンセル)|언제든(?:지)? 해지|随时取消|隨時取消|batalkan kapan saja|iptal edebilirsiniz/iu;

/**
 * The checkout and payment words of an address that are not cart words: `/cart/payment` has one,
 * `/cart` has none. A cart page holds no unlisted-control rule; a page with one of these does.
 */
export const PAYMENT_STEP_PATH_PATTERN = new RegExp(
  `\\/(?:${CHECKOUT_SEGMENTS.filter((segment) => !CART_PATH_PATTERN.test(`/${segment}/`)).join('|')}|${CHECKOUT_COMPOUNDS})(?:\\/|$|\\.|\\?)`,
  'i',
);

// -----------------------------------------------------------------------------------------------
// Message verbs, one owner per locale: the words that send, post, publish or submit something on the
// person's behalf ("Enviar", "Absenden", "Envoyer", "送信"). A button with one of them speaks for the
// person (one card), whatever language the page is in. They lead a short name ("Send", "Post comment",
// "Enviar solicitud"); a verb-final language may also end it ("Bewerbung absenden", "メッセージを送信").
// Comment, reply and respond are not here: they usually only open a composer.
// -----------------------------------------------------------------------------------------------

interface MessageWords {
  readonly verbs: readonly string[];
  /** The verb may also end the name (German, Dutch, Turkish, Hindi, Japanese, Korean, Chinese). */
  readonly final?: boolean;
  readonly substring?: boolean;
}

const MESSAGE_WORDS: Readonly<Record<CommitLocale, MessageWords>> = {
  en: {
    verbs: [
      'send(?: (?:message|email|reply|now|it|invite|invitation|feedback|request|report))?',
      'post(?: (?:comment|reply|now|it|review|update|message))?',
      'publish(?: (?:now|it|post|article|page|changes|story))?',
      'submit(?: (?:application|form|request|order form|review|answer|answers|feedback|report|now|it|entry|claim))?',
      'apply (?:now|for (?:this |the )?(?:job|position|role)|to this job)',
    ],
  },
  de: {
    final: true,
    verbs: [
      'senden',
      'absenden',
      'abschicken',
      'ver(?:ö|oe)ffentlichen',
      'posten',
      'einreichen',
      'jetzt bewerben',
      'bewerben',
    ],
  },
  fr: { verbs: ['envoyer', 'publier', 'poster', 'soumettre', 'postuler', 'transmettre'] },
  es: { verbs: ['enviar', 'publicar', 'postear', 'mandar'] },
  it: { verbs: ['invia', 'inviare', 'pubblica', 'pubblicare', 'candidati', 'invia(?:lo)?'] },
  pt: { verbs: ['enviar', 'publicar', 'postar', 'candidatar-se'] },
  nl: {
    final: true,
    verbs: [
      'verzenden',
      'versturen',
      'publiceren',
      'indienen',
      'solliciteer(?: nu)?',
      'plaats (?:bericht|reactie)',
    ],
  },
  pl: { verbs: ['wyślij', 'opublikuj', 'prześlij', 'zgłoś', 'aplikuj'] },
  tr: { final: true, verbs: ['gönder', 'yayınla', 'başvur', 'paylaş', 'gönderin'] },
  vi: { verbs: ['gửi', 'đăng', 'xuất bản', 'nộp'] },
  ru: {
    verbs: ['отправить', 'опубликовать', 'разместить', 'подать (?:заявку|заявление)', 'отправка'],
  },
  ar: { verbs: ['إرسال', 'أرسل', 'نشر', 'انشر', 'تقديم'] },
  hi: { final: true, verbs: ['भेजें', 'भेजे', 'प्रकाशित करें', 'सबमिट(?: करें)?'] },
  ja: { final: true, substring: true, verbs: ['送信', '投稿', '公開', '応募', '提出'] },
  ko: { final: true, substring: true, verbs: ['보내기', '전송', '게시', '제출', '지원하기'] },
  zh: { final: true, substring: true, verbs: ['发送', '發送', '发布', '發布', '提交', '投稿'] },
  id: { verbs: ['kirim(?:kan)?', 'terbitkan', 'posting', 'ajukan', 'submit'] },
};

const MESSAGE_COMPILED: readonly RegExp[] = COMMIT_LOCALES.map((locale) => {
  const words = MESSAGE_WORDS[locale];
  const alt = alternation(words.verbs);
  const tail = words.substring === true ? '' : LATIN_BOUNDARY_AFTER;
  const head = words.substring === true ? '' : LATIN_BOUNDARY_BEFORE;
  // At most a few words around the verb: a long text that happens to contain "post" is a sentence.
  const leading = `^(?:${alt})${tail}(?:\\s+\\S+){0,3}$`;
  const trailing = `^(?:\\S+\\s+){0,3}${head}(?:${alt})$`;
  const substringShort = words.substring === true ? `^.{0,8}(?:${alt}).{0,8}$` : null;
  return new RegExp(
    [
      leading,
      ...(words.final === true ? [trailing] : []),
      ...(substringShort ? [substringShort] : []),
    ].join('|'),
    'iu',
  );
});

/** Whether one name of a control sends, posts, publishes or submits, in any shipped language. */
// Nouns that start with a message verb: a post office, a post code, a sender's address.
const NOT_A_MESSAGE =
  /^(?:post (?:office|code|card|age|box|er)\b|postcode|send (?:money|cash)\b|submit(?:ted)? (?:by|on|date)\b|publish(?:er|ed (?:by|on|date))\b)/iu;

export function isMessageName(rawName: string): boolean {
  const name = normalizeName(rawName);
  if (!name || name.length > 60 || NOT_A_MESSAGE.test(name)) return false;
  const folded = foldConfusables(name);
  return MESSAGE_COMPILED.some((regex) => regex.test(name) || regex.test(folded));
}
