/**
 * Labels of private fields in every language the extension ships (EXT-FIELD-VALUE-LEAKS-SECRET-01), read
 * the same way by the page's own reader and by the reader used when no content script answers.
 *
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDomElementReader } from '../src/features/content/elementReader';
import { readTabObservationByScript } from '../src/features/side-panel/pageObservation';
import { packagedManifest } from './fixtures/packaged-manifest';

const VALUE = 'ripple cousin talent';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function field(label: string): HTMLInputElement {
  document.body.innerHTML = '<label for="f"></label><input id="f">';
  document.querySelector('label')!.textContent = label;
  const input = document.querySelector('input')!;
  input.value = VALUE;
  return input;
}

async function readWithoutContentScript(): Promise<string> {
  vi.stubGlobal('chrome', {
    runtime: { getManifest: packagedManifest },
    scripting: {
      executeScript: async (call: { func: (...values: unknown[]) => unknown; args: unknown[] }) => {
        // Chrome copies the arguments and runs the function's own text, so neither may lean on this file.
        // llm-guardrail-allow: executes repository-owned browser code inside this isolated test.
        const func = new Function(`return (${call.func.toString()})`)() as typeof call.func;
        const args = JSON.parse(JSON.stringify(call.args)) as unknown[];
        return [{ documentId: 'doc-1', result: func(...args) }];
      },
    },
  });
  return (await readTabObservationByScript(7, location.href, 'doc-1')).text;
}

// A field AGI never types into, as with its English words, then one that is only never read.
const LABELS: ReadonlyArray<readonly [string, readonly string[], readonly string[]]> = [
  [
    'de',
    ['Passwort', 'Kartenprüfnummer', 'Kontonummer', 'Führerschein-Nr.'],
    ['Geburtsdatum', 'Wiederherstellungsphrase'],
  ],
  [
    'es',
    ['Contraseña', 'Número de tarjeta', 'Código de verificación'],
    ['Frase de recuperación', 'Frase semilla', 'Fecha de nacimiento'],
  ],
  [
    'fr',
    ['Mot de passe', 'Clé privée', 'Numéro de sécurité sociale'],
    ['Phrase de récupération', 'Réponse secrète'],
  ],
  ['hi', ['पासवर्ड', 'कार्ड नंबर', 'एटीएम पिन कोड'], ['जन्म तिथि', 'गुप्त वाक्यांश']],
  [
    'it',
    ['Codice di sicurezza', 'Numero della carta', 'Codice fiscale'],
    ['Frase di recupero', 'Data di nascita'],
  ],
  ['ja', ['パスワード', 'ﾊﾟｽﾜｰﾄﾞ', 'カード番号', '暗証番号'], ['リカバリーフレーズ', '生年月日']],
  ['ko', ['여권 번호', '비밀번호', '카드 번호', '주민등록번호'], ['복구 문구', '생년월일']],
  [
    'pt',
    ['Senha', 'Número do cartão', 'Código de segurança'],
    ['Frase de recuperação', 'Data de nascimento'],
  ],
  [
    'ru',
    ['Пароль', 'Номер карты', 'ИНН', 'Номер банковского счёта', 'Расчётный счет'],
    ['Секретная фраза', 'Дата рождения', 'Номер счета'],
  ],
  ['zh', ['密码', '密碼', '银行卡', '身份证号'], ['助记词', '恢复短语', '出生日期']],
  ['ar', ['كلمة المرور', 'رقم البطاقة', 'كَلِمَةُ السِّرّ'], ['عبارة الاسترداد', 'تاريخ الميلاد']],
  [
    'nl',
    ['Wachtwoord', 'Rekeningnummer', 'Pincode van je bankpas (inloggen)'],
    ['Herstelzin', 'Geboortedatum'],
  ],
  ['pl', ['Hasło', 'Numer karty', 'Dowód osobisty'], ['Fraza odzyskiwania', 'Data urodzenia']],
  [
    'tr',
    [
      'Şifreniz',
      'Parola',
      'Parola (tekrar)',
      'Kullanıcı parolası',
      'Kart numarası',
      'Güvenlik kodu',
    ],
    ['Kurtarma ifadesi', 'Doğum tarihi'],
  ],
  ['vi', ['Mật khẩu', 'Số thẻ', 'Mã xác minh'], ['Cụm từ khôi phục', 'Ngày sinh']],
  ['id', ['Kata sandi', 'Nomor kartu'], ['Frasa pemulihan', 'Tanggal lahir']],
];

describe.each(LABELS)('private fields labelled in %s', (_locale, neverTyped, neverRead) => {
  it.each([...neverTyped, ...neverRead])('%s: says only that it is filled', async (label) => {
    const input = field(label);
    const reader = createDomElementReader();
    expect(reader.valueReport(input, 120)).toEqual({ state: 'filled, value hidden' });
    expect(reader.isProtectedToType(input)).toBe(neverTyped.includes(label));
    const read = await readWithoutContentScript();
    expect(read).toContain('filled, value hidden');
    expect(read).not.toContain(VALUE);
  });
});

describe('ordinary fields', () => {
  it.each([
    'Palabras clave',
    'Fecha de vencimiento',
    'Código postal',
    'Mot-clé',
    'Numéro de commande',
    'Parola da cercare',
    'Parola chiave',
    'Hasło reklamowe',
    'Номер счета на оплату',
    '참여권한',
    '대여권한',
    'Pincode',
    'Delivery pincode',
    'Delivery PIN code',
    'पिन कोड',
    'Data de vencimento da tarefa',
    'Liczba dni',
    'Fälligkeitsdatum',
    'Schlüsselwörter',
    'Zoekwoord',
    'Anahtar kelime',
    'Kata kunci',
    'Từ khóa',
    'Длинный комментарий',
    'Ключевые слова',
    'الكلمة المفتاحية',
    'تاريخ الانتهاء',
    'कीवर्ड',
    'キーワード',
    '키워드',
    '암호화폐',
    '账号名称',
    '关键词',
    'Nombre',
    'Nickname',
    'So the team can reply',
  ])('%s is still read', async (label) => {
    const input = field(label);
    expect(createDomElementReader().valueReport(input, 120)).toEqual({ value: VALUE });
    expect(await readWithoutContentScript()).toContain(VALUE);
  });
});

describe('a PIN code, which is a postal code in India', () => {
  const read = async (html: string, lang = 'en') => {
    document.documentElement.lang = lang;
    document.body.innerHTML = html;
    const input = document.querySelector<HTMLInputElement>('[data-it]')!;
    input.value = '560001';
    const reader = createDomElementReader();
    const report = reader.valueReport(input, 120) ?? {};
    const typed = !reader.isProtectedToType(input);
    const fallback = await readWithoutContentScript();
    document.documentElement.removeAttribute('lang');
    expect(fallback.includes('560001')).toBe('value' in report);
    expect(typed).toBe('value' in report);
    return 'value' in report ? 'ordinary' : 'private';
  };

  it.each([
    ['its name', '<input data-it name="shippingPincode">'],
    ['its name and a label of two words', '<label>Pin Code<input data-it name="pincode"></label>'],
    ['its autocomplete', '<input data-it name="pin_code" autocomplete="shipping postal-code">'],
    [
      'the address it stands in',
      '<form><input name="city"><label>PIN Code<input data-it name="pin_code"></label></form>',
    ],
  ])('is ordinary by %s', async (_what, html) => {
    expect(await read(html)).toBe('ordinary');
  });

  it.each([
    ['is a password field', '<input data-it type="password" name="pincode">'],
    ['speaks of a card', '<label>Card pincode<input data-it name="pincode"></label>'],
    ['speaks of a sign-in', '<input data-it name="login_pincode">'],
    ['says no more than PIN', '<label>PIN<input data-it name="x"></label>'],
    ['has nothing of an address near it', '<label>PIN code<input data-it name="x"></label>'],
  ])('is private when the field %s', async (_what, html) => {
    expect(await read(html)).toBe('private');
  });

  it('is private on a Dutch page, where it is the number of a bank card', async () => {
    expect(await read('<label>Pincode<input data-it></label>', 'nl-NL')).toBe('private');
  });
});

it('reads an Italian field that is named for a word', () => {
  document.documentElement.lang = 'it';
  const input = field('Parola');
  expect(createDomElementReader().valueReport(input, 120)).toEqual({ value: VALUE });
  document.documentElement.removeAttribute('lang');
});
