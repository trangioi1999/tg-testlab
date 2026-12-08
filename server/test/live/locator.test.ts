import { describe, expect, it } from 'vitest';
import { actionToCode, generateLocator, type ElementInfo } from '../../src/live/locator.js';
import { normalizeApiPath } from '../../src/live/network.js';

const el = (x: Partial<ElementInfo>): ElementInfo => ({ tag: 'div', css: 'div.x', ...x });

describe('generateLocator priority', () => {
  it('data-testid first', () => {
    expect(generateLocator(el({ testId: 'order-row', role: 'row', name: 'PO-1' }))).toEqual({ code: "getByTestId('order-row')", fragile: false });
  });
  it('role + accessible name', () => {
    expect(generateLocator(el({ tag: 'button', role: 'button', name: 'Tìm kiếm' }))).toEqual({ code: "getByRole('button', { name: 'Tìm kiếm' })", fragile: false });
  });
  it('label for inputs', () => {
    expect(generateLocator(el({ tag: 'input', role: 'textbox', label: 'Mã lệnh' })).code).toBe("getByLabel('Mã lệnh')");
  });
  it('placeholder', () => {
    expect(generateLocator(el({ tag: 'input', placeholder: 'Nhập mã' })).code).toBe("getByPlaceholder('Nhập mã')");
  });
  it('formcontrolname', () => {
    expect(generateLocator(el({ tag: 'input', formControlName: 'amount' })).code).toBe(`locator('[formcontrolname="amount"]')`);
  });
  it('short visible text', () => {
    expect(generateLocator(el({ tag: 'span', text: 'Chi tiết' })).code).toBe("getByText('Chi tiết', { exact: true })");
  });
  it('CSS fallback is marked fragile', () => {
    expect(generateLocator(el({ css: 'div.mat-row:nth-child(1) > span' }))).toEqual({ code: "locator('div.mat-row:nth-child(1) > span')", fragile: true });
  });
  it('escapes quotes', () => {
    expect(generateLocator(el({ role: 'button', name: "Tôi's" })).code).toBe("getByRole('button', { name: 'Tôi\\'s' })");
  });
});

describe('actionToCode', () => {
  it('turns actions into Playwright lines', () => {
    expect(actionToCode({ act: 'click', locator: "getByRole('button', { name: 'Tạo' })" })).toBe("await page.getByRole('button', { name: 'Tạo' }).click();");
    expect(actionToCode({ act: 'fill', locator: "getByLabel('Số tiền')", value: '15000000' })).toBe("await page.getByLabel('Số tiền').fill('15000000');");
    expect(actionToCode({ act: 'select', locator: "getByLabel('Lý do')", value: 'Sai' })).toBe("await page.getByLabel('Lý do').selectOption('Sai');");
    expect(actionToCode({ act: 'check', locator: "getByLabel('Đồng ý')" })).toBe("await page.getByLabel('Đồng ý').check();");
    expect(actionToCode({ act: 'goto', locator: "goto('/payment/orders')" })).toBe("await page.goto('/payment/orders');");
    expect(actionToCode({ act: 'press', locator: "getByLabel('Mã')", value: 'Enter' })).toBe("await page.getByLabel('Mã').press('Enter');");
  });
});

describe('normalizeApiPath', () => {
  it('matches known OpenAPI templates first', () => {
    expect(normalizeApiPath('/payment-orders/58213/cancel-request', ['/payment-orders/{id}/cancel-request', '/payment-orders/{id}'])).toBe('/payment-orders/{id}/cancel-request');
  });
  it('falls back to replacing id-like segments', () => {
    expect(normalizeApiPath('/payment-orders/58213', [])).toBe('/payment-orders/{id}');
    expect(normalizeApiPath('/customers/3fa85f64-5717-4562-b3fc-2c963f66afa6/docs', [])).toBe('/customers/{id}/docs');
    expect(normalizeApiPath('/cancel-reasons', [])).toBe('/cancel-reasons');
    expect(normalizeApiPath('/payment-orders/PO-58213', [])).toBe('/payment-orders/{id}');
  });
});
