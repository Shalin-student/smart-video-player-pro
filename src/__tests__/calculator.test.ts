import { describe, expect, it } from 'vitest';
import { evaluateMathExpression } from '../lib/pauseCanvas';

describe('calculator', () => {
  it.each([
    ['2+3×4', '14'],
    ['(2+3)×4', '20'],
    ['2^3^2', '512'],
    ['-5+8', '3'],
    ['0.1+0.2', '0.3'],
    ['22÷7', '3.1428571429'],
    ['.5×8', '4'],
    ['5.+2', '7'],
    ['', '0'],
  ])('%s = %s', (sum, result) => expect(evaluateMathExpression(sum)).toBe(result));

  it.each([
    ['50%', '0.5'],
    ['200+10%', '220'],
    ['200-10%', '180'],
    ['200×15%', '30'],
    ['5+200×15%', '35'],
    ['17%5', '2'],
    ['(100+20)%', '1.2'],
  ])('percent like on a pocket calculator: %s = %s', (sum, result) => expect(evaluateMathExpression(sum)).toBe(result));

  it.each(['5÷0', '5+', '(', '1.2.3', 'alert(1)', '2**3'])('says that %s is not a sum', (sum) => expect(evaluateMathExpression(sum)).toBe('Error'));
});
