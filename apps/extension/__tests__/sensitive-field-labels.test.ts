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
  ['hi', ['पासवर्ड', 'कार्ड नंबर'], ['जन्म तिथि', 'गुप्त वाक्यांश']],
  [
    'it',
    ['Codice di sicurezza', 'Numero della carta', 'Codice fiscale'],
    ['Frase di recupero', 'Data di nascita'],
  ],
  ['ja', ['パスワード', 'ﾊﾟｽﾜｰﾄﾞ', 'カード番号', '暗証番号'], ['リカバリーフレーズ', '生年月日']],
  ['ko', ['비밀번호', '카드 번호', '주민등록번호'], ['복구 문구', '생년월일']],
  [
    'pt',
    ['Senha', 'Número do cartão', 'Código de segurança'],
    ['Frase de recuperação', 'Data de nascimento'],
  ],
  ['ru', ['Пароль', 'Номер карты', 'ИНН'], ['Секретная фраза', 'Дата рождения']],
  ['zh', ['密码', '密碼', '银行卡', '身份证号'], ['助记词', '恢复短语', '出生日期']],
  ['ar', ['كلمة المرور', 'رقم البطاقة', 'كَلِمَةُ السِّرّ'], ['عبارة الاسترداد', 'تاريخ الميلاد']],
  ['nl', ['Wachtwoord', 'Rekeningnummer'], ['Herstelzin', 'Geboortedatum']],
  ['pl', ['Hasło', 'Numer karty', 'Dowód osobisty'], ['Fraza odzyskiwania', 'Data urodzenia']],
  ['tr', ['Şifreniz', 'Kart numarası', 'Güvenlik kodu'], ['Kurtarma ifadesi', 'Doğum tarihi']],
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
