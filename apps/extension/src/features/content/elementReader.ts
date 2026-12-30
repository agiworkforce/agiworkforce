/** The most characters of a control's label that a signature keeps. */
export const ELEMENT_LABEL_MAX_CHARS = 60;

export interface DomAutocompleteRule {
  selector: string;
  questionSelector: string;
  optionSelector: string;
  emptySelector?: string;
  popupSelector?: string;
  selectionSelector?: string;
  selectionLabelKey?: string;
}

export function createDomElementReader(rules: readonly DomAutocompleteRule[] = []) {
  const sensitiveNameTokens = new Set([
    'card',
    'cc',
    'ccnum',
    'cardnumber',
    'cvv',
    'cvc',
    'csc',
    'otp',
    'ssn',
    'password',
    'passwd',
    'pwd',
    'pin',
    'passcode',
    'cvv2',
    'ccv',
    'cid',
    'nin',
    'nif',
    'itin',
    'iban',
    'pan',
    'passport',
  ]);

  // What an agent never types, and what is never read out of a page.
  const sensitiveLabelPhrases =
    /\b(?:social security|social insurance|national insurance number|national id(?:entity)?(?: number| card)?|identity number|id number|passport|driver s licen[cs]e|drivers licen[cs]e|driving licen[cs]e|licen[cs]e number|security code|verification code|one time code|one time password|recovery code|api key|private key|account number|routing number|sort code|swift code|bic code|tax id|card holder|cardholder|card number|credit card|debit card|expiry date|expiration date)\b/u;
  // A date of birth is private to read and share, but the user may ask for it to be typed.
  const birthPhrases = /\b(?:date of birth|birth date|birthday|dob|bday)\b/u;
  // A credential in a plain text field is private to read as well, and may be typed when asked.
  const credentialPhrases =
    /\b(?:secrets?|passphrase|apikey|access key|(?:access|api|auth|bearer|refresh|session) token|seed phrase|recovery phrase|mnemonic|security answer)\b/u;
  // The same two kinds in the other languages the extension ships: the ones in Latin letters are
  // compared without their accents, as whole words, the rest as they are written.
  const latinLabelPhrases =
    /(?<![a-z0-9])(?:\w*(?:passwort|kennwort)\w*|geheimzahl|(?:sicherheits|best(?:a|ae)tigungs|verifizierungs|einmal|wiederherstellungs)code|kartenpru?e?fnummer|pru?e?fziffer|kartennummer|kreditkarten?\w*|karteninhaber|ablaufdatum|kontonummer|bankleitzahl|personalausweis\w*|ausweisnummer|reisepass\w*|steuer(?:nummer| id\w*|identifikationsnummer)|sozialversicherungsnummer|(?:privater|geheimer|api) schlu?e?ssel|fu?e?hrerschein\w*|contrasenas?|codigo de (?:seguridad|verificacion|recuperacion|un solo uso)|numero de (?:la |su |tu )?(?:tarjeta|cuenta|pasaporte|identidad|identificacion|seguridad social|dni)|tarjeta de (?:credito|debito)|titular de la tarjeta|fecha de (?:caducidad|expiracion)|pasaporte|documento de identidad|(?:carne|licencia|permiso) de conducir|clave (?:privada|secreta|de acceso|(?:de )?api)|mots? de passe|mdp|code (?:de securite|de verification|de recuperation|secret|confidentiel|a usage unique)|cryptogramme|numero de (?:la |votre )?(?:carte|compte|passeport|securite sociale)|carte (?:de credit|de debit|bancaire|d identite)|titulaire de la carte|date d expiration|passeport|numero fiscal|permis de conduire|cle (?:privee|secrete|(?:d )?api)|codice (?:di sicurezza|di verifica|di recupero|segreto|fiscale)|numero (?:della |di |del )?(?:carta|conto|passaporto|patente)|carta di (?:credito|debito|identita)|(?:intestatario|titolare) della carta|data di scadenza della carta|passaporto|patente di guida|chiave (?:privata|segreta|di accesso|api)|senhas?|palavra passe|codigo de (?:seguranca|verificacao|recuperacao|uso unico)|numero (?:do |da |de )?(?:cartao|conta|passaporte|identidade)|cartao de (?:credito|debito|cidadao)|titular do cartao|data de (?:validade|expiracao)|passaporte|cpf|carteira de (?:motorista|identidade)|carta de conducao|chave (?:privada|secreta|de acesso|(?:de )?api)|wachtwoord\w*|pincodes?|(?:beveiligings|verificatie|herstel)code|eenmalige code|kaartnummer|creditcard\w*|kaarthouder|rekeningnummer|paspoort\w*|burgerservicenummer|bsn|rijbewijs\w*|identiteitskaart|(?:prive|geheime|api) ?sleutel|hasl[oa](?! (?:reklamow|promocyjn|wyborcz)\w*)|kod (?:zabezpieczajacy|bezpieczenstwa|weryfikacyjny|jednorazowy|odzyskiwania)|numer (?:karty|konta|rachunku|paszportu|dowodu)|kart[ay] (?:kredytow|debetow)\w+|posiadacz karty|data waznosci|pesel|paszport\w*|dowod osobisty|prawo jazdy|klucz (?:prywatny|tajny|dostepu|api)|sifre(?:niz|nizi|si|yi|m)?|parola(?:niz|nizi|si|yi|m)|(?:yeni|eski|mevcut|guncel|giris|kullanici|hesap) parola|parola (?:tekrar|onay|dogrula|gir|olustur|belirle|degistir)\w*|(?:guvenlik|dogrulama|kurtarma) kodu|tek kullanimlik (?:kod|sifre)\w*|kart numarasi|(?:kredi|banka) karti\w*|kart sahibi\w*|son kullanma tarihi|hesap numarasi|pasaport\w*|kimlik (?:numarasi|no)|ehliyet\w*|(?:ozel|gizli|api) anahtar\w*|kata sandi|kode (?:keamanan|verifikasi|pemulihan|sekali pakai)|nomor (?:kartu|rekening|paspor|ktp|identitas)|kartu (?:kredit|debit)|pemegang kartu|paspor|ktp|kunci (?:pribadi|privat|rahasia|akses|api)|mat ?khau)(?![a-z0-9])/u;
  const latinPrivatePhrases =
    /(?<![a-z0-9])(?:geburts(?:datum|tag)|geheimnis|wiederherstellungs(?:phrase|satz|worter)|(?:zugriffs|zugangs)token|sicherheitsantwort|fecha de nacimiento|cumpleanos|frase (?:de recuperacion|de contrasena|semilla|secreta)|(?:token|clave) de acceso|respuesta (?:de seguridad|secreta)|secreto|(?<!palabras? |puntos? )clave|date de naissance|anniversaire|phrase (?:de recuperation|de passe|secrete)|jeton d acces|reponse (?:de securite|secrete)|data di nascita|compleanno|frase (?:di recupero|segreta)|parola d ordine|token di accesso|risposta (?:di sicurezza|segreta)|data de nascimento|aniversario|frase (?:de recuperacao|semente|senha)|token de acesso|resposta (?:de seguranca|secreta)|geboortedatum|verjaardag|herstelzin|geheim(?:e zin| antwoord)|toegangstoken|beveiligingsantwoord|data urodzenia|urodziny|fraza (?:odzyskiwania|tajna)|token dostepu|odpowiedz bezpieczenstwa|dogum (?:tarihi|gunu)|kurtarma (?:ifadesi|cumlesi|kelimeleri)|gizli (?:cevap|ifade)|erisim (?:belirteci|jetonu)|guvenlik (?:cevabi|yaniti)|tanggal lahir|ulang tahun|frasa (?:pemulihan|sandi|rahasia)|token akses|jawaban keamanan)(?![a-z0-9])/u;
  // Turkish for a password and Italian for any word: private only as the field's whole name.
  const loneParola = /^ ?(?:parola ?\d* ?)+$/u;
  const scriptLabelPhrases =
    /парол|пин ?код|код (?:безопасности|подтверждения|проверки|восстановления)|одноразов\S* код|номер (?:карты|паспорта)|(?:банковск|расч[её]тн|лицев)\S* сч[её]т|номер сч[её]та (?:получател|плательщик|в банке)|(?:кредитн|дебетов|банковск)\S* карт|(?:держател|владел)\S* карты|срок действия карты|паспорт|снилс|(?<!\p{L})инн(?!\p{L})|водительск\S* удостоверени|(?:закрыт|приватн|секретн)\S* ключ|ключ api|api ключ|كلمة (?:ال)?(?:مرور|سر)|(?:ال)?رقم (?:ال)?سري|رمز (?:ال)?(?:أمان|تحقق|استرداد|مرور)|رقم (?:ال)?(?:بطاقة|حساب|جواز|هوية)|بطاقة (?:ال)?(?:ائتمان|خصم|هوية)|(?:حامل|صاحب) البطاقة|انتهاء (?:ال)?صلاحية|جواز (?:ال)?سفر|رخصة (?:ال)?قيادة|مفتاح (?:ال)?(?:خاص|سري)|पासवर्ड|(?:पिन|सुरक्षा|सत्यापन|रिकवरी|गुप्त) कोड|ओटीपी|कार्ड (?:नंबर|संख्या|धारक)|(?:क्रेडिट|डेबिट) कार्ड|(?:खाता|खाते|अकाउंट) (?:की )?(?:संख्या|नंबर)|पासपोर्ट|आधार (?:संख्या|नंबर|कार्ड)|ड्राइविंग लाइसेंस|(?:निजी|गुप्त|एपीआई) कुंजी|パスワード|暗証番号|(?:セキュリティ|認証|確認|検証|ワンタイム|リカバリー?|復旧) ?コード|カードの?番号|(?:クレジット|デビット) ?カード|カード名義|有効期限|口座番号|パスポート|旅券番号|マイナンバー|個人番号|運転免許|秘密鍵|(?:api|アクセス) ?キー|비밀 ?번호|암호(?!화)|패스워드|(?:보안|인증|복구) ?(?:코드|번호)|카드 ?번호|(?:신용|체크|직불) ?카드|카드 ?소유자|유효 ?기간|계좌 ?번호|(?<![참대부수관기])여권(?!한)|주민(?:등록)? ?번호|운전 ?면허|(?:개인|비밀|비공개|api) ?키(?!워드)|핀 ?번호|密[码碼]|(?:安全|[验驗][证證]|恢[复復]|[动動][态態]) ?(?:[码碼]|代[码碼])|卡[号號]|(?:信用|借[记記]|[银銀]行)卡|持卡人|有效期|[银銀]行[账帳賬][号號户戶]|[护護]照|身[份分][证證]|社[会會]保[障险險]|[税稅][号號]|[驾駕](?:[驶駛][证證執执]|照)|私[钥鑰]|密[钥鑰]|金鑰|mật khẩu|mã (?:pin|bảo mật|xác minh|xác thực|khôi phục)|số (?:thẻ|tài khoản|hộ chiếu|cccd|cmnd|căn cước)|thẻ (?:tín dụng|ghi nợ)|chủ thẻ|hộ chiếu|căn cước|(?:bằng|giấy phép) lái xe|kh(?:óa|oá) (?:riêng|bí mật|api|truy cập)/u;
  const scriptPrivatePhrases =
    /(?:дата|день) рождения|номер сч[её]та(?! на оплату|\S*[ -]?фактур)|(?:секретн|парольн|сид|мнемоническ)\S* ?фраз|фраз\S* восстановления|токен|секретн\S* (?:ответ|вопрос|слов)|تاريخ (?:ال)?ميلاد|عيد (?:ال)?ميلاد|(?:عبارة|جملة) (?:ال)?(?:استرداد|استعادة|سرية|مرور)|رمز (?:ال)?وصول|(?:ال)?إجابة (?:ال)?(?:سرية|أمان)|जन्म ?(?:तिथि|तारीख|दिन)|(?:रिकवरी|गुप्त|सीड) (?:वाक्यांश|फ्रेज)|(?:एक्सेस|ऐक्सेस) टोकन|(?:सुरक्षा|गुप्त) उत्तर|生年月日|誕生日|(?:リカバリー?|復元|シード|シークレット|秘密の?) ?フレーズ|パスフレーズ|アクセス ?トークン|シークレット|秘密の(?:答え|質問)|생년월일|생일|(?:복구|시드|비밀) ?(?:문구|구문)|(?:액세스|접근) ?토큰|시크릿|보안 ?(?:답변|질문)|出生日期|生日|助[记記][词詞]|(?:恢[复復]|[种種]子) ?(?:短[语語]|片[语語])|[访訪][问問]令牌|存取權杖|安全[问問][题題]|ngày sinh|sinh nhật|cụm từ (?:khôi phục|bí mật)|mã (?:thông báo )?truy cập|câu trả lời bảo mật/u;
  // A PIN code is a postal code in India. It is taken for one only when the field's own words name a part
  // of a postal address, and none of them a secret, a payment or a confirmation. What stands beside the
  // field is not asked: a gift card's PIN stands beside a city too.
  const postalPin = {
    pair: /(?<!\p{L})pin ?codes?(?!\p{L})|पिन ?कोड/gu,
    secret:
      /(?<!\p{L})(?:(?:card|account|password|secret|door|gate|lock|locker|safe|vault|wallet|device|phone|voucher|payment)s|visa|master ?card|amex|american express|rupay|maestro|diners|discover|card|atm|credit|debit|\p{L}*bank\p{L}*|withdraw\p{L}*|creat\p{L}*|cho(?:ose|ice)|select|generat\p{L}*|log ?in|sign ?in|security|secret|password|account|sim|upi|mpin|otp|verif\p{L}*|unlock|kaart\p{L}*|inlog\p{L}*|enter|re ?enter|repeat|confirm\p{L}*|new|old|current|change|set|reset|sent|wallet|transaction|pay\p{L}*|approv\p{L}*|authori\p{L}*|authenti\p{L}*|gift|voucher|safe|door|gate|vault|locker|lock|alarm|access|admin|device|phone|mobile|screen|voicemail|parental)(?!\p{L})|कार्ड|एटीएम|बैंक|लॉगिन|गुप्त|खाता|खाते|सुरक्षा|यूपीआई|नया|नई|पुराना|वर्तमान|लेन ?देन|भुगतान|वॉलेट|पुष्टि|दर्ज|मोबाइल/u,
    place:
      /(?<!\p{L})(?:postal|zip|(?<!(?:mail|ip|mac|web) )address|shipping|city|town|district|locality|landmark|street)(?!\p{L})|(?<![\p{L}\p{M}])(?:पता|पते|शहर|जिला|डाक)(?![\p{L}\p{M}])/u,
  };
  const maxAssociatedLabels = 16;

  function isInput(element: Element): element is HTMLInputElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLInputElement);
  }

  function isTextArea(element: Element): element is HTMLTextAreaElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLTextAreaElement);
  }

  function isSelect(element: Element): element is HTMLSelectElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLSelectElement);
  }

  function isEditableText(element: Element): boolean {
    const view = element.ownerDocument.defaultView;
    if (view && element instanceof view.HTMLElement && element.isContentEditable) return true;
    const editable = element.getAttribute('contenteditable');
    return editable === '' || editable === 'true' || editable === 'plaintext-only';
  }

  function isTextEntry(element: Element): boolean {
    if (isTextArea(element) || isSelect(element)) return true;
    if (isInput(element)) return !['submit', 'button', 'reset', 'image'].includes(element.type);
    if (isEditableText(element)) return true;
    return ['textbox', 'searchbox', 'combobox'].includes(element.getAttribute('role') ?? '');
  }

  function asWritten(text: string): string {
    return text
      .replace(/([a-z])([A-Z])/gu, '$1 $2')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/\u0640|[\u064b-\u0652]/gu, '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ');
  }

  function pageIsIn(element: Element, language: string): boolean {
    const declared = element.closest('[lang]')?.getAttribute('lang') ?? '';
    return declared.toLowerCase().split('-')[0] === language;
  }

  function isPostalPin(element: Element): boolean {
    const labels =
      isInput(element) || isTextArea(element) || isSelect(element)
        ? Array.from(element.labels ?? []).slice(0, maxAssociatedLabels)
        : [];
    const text = asWritten(
      [
        ...['name', 'id', 'aria-label', 'placeholder', 'data-testid', 'title'].map(
          (attribute) => element.getAttribute(attribute) ?? '',
        ),
        ariaLabelReferenceText(element),
        ...labels.map(labelTextWithoutControls),
      ].join(' '),
    );
    // In Dutch the one word is the number of a bank card.
    if (postalPin.secret.test(text) || pageIsIn(element, 'nl')) return false;
    return (
      postalPin.place.test(text) ||
      /\bpostal-code\b/iu.test(element.getAttribute('autocomplete') ?? '')
    );
  }

  function hasSensitiveLabel(text: string, forReading: boolean, element: Element): boolean {
    let written = asWritten(text);
    if (written.search(postalPin.pair) >= 0 && isPostalPin(element))
      written = written.replace(postalPin.pair, ' ');
    const words = written
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/gu, '')
      .replace(/ß/gu, 'ss')
      .replace(/[đłı]/gu, (letter) => (letter === 'đ' ? 'd' : letter === 'ł' ? 'l' : 'i'))
      .replace(/[^a-z0-9]+/gu, ' ');
    return (
      sensitiveLabelPhrases.test(words) ||
      latinLabelPhrases.test(words) ||
      (loneParola.test(words) && !pageIsIn(element, 'it')) ||
      scriptLabelPhrases.test(written) ||
      (forReading &&
        (birthPhrases.test(words) ||
          credentialPhrases.test(words) ||
          latinPrivatePhrases.test(words) ||
          scriptPrivatePhrases.test(written))) ||
      words.split(' ').some((token) => sensitiveNameTokens.has(token))
    );
  }

  function isSensitiveField(element: Element, forReading = true): boolean {
    if (isInput(element) && element.type === 'password') return true;
    const autocompleteTokens = (element.getAttribute('autocomplete') ?? '')
      .toLowerCase()
      .split(/\s+/u);
    if (
      autocompleteTokens.some((token) =>
        /^(cc-.+|current-password|new-password|one-time-code)$/u.test(token),
      )
    )
      return true;
    if (forReading && autocompleteTokens.some((token) => /^bday(-.+)?$/u.test(token))) return true;
    const names = ['name', 'id', 'aria-label', 'placeholder', 'data-testid']
      .map((attribute) => element.getAttribute(attribute) ?? '')
      .join(' ');
    if (hasSensitiveLabel(names, forReading, element)) return true;
    if (!isTextEntry(element)) return false;
    if (hasSensitiveLabel(ariaLabelReferenceText(element), forReading, element)) return true;
    if (hasSensitiveLabel(element.getAttribute('title') ?? '', forReading, element)) return true;

    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      const labels = element.labels;
      for (let index = 0; index < Math.min(labels?.length ?? 0, maxAssociatedLabels); index += 1) {
        const label = labels?.[index];
        if (label && hasSensitiveLabel(labelTextWithoutControls(label), forReading, element))
          return true;
      }
      return false;
    }
    const wrappingLabel = element.closest('label');
    return Boolean(
      wrappingLabel &&
      hasSensitiveLabel(labelTextWithoutControls(wrappingLabel), forReading, element),
    );
  }

  /** A field with nothing that names it: no name, id, label, placeholder or title. */
  function isUnidentified(element: Element): boolean {
    const own = ['name', 'id', 'aria-label', 'placeholder', 'title', 'aria-labelledby']
      .map((attribute) => element.getAttribute(attribute) ?? '')
      .join('')
      .trim();
    if (own) return false;
    if ((isInput(element) || isTextArea(element) || isSelect(element)) && element.labels?.length)
      return false;
    return !element.closest('label');
  }

  /**
   * What the agent must hand to the user instead of typing: every sensitive field except a
   * date of birth and a credential in a plain text field, and a field that cannot be identified on a page that has a password or
   * payment field, where it may well be one.
   */
  function isProtectedToType(element: Element): boolean {
    if (isSensitiveField(element, false)) return true;
    if (!isTextEntry(element) || !isUnidentified(element)) return false;
    return Boolean(
      element.ownerDocument.querySelector(
        'input[type="password"], [autocomplete^="cc-"], [autocomplete="one-time-code"]',
      ),
    );
  }

  /**
   * Text cut to a length without part of an unbroken run of characters at the cut: keys and tokens
   * are taken out of what the model reads later, and half of one is no longer known as one. A web
   * address keeps the parts that are whole.
   */
  function shorten(text: string, maxCharacters: number): string {
    if (text.length <= maxCharacters) return text;
    if (maxCharacters < 1) return '';
    const kept = text.slice(0, maxCharacters - 1);
    const run = /^[!-~]/u.test(text.slice(kept.length)) ? /[!-~]+$/u.exec(kept)?.[0] : undefined;
    if (!run) return `${kept}…`;
    const whole =
      /^https?:\/\/[^/?#@]+(?:[^?#]*[?#](?:.*[?&#])?|\/(?:[^?#]*\/)?)/iu.exec(run)?.[0] ?? '';
    return `${kept.slice(0, kept.length - run.length)}${whole}…`;
  }

  /**
   * Where a long text can be cut in parts without leaving part of a key in one of them: never inside
   * a run of characters without a space, between a name and its value, or in a private key block,
   * whose lines are only known as a key together with its first line. A very long run, such as a page
   * of data without spaces, is cut after a separator, which no key contains.
   */
  function textCuts(text: string): {
    before: (at: number) => number;
    after: (at: number) => number;
  } {
    const longestWholeRun = 1_000;
    const longestKeyBlock = 20_000;
    const blocks: Array<readonly [from: number, to: number]> = [];
    const opening = /-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----/gu;
    for (let found = opening.exec(text); found; found = opening.exec(text)) {
      const lines = text.slice(opening.lastIndex, opening.lastIndex + longestKeyBlock);
      const closing = /-----END [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----/u.exec(lines);
      // Without its end, a block goes on for as long as its lines look like a key's.
      const length = closing
        ? closing.index + closing[0].length
        : /^(?:\s+(?:(?:Proc-Type|DEK-Info): \S+|[A-Za-z0-9+/]{40,}={0,2}))*(?:\s+[A-Za-z0-9+/]{1,80}={0,2}(?=\s|$))?/u.exec(
            lines,
          )![0].length;
      blocks.push([found.index, opening.lastIndex + length]);
      opening.lastIndex += length;
    }
    const inked = (at: number): boolean => {
      const code = text.charCodeAt(at);
      return code > 32 && code < 127;
    };
    const joined = (at: number): boolean => {
      if (inked(at - 1) && inked(at)) return true;
      const space = text[at] === ' ' ? at : text[at - 1] === ' ' ? at - 1 : -1;
      return space > 0 && /(?:[:=]|bearer)$/iu.test(text.slice(Math.max(0, space - 6), space));
    };
    const separated = (at: number): boolean => ',;&{}'.includes(text[at - 1]!);
    const cut = (at: number, step: 1 | -1): number => {
      if (at <= 0 || at >= text.length) return Math.min(Math.max(at, 0), text.length);
      const inside = (place: number) => blocks.find(([from, to]) => from < place && place < to);
      const edge = (place: number): number => {
        const block = inside(place);
        return block ? block[step === 1 ? 1 : 0] : place;
      };
      const from = edge(at);
      let place = from;
      let nearest = -1;
      // Ends early in a very long run: a search cuts a page of data at many places.
      for (; place > 0 && place < text.length && joined(place); place += step) {
        if (nearest < 0 && separated(place)) nearest = place;
        if (nearest >= 0 && Math.abs(place - from) >= longestWholeRun) return edge(nearest);
      }
      return edge(place);
    };
    return { before: (at) => cut(at, -1), after: (at) => cut(at, 1) };
  }

  /** A value that is itself a card number (Luhn) or a social security number. */
  function valueLooksProtected(value: string): boolean {
    const digits = value.replace(/[\s-]/gu, '');
    if (/^\d{13,19}$/u.test(digits)) {
      let sum = 0;
      let double = false;
      for (let index = digits.length - 1; index >= 0; index -= 1) {
        let digit = Number(digits[index]);
        if (double) {
          digit *= 2;
          if (digit > 9) digit -= 9;
        }
        sum += digit;
        double = !double;
      }
      if (sum % 10 === 0 && !/^(\d)\1+$/u.test(digits)) return true;
    }
    return /^\d{3}[- ]\d{2}[- ]\d{4}$/u.test(value.trim());
  }

  function ruleFor(element: Element) {
    return rules.find((rule) => element.matches(rule.selector));
  }

  function isAutocomplete(element: Element): boolean {
    return (
      isInput(element) &&
      ['text', 'search'].includes(element.type) &&
      Boolean(
        ruleFor(element) ||
        element.getAttribute('role') === 'combobox' ||
        ['list', 'both'].includes(element.getAttribute('aria-autocomplete') ?? ''),
      )
    );
  }

  function visible(element: Element): boolean {
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return false;
    for (let current: Element | null = element; current;) {
      const style = current.ownerDocument.defaultView?.getComputedStyle(current);
      if (
        !style ||
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0' ||
        current.matches('[hidden], [aria-hidden="true"], [inert]')
      )
        return false;
      const root = current.getRootNode() as Document | ShadowRoot;
      current =
        current.parentElement ??
        ('host' in root ? root.host : (current.ownerDocument.defaultView?.frameElement ?? null));
    }
    return true;
  }

  function autocompleteScopes(element: Element): Element[] {
    if (!isAutocomplete(element)) return [];
    const rule = ruleFor(element);
    if (rule) return element.closest('label') ? [element.closest('label')!] : [];
    const root = element.getRootNode() as Document | ShadowRoot;
    const references = `${element.getAttribute('aria-controls') ?? ''} ${element.getAttribute('aria-owns') ?? ''}`;
    const scopes: Element[] = [];
    const maxControlReferences = 16;
    let inspectedReferences = 0;
    for (const match of references.matchAll(/\S+/gu)) {
      if (inspectedReferences++ >= maxControlReferences) break;
      const scope = root.getElementById(match[0]);
      if (scope && !scopes.includes(scope)) scopes.push(scope);
    }
    return scopes;
  }

  function autocompleteOptions(
    element: Element,
    candidates: readonly Element[],
    limit: number,
  ): Element[] {
    const scopes = autocompleteScopes(element);
    const selector = ruleFor(element)?.optionSelector ?? '[role="option"]';
    const options: Element[] = [];
    if (limit <= 0 || !scopes.length) return options;
    for (const candidate of candidates) {
      if (
        scopes.some((scope) => scope.contains(candidate)) &&
        candidate.matches(selector) &&
        visible(candidate)
      ) {
        options.push(candidate);
        if (options.length >= limit) break;
      }
    }
    return options;
  }

  function isAutocompleteOption(element: Element): boolean {
    return rules.some(
      (rule) =>
        element.matches(rule.optionSelector) &&
        Boolean(element.closest('label')?.querySelector(rule.selector)) &&
        visible(element),
    );
  }

  function autocompleteEmpty(element: Element): boolean {
    const rule = ruleFor(element);
    const empty = rule?.emptySelector
      ? element.closest('label')?.querySelector(rule.emptySelector)
      : null;
    return Boolean(empty && visible(empty));
  }

  function selectionCommitted(element: Element): boolean | undefined {
    const rule = ruleFor(element);
    if (!isAutocomplete(element) || !rule?.selectionSelector || !rule.selectionLabelKey)
      return undefined;
    if (isSensitiveField(element)) return false;
    const matches = element.closest('label')?.querySelectorAll(rule.selectionSelector);
    const selected = matches?.length === 1 ? matches[0] : null;
    if (!selected || !isInput(selected) || selected.type !== 'hidden') return false;
    const view = element.ownerDocument.defaultView!;
    if (rule.popupSelector) {
      const popups = element.closest('label')?.querySelectorAll(rule.popupSelector);
      if (popups?.length !== 1 || view.getComputedStyle(popups[0]!).display !== 'none')
        return false;
    }
    const getter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.get;
    if (!getter) return false;
    try {
      const data: unknown = JSON.parse(getter.call(selected));
      if (
        !data ||
        typeof data !== 'object' ||
        !Object.prototype.hasOwnProperty.call(data, rule.selectionLabelKey)
      )
        return false;
      const name = (data as Record<string, unknown>)[rule.selectionLabelKey];
      const value: unknown = getter.call(element);
      return (
        typeof name === 'string' &&
        typeof value === 'string' &&
        value.trim().length > 0 &&
        name.trim() === value.trim()
      );
    } catch {
      return false;
    }
  }

  function selectedLabel(element: Element, maxCharacters: number): string | undefined {
    if (maxCharacters < 1) return undefined;
    if (selectionCommitted(element) !== true) return undefined;
    const view = element.ownerDocument.defaultView!;
    const getter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.get;
    const value: unknown = getter?.call(element);
    if (typeof value !== 'string') return undefined;
    return shorten(value, maxCharacters);
  }

  function ariaLabelReferenceText(element: Element): string {
    const root = element.getRootNode() as Document | ShadowRoot;
    const references = element.getAttribute('aria-labelledby') ?? '';
    const texts: string[] = [];
    let inspected = 0;
    for (const match of references.matchAll(/\S+/gu)) {
      if (inspected++ >= maxAssociatedLabels) break;
      const id = match[0];
      const label =
        (typeof root.getElementById === 'function' ? root.getElementById(id) : null) ??
        element.ownerDocument.getElementById(id);
      if (label && label !== element && !label.contains(element)) {
        texts.push(label.textContent ?? '');
      }
    }
    return texts.join(' ');
  }

  function formLabelText(label: Element, element: Element): string {
    const questionSelector = ruleFor(element)?.questionSelector;
    const question = questionSelector ? label.querySelector(questionSelector) : null;
    if (question && !question.contains(element) && question.textContent?.trim())
      return question.textContent.trim();
    return labelTextWithoutControls(label);
  }

  function labelTextWithoutControls(label: Element): string {
    const clone = label.cloneNode(true) as Element;
    clone
      .querySelectorAll('input, textarea, select, [contenteditable], [role="textbox"]')
      .forEach((field) => field.remove());
    return clone.textContent ?? '';
  }

  function labelFor(element: Element): string {
    const aria = element.getAttribute('aria-label');
    if (aria) return aria;
    const referencedLabel = ariaLabelReferenceText(element);
    if (referencedLabel.trim()) return referencedLabel;
    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      const label = element.labels?.[0];
      const text = label ? formLabelText(label, element) : '';
      if (text.trim()) return text;
    }
    const title = element.getAttribute('title');
    if (title) return title;
    if (isTextEntry(element))
      return element.getAttribute('placeholder') ?? element.getAttribute('name') ?? '';
    if (isInput(element)) return element.value || element.getAttribute('alt') || '';
    return element.textContent ?? '';
  }

  function fieldValue(
    element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): string | boolean {
    return isInput(element) && ['checkbox', 'radio'].includes(element.type)
      ? element.checked
      : element.value;
  }

  /**
   * What a text control holds right now, for the model's next step: its live value (the property, not
   * the attribute) for an ordinary field, and only whether it is filled for one that is withheld (a
   * password, a card, a code, a date of birth, or a value that is itself a card or an identity number).
   * A withheld field that has text reads as "filled, value hidden", never as empty.
   */
  function valueReport(
    element: Element,
    maxCharacters: number,
  ): { value?: string; state?: 'filled, value hidden' | 'empty' } | null {
    if (!(isInput(element) || isTextArea(element) || isSelect(element))) return null;
    if (
      isInput(element) &&
      ['submit', 'button', 'reset', 'image', 'file', 'hidden', 'checkbox', 'radio'].includes(
        element.type,
      )
    )
      return null;
    const view = element.ownerDocument.defaultView;
    const getter = view
      ? Object.getOwnPropertyDescriptor(
          isInput(element)
            ? view.HTMLInputElement.prototype
            : isTextArea(element)
              ? view.HTMLTextAreaElement.prototype
              : view.HTMLSelectElement.prototype,
          'value',
        )?.get
      : undefined;
    const raw = String(getter ? getter.call(element) : element.value);
    if (isSensitiveField(element) || valueLooksProtected(raw))
      return { state: raw.length > 0 ? 'filled, value hidden' : 'empty' };
    return { value: shorten(raw, maxCharacters) };
  }

  function controlState(element: Element) {
    const stateNames = [
      'checked',
      'selected',
      'expanded',
      'pressed',
      'disabled',
      'required',
      'readonly',
    ] as const;
    const state: Partial<Record<(typeof stateNames)[number], boolean | 'mixed'>> & {
      selectionCommitted?: boolean;
    } = {};
    if (isInput(element) && ['checkbox', 'radio'].includes(element.type)) {
      state.checked = element.indeterminate ? 'mixed' : element.checked;
    }
    if (element.matches(':disabled')) state.disabled = true;
    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      if (element.required) state.required = true;
      if ('readOnly' in element && element.readOnly) state.readonly = true;
    }
    for (const name of stateNames) {
      const value = element.getAttribute(`aria-${name}`);
      if (
        state[name] === undefined &&
        (value === 'true' || value === 'false' || (name === 'checked' && value === 'mixed'))
      ) {
        state[name] = value === 'mixed' ? 'mixed' : value === 'true';
      }
    }
    const committed = selectionCommitted(element);
    if (committed !== undefined) state.selectionCommitted = committed;
    return state;
  }

  function signatureFor(element: Element, maxLabelCharacters: number): string {
    const originalLabel =
      element.getAttribute('aria-label') ||
      element.getAttribute('title') ||
      element.textContent ||
      (element.localName === 'input' &&
      /^(submit|button|image)$/i.test(element.getAttribute('type') || '')
        ? element.getAttribute('value') || element.getAttribute('alt') || ''
        : '');
    const clean = (text: string): string =>
      text.replace(/\s+/g, ' ').trim().slice(0, maxLabelCharacters);
    const original = clean(originalLabel);
    const named = clean(labelFor(element));
    // What the control shows is kept apart from what it is named for assistive technology: an
    // aria-label or a title takes the place of the words on a button, so a "Pay now" button can be
    // named "Close". The shown words are an extra part, added only when they are not already there,
    // and every check that reads a label reads all of them.
    const shown = clean(
      isInput(element)
        ? /^(submit|button|image|reset)$/i.test(element.getAttribute('type') || '')
          ? element.getAttribute('value') || element.getAttribute('alt') || ''
          : ''
        : (element.textContent ?? ''),
    );
    const parts = [
      element.localName,
      element.getAttribute('role') || '',
      element.getAttribute('type') || '',
      element.getAttribute('name') || '',
      original,
      named,
    ];
    if (shown && shown !== original && shown !== named) parts.push(shown);
    return parts.join('|');
  }

  return {
    labelFor,
    isEditableText,
    fieldValue,
    controlState,
    signatureFor,
    isAutocomplete,
    autocompleteScopes,
    autocompleteOptions,
    isAutocompleteOption,
    autocompleteEmpty,
    selectionCommitted,
    selectedLabel,
    isSensitiveField,
    isProtectedToType,
    valueLooksProtected,
    valueReport,
    shorten,
    textCuts,
    /** The label words above other than the English ones, for the reader that cannot use this one. */
    labelPatterns: {
      latin: [latinLabelPhrases.source, latinPrivatePhrases.source],
      script: [scriptLabelPhrases.source, scriptPrivatePhrases.source],
      loneParola: loneParola.source,
      postalPin: {
        pair: postalPin.pair.source,
        secret: postalPin.secret.source,
        place: postalPin.place.source,
      },
    },
  };
}

/** The same for text that reaches the worker whole and is cut there. */
export const { shorten: shortenPageText, textCuts: pageTextCuts } = createDomElementReader();
