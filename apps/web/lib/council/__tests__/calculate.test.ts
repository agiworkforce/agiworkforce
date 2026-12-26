import { describe, expect, it } from 'vitest';

import { calculate, checkSum, readStatedNumbers } from '../calculate';

describe('calculate', () => {
  it.each([
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['2 ^ 3 ^ 2', 512],
    ['-2 ^ 2', -4],
    ['1,250 * 12', 15000],
    ['$49.99 * 3', 149.97],
    ['12% * 250', 30],
    ['1000 * (1 + 5%) ^ 10', 1628.894626777442],
    ['round(10 / 3, 2)', 3.33],
    ['max(1, 2, 3) + min(4, 5)', 7],
    ['sqrt(2) ** 2', 2.0000000000000004],
    ['sum(120,340,560)', 1020],
    ['max(1,250)', 250],
    ['sqrt(2,500)', 50],
    ['round(1,250 * 12, 2)', 15000],
    ['1,250 * max(2, 3)', 3750],
    ['1.5e3 / 2', 750],
    ['6 × 7 − 2 ÷ 2', 41],
  ])('works out %s', (expression, expected) => {
    expect(calculate(expression)).toBeCloseTo(expected, 9);
  });

  it.each([
    '',
    '2 +',
    'process.exit(1)',
    'constructor',
    'a = 1',
    '1 / 0',
    '((((',
    'sqrt(',
    'sqrt(1, 2)',
    '2 3',
    '('.repeat(200) + '1' + ')'.repeat(200),
    '1'.repeat(600),
  ])('refuses %s', (expression) => {
    expect(calculate(expression)).toBeNull();
  });
});

describe('checkSum', () => {
  it('accepts a figure rounded the way it is written', () => {
    expect(checkSum('10 / 3', '3.33').result).toBe('passed');
    expect(checkSum('10 / 3', '3.3').result).toBe('passed');
    expect(checkSum('1240000 * 2.6', '3.2 million').result).toBe('passed');
    expect(checkSum('45 / 360', '12.5%').result).toBe('passed');
    expect(checkSum('45 / 360 * 100', '12.5%').result).toBe('passed');
  });

  it('refuses a figure that is off by more than its last digit', () => {
    expect(checkSum('10 / 3', '3.34')).toEqual({ result: 'failed', value: 10 / 3 });
    expect(checkSum('1250 * 12', '$15,500').result).toBe('failed');
    expect(checkSum('45 / 360', '14%').result).toBe('failed');
  });

  it('says nothing about what it cannot work out', () => {
    expect(checkSum('revenue - cost', '40').result).toBe('not_checked');
    expect(checkSum('2 + 2', 'about four').result).toBe('not_checked');
  });

  it('accepts a right figure however the person’s language writes it', () => {
    for (const [expression, stated] of [
      ['1250 * 12 * 1.05', '15.750 €'],
      ['1250 * 12', '15 000'],
      ['1250 * 12', '15\u202f000 €'],
      ['1250 * 12', "15'000"],
      ['1250 * 12', '15.000,00 €'],
      ['1 / 8', '0,125'],
      ['3 * 4', '12 m'],
      ['5 * 5', '25 t'],
      ['5 * 5', '25 kg'],
      ['100 - 105', '−5'],
      ['100 - 105', '($5)'],
      ['100 - 105', '-$5'],
      ['1.5 * 2', '3 million'],
      ['1.5 * 2 * 10^6', '3 million'],
      ['1.5 * 2 * 10^6', '3M'],
      ['1.2 * 10^6', '1.2e6'],
      ['1.2 * 10^6', '1.2 × 10^6'],
      ['1 / 8', '12,5 %'],
    ] as const) {
      expect([stated, checkSum(expression, stated).result]).toEqual([stated, 'passed']);
    }
  });

  it('still finds a wrong figure in any of those ways of writing it', () => {
    for (const stated of ['15.850 €', '15 750,50', '1.575 €', '157.5k', '17 thousand']) {
      expect([stated, checkSum('1250 * 12 * 1.05', stated).result]).toEqual([stated, 'failed']);
    }
  });

  it('never calls a figure wrong that it could only half read', () => {
    for (const stated of ['12 to 14', '$3.2M/yr', '5 apples and 3 pears', '1 2 3', '3 h 20 min']) {
      expect([stated, checkSum('2 + 2', stated).result]).toEqual([stated, 'not_checked']);
    }
  });

  it('reads figures with currency, groups and units', () => {
    expect(readStatedNumbers('$1,240.50').readings).toEqual([{ value: 1240.5, tolerance: 0.005 }]);
    expect(readStatedNumbers('≈ 3.2 million').readings[0]?.value).toBeCloseTo(3_200_000);
    expect(readStatedNumbers('none').readings).toEqual([]);
  });

  it.each([
    ['47 / 300', '15.7 percent'],
    ['47 / 300', '15.7 per cent'],
    ['47 / 300', '15,7 Prozent'],
    ['47 / 300', '15,7 pour cent'],
    ['47 / 300', '15,7 por ciento'],
    ['47 / 300', '15,7 per cento'],
    ['47 / 300', '15,7 por cento'],
    ['47 / 300', '15,7 процента'],
    ['47 / 300', '15.7パーセント'],
    ['47 / 300', '15.7퍼센트'],
    ['47 / 300', '15.7 प्रतिशत'],
    ['47 / 300', '15.7 في المئة'],
    ['47 / 300', '15.7٪'],
    ['1200 * 1000', '120万'],
    ['1200 * 1000', '120万円'],
    ['1200 * 1000', '120万美元'],
    ['3 * 10^8', '3億'],
    ['3 * 10^8', '3亿'],
    ['5 * 10^7', '5千万'],
    ['5 * 10^7', '5천만'],
    ['5 * 10^7', '5천만 원'],
    ['3 * 10^8', '3억'],
    ['2 * 10^12', '2万亿'],
    ['300000', '₹3 lakh'],
    ['25000000', '2.5 crore'],
    ['300000', '3 लाख'],
    ['25000000', '2.5 करोड़'],
    ['5000', '5 हज़ार'],
    ['1500000', '1,5 Millionen'],
    ['3 * 10^9', '3 Milliarden'],
    ['3 * 10^12', '3 Billionen'],
    ['5000', '5 Tsd.'],
    ['1500000', '1,5 millones'],
    ['1500000', '1,5 milhões'],
    ['3 * 10^9', '3 bilhões'],
    ['3 * 10^9', '3 milliards'],
    ['3 * 10^9', '3 Md€'],
    ['1500000', '1,5 milioni'],
    ['3 * 10^9', '3 miliardi'],
    ['1500000', '1,5 млн'],
    ['3 * 10^9', '3 миллиарда'],
    ['5000', '5 тыс.'],
    ['1500000', '1.5 مليون'],
    ['3 * 10^9', '3 مليار'],
  ])('reads %s stated as %s, and finds the same words wrong', (expression, stated) => {
    expect(checkSum(expression, stated).result).toBe('passed');
    expect(checkSum(`${expression} * 1.7`, stated).result).not.toBe('passed');
  });

  it('finds a wrong figure before a word it knows', () => {
    for (const [expression, stated] of [
      ['47 / 300', '16.7 percent'],
      ['1200 * 1000', '130万'],
      ['1500000', '1,6 Millionen'],
      ['3 * 10^9', '3.1 billion'],
      ['3 * 10^6', '$3.2M'],
      ['1250 * 12', '15,500 dollars'],
    ] as const) {
      expect([stated, checkSum(expression, stated).result]).toEqual([stated, 'failed']);
    }
  });

  it('calls no figure wrong whose unit it does not know', () => {
    for (const [expression, stated] of [
      ['90', '1.5 hours'],
      ['2 * 1000', '2 km'],
      ['5', '5000 m'],
      ['0.0035 * 100', '35 bps'],
      ['3 * 10^12', '3 billones'],
    ] as const) {
      expect([stated, checkSum(expression, stated).result]).toEqual([stated, 'not_checked']);
    }
    expect(checkSum('3 / 2', '1.5 hours').result).toBe('passed');
  });

  it('does not decide what a billion is in the language of the person', () => {
    expect(checkSum('3 * 10^9', '3 billion').result).toBe('passed');
    expect(checkSum('10^12', '1 Billion').result).toBe('not_checked');
    expect(checkSum('10^18', '1 trillion').result).toBe('not_checked');
    expect(checkSum('5000', '5 mil').result).toBe('passed');
    expect(checkSum('5 * 10^6', '$5 mil').result).toBe('not_checked');
  });

  it('lets a figure be as far off as it is said to be rounded', () => {
    for (const stated of [
      'roughly $50,000',
      'about 50,000',
      'ca. 50.000 €',
      'environ 50 000 €',
      'etwa 50.000 €',
      'rund 50 Tausend',
      '約5万',
      '약 5만',
      'около 50 тыс.',
      'aproximadamente 50.000',
      'cerca de 50.000',
      'लगभग 50,000',
      'حوالي 50,000',
      '~50k',
    ]) {
      expect([stated, checkSum('49875', stated).result]).toEqual([stated, 'passed']);
      expect([stated, checkSum('56000', stated).result]).toEqual([stated, 'failed']);
    }
    expect(checkSum('49875', '$50,000').result).toBe('failed');
    expect(checkSum('49875', '= $50,000').result).toBe('failed');
    expect(checkSum('3.44', 'about 3.50').result).toBe('failed');
  });

  it('reads a comma in a function as the sum allows', () => {
    expect(checkSum('sum(120,340,560)', '1,020').result).toBe('passed');
    expect(checkSum('sum(120,340,560)', '1,030').result).toBe('failed');
    expect(checkSum('round(1,250 * 12, 2)', '15,500')).toEqual({ result: 'failed', value: 15000 });
    expect(checkSum('sum(1,250, 300)', '1,550').result).toBe('passed');
    // Either 551 or 1,550, so another figure is not known to be wrong.
    expect(checkSum('sum(1,250, 300)', '1,560').result).toBe('not_checked');
  });

  describe('knows the ways a right figure is written', () => {
    const bill = '(12000 - 15000) / 15000';

    it.each([
      ['The new contract cuts the bill by 20%', bill, '20%'],
      ['The bill falls by 3,000', '12000 - 15000', '3,000'],
      ['The bill is 20% lower', bill, '20% lower'],
      ['A saving of $3,000 a year', '12000 - 15000', '$3,000'],
      ['Mortality fell by 2.1 percentage points', '6.3 - 8.4', '2.1'],
      ['The quarter closed with a loss of $1.5M', '10.5 * 10^6 - 12 * 10^6', '$1.5M'],
      ['The difference is 3,000', '12000 - 15000', '3,000'],
      ['It avoids 3,000 in fees', '12000 - 15000', '3,000'],
    ])('a decrease without its sign: %s', (claim, expression, stated) => {
      expect(checkSum(expression, stated, claim).result).toBe('passed');
    });

    it.each([
      ['The bill rises by 20%', bill, '20%'],
      ['The bill goes up by about $3,000', '12000 - 15000', '$3,000'],
      ['An increase of 3,000', '12000 - 15000', '3,000'],
      ['That is a 20% increase', bill, '20%'],
      ['Year-on-year growth', bill, '20%'],
    ])('and finds the wrong sign of an increase: %s', (claim, expression, stated) => {
      expect(checkSum(expression, stated, claim).result).toBe('failed');
    });

    it.each([
      ['', bill, '20%'],
      ['Change in the bill', '12000 - 15000', '3,000'],
      ['Die Rechnung sinkt um 20 %', bill, '20 %'],
      ['Costs fall while revenue rises by 20%', bill, '20%'],
      ['The rise in rates trims the value by 20%', bill, '20%'],
      // A cost in brackets, and a saving worked out as old less new.
      ['Hosting', '1250 * 12', '($15,000)'],
      ['The bill changes by -20%', '(15000 - 12000) / 15000', '-20%'],
    ])('says nothing of a sign it cannot tell: %s', (claim, expression, stated) => {
      expect(checkSum(expression, stated, claim).result).toBe('not_checked');
    });

    it.each([
      ['1200 + 300', '$1.5 billion'],
      ['1200 + 300', '$1.5B'],
      ['1200 + 300', '$1,500,000,000'],
      ['0.8 * 1500', '1.2 million'],
      ['0.8 * 1500', '1,200,000'],
      ['850 + 450', '1.3 Mrd. €'],
      ['850 + 450', '1,3 milliard'],
      ['1200 + 300', '15億円'],
      ['1200 + 300', '0.15億円'],
      ['150 + 50', '₹2 crore'],
      ['1200 - 2700', '$1.5 billion'],
      ['4.5 * 3', '1.35 × 10^10'],
    ])('says nothing of thousands or millions left out of a sum: %s, %s', (expression, stated) => {
      expect(checkSum(expression, stated).result).toBe('not_checked');
    });

    it.each([
      ['1200 + 300', '$15 billion'],
      ['1200 + 300', '$1.6 billion'],
      ['1200 + 300', '$150 million'],
      ['1200 + 300', '15,000,000'],
      ['0.8 * 1500', '12 million'],
      ['0.8 * 1500', '1.4 million'],
      ['1250 * 12', '150,000'],
      ['1250 * 12', '1,500'],
      ['1250 * 12', '0'],
      ['2 / 100', '20%'],
      [bill, '25%'],
      ['12000 - 15000', '300'],
      ['12000 - 15000', '30,000'],
    ])('still finds a figure that is too large or too small: %s, %s', (expression, stated) => {
      expect(checkSum(expression, stated, 'The bill falls').result).toBe('failed');
    });

    it('says nothing of a dose that its sentence gives in a larger unit', () => {
      expect(checkSum('80 * 5', '0.4', 'That is 0.4 g a day').result).toBe('not_checked');
      expect(checkSum('80 * 5', '4000', 'That is 4000 mg a day').result).toBe('failed');
      expect(checkSum('80 * 5', '4', 'That is 4 g a day').result).toBe('failed');
    });

    it('reads what stands around the figure in its sentence', () => {
      for (const [claim, expression, stated] of [
        ['It costs roughly $50,000 a year', '49875', '$50,000'],
        ['It costs roughly $50,000 a year', '49875', '50,000'],
        ['費用は約5万円', '49875', '5'],
        ['Revenue reaches $1.5 billion', '1.5 * 10^9', '1.5'],
        ['Der Umsatz erreicht 1,5 Mio. €', '1500 * 1000', '1,5'],
        ['The share is 12.5 percent', '45 / 360', '12.5'],
        ['The share is 12.5% of all', '45 / 360', '12.5'],
      ] as const) {
        expect([claim, checkSum(expression, stated, claim).result]).toEqual([claim, 'passed']);
      }
      for (const [claim, expression, stated] of [
        ['It costs $50,000 a year', '49875', '$50,000'],
        ['It costs $15,500 a year', '1250 * 12', '$15,500'],
        ['It costs roughly $50,000 a year', '56000', '$50,000'],
        ['Revenue reaches $1.6 billion', '1.5 * 10^9', '1.6'],
        ['The share is 14 percent', '45 / 360', '14'],
        ['It has 15 million users, 5 in Rome', '4', '5'],
      ] as const) {
        expect([claim, checkSum(expression, stated, claim).result]).toEqual([claim, 'failed']);
      }
    });

    it('says nothing of a change stated beside its ratio, or a count made whole', () => {
      expect(checkSum('18000 / 15000', '20%').result).toBe('not_checked');
      expect(checkSum('12000 / 15000', '20%').result).toBe('not_checked');
      expect(checkSum('18000 / 15000 * 100', '20%').result).toBe('not_checked');
      expect(checkSum('18000 / 15000', '30%').result).toBe('failed');
      // 130 people need four buses of forty, and a sample of 62.2 is one of 63.
      expect(checkSum('130 / 40', '4').result).toBe('not_checked');
      expect(checkSum('62.2', '63').result).toBe('not_checked');
      expect(checkSum('130 / 40', '5').result).toBe('failed');
      expect(checkSum('130 / 4', '32.0').result).toBe('failed');
    });
  });
});
