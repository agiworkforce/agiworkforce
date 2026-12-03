import { describe, expect, it } from 'vitest';

import {
  answerUiControls,
  evaluateAnswerUiExpression,
  formatAnswerUiMoney,
  formatAnswerUiNumber,
  formatAnswerUiSliderValue,
  parseAnswerUiExpression,
  renderAnswerUiTemplate,
  roundAnswerUiNumber,
  type AnswerUiCardBody,
  type AnswerUiSliderBlock,
} from '../answer-ui';

function evaluate(source: string, refs: Record<string, number> = {}): number | null {
  const expression = parseAnswerUiExpression(source);
  if (!expression) throw new Error(`did not parse: ${source}`);
  return evaluateAnswerUiExpression(expression, (id) => refs[id] ?? null);
}

describe('answer UI formula powers', () => {
  it('binds ^ tighter than * and /', () => {
    expect(evaluate('2 * 3 ^ 2')).toBe(18);
    expect(evaluate('2 ^ 3 * 2')).toBe(16);
    expect(evaluate('81 / 3 ^ 2')).toBe(9);
    expect(evaluate('(2 * 3) ^ 2')).toBe(36);
  });

  it('is right-associative', () => {
    expect(evaluate('2 ^ 3 ^ 2')).toBe(512);
    expect(evaluate('(2 ^ 3) ^ 2')).toBe(64);
  });

  it('reads a leading minus as applying after the power, and allows a negative exponent', () => {
    expect(evaluate('-2 ^ 2')).toBe(-4);
    expect(evaluate('(-2) ^ 2')).toBe(4);
    expect(evaluate('2 ^ -1')).toBe(0.5);
    expect(evaluate('2 ^ -(1 + 1)')).toBe(0.25);
    expect(evaluate('--2 ^ 2')).toBe(4);
  });

  it('returns no value rather than Infinity or NaN', () => {
    expect(evaluate('10 ^ 400')).toBeNull();
    expect(evaluate('0 ^ -1')).toBeNull();
    expect(evaluate('(-8) ^ (1 / 3)')).toBeNull();
    expect(evaluate('x ^ 2')).toBeNull();
  });

  it('rejects malformed powers and anything that is not the grammar', () => {
    for (const source of ['2 ^', '^ 2', '2 ^^ 2', '2 ** 2', 'pow(2, 2)', 'Math.pow(2,2)']) {
      expect(parseAnswerUiExpression(source)).toBeNull();
    }
  });

  it('computes compound growth with the rate and the term as inputs', () => {
    const balance = evaluate('principal * (1 + rate / 100 / 12) ^ (12 * years)', {
      principal: 5000,
      rate: 6,
      years: 10,
    });
    expect(formatAnswerUiMoney(balance!)).toBe('9,096.98');
  });
});

describe('answer UI number display', () => {
  it('rounds half away from zero on the decimal a person sees', () => {
    expect(roundAnswerUiNumber(1.005)).toBe(1.01);
    expect(roundAnswerUiNumber(25484.91835)).toBe(25484.92);
    expect(roundAnswerUiNumber(-1.005)).toBe(-1.01);
    expect(roundAnswerUiNumber(1e-7)).toBe(0);
    expect(roundAnswerUiNumber(1.5e21)).toBe(1.5e21);
    expect(formatAnswerUiNumber(1.005)).toBe('1.01');
  });

  it('keeps two decimals on money that has cents and none on whole amounts', () => {
    expect(formatAnswerUiMoney(5000.5)).toBe('5,000.50');
    expect(formatAnswerUiMoney(5000)).toBe('5,000');
    expect(formatAnswerUiMoney(4999.999)).toBe('5,000');
  });

  it('formats a computed slot after a currency sign as money', () => {
    const body: AnswerUiCardBody = {
      blocks: [
        {
          type: 'slider',
          id: 'rent',
          label: 'Rent',
          min: 0,
          max: 10000,
          step: 0.5,
          value: 5000.5,
          unit: '$',
          unitPosition: 'prefix',
        },
      ],
    };
    const controls = answerUiControls(body);
    const values = { rent: 5000.5 };
    expect(renderAnswerUiTemplate('Total ${= rent}', controls, values)).toBe('Total $5,000.50');
    expect(renderAnswerUiTemplate('Total €{= rent * 2}', controls, values)).toBe('Total €10,001');
    expect(renderAnswerUiTemplate('Share {= rent / 3}%', controls, values)).toBe('Share 1,666.83%');
    expect(formatAnswerUiSliderValue(controls.get('rent') as AnswerUiSliderBlock, 5000.5)).toBe(
      '$5,000.50',
    );
  });
});
