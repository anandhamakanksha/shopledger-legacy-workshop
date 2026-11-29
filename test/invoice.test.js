var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');
var invoice = require('../lib/invoice');

test('invoice figures match ledger totals and item HSN GST', function () {
  var items = [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var order = { items: items, total: pricing.computeTotals(items, '').total };

  assert.equal(tax.getRateForItem(items[0]), 0.05);
  assert.deepEqual(pricing.computeTotals(items, ''), {
    subtotal: 100,
    discount: 0,
    taxable: 100,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105,
    lines: [{ id: 1, name: 'Rice', hsn: '1006', gstPercent: 5, gross: 100, discount: 0, taxable: 100, tax: 5, net: 105 }]
  });
  assert.deepEqual(invoice.computeInvoiceFigures(order), {
    subtotal: 100,
    discount: 0,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105,
    rows: [{ name: 'Rice', sku: '-', hsn: '1006', qty: 1, price: 100, gstPercent: 5, line: 100, lineTax: 5 }]
  });
});

test('invoice applies ledger coupon discount and GST to post-discount taxable amount', function () {
  var items = [{ id: 2, name: 'Rice', hsn: '1006', price: 3000, qty: 1 }];
  var ledgerTotals = pricing.computeTotals(items, 'WHOLESALE15');
  var order = { items: items, coupon: 'WHOLESALE15', total: ledgerTotals.total };
  var invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(ledgerTotals.discount, 400);
  assert.equal(ledgerTotals.tax, 130);
  assert.equal(ledgerTotals.total, 2730);
  assert.equal(invoiceFigures.discount, ledgerTotals.discount);
  assert.equal(invoiceFigures.tax, ledgerTotals.tax);
  assert.equal(invoiceFigures.total, ledgerTotals.total);
  assert.equal(invoiceFigures.rows[0].lineTax, 130);
});

test('invoice accepts a decimal item gstRate like pricing', function () {
  var order = {
    items: [{ name: 'Tea', price: 10, qty: 2, gstRate: 0.05 }],
    total: 21
  };

  assert.deepEqual(invoice.computeInvoiceFigures(order), {
    subtotal: 20,
    discount: 0,
    tax: 1,
    cgst: 0.5,
    sgst: 0.5,
    total: 21,
    rows: [{ name: 'Tea', sku: '-', hsn: '-', qty: 2, price: 10, gstPercent: 5, line: 20, lineTax: 1 }]
  });
});

test('GST reconciliation reports no mismatch when invoice and ledger calculations agree', function () {
  var reports = require('../lib/reports');
  var items = [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var ledgerTotals = pricing.computeTotals(items, '');
  var result = reports.getGstReconciliation({ orders: [{
    id: 7,
    date: '2026-11-29',
    customer: 'Asha',
    items: items,
    subtotal: ledgerTotals.subtotal,
    discount: ledgerTotals.discount,
    tax: ledgerTotals.tax,
    total: ledgerTotals.total
  }] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 7,
    date: '2026-11-29',
    customer: 'Asha',
    coupon: '',
    ledgerSubtotal: 100,
    ledgerDiscount: 0,
    ledgerTax: 5,
    ledgerTotal: 105,
    invoiceDiscount: 0,
    invoiceTax: 5,
    invoiceTotal: 105,
    delta: 0,
    matched: true
  });
});

test('invoice HTML presents the ledger total without a mismatch warning', function () {
  var html = invoice.render({
    id: 42,
    date: '2026-11-29',
    items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
    total: 105
  });

  assert.match(html, /₹5\.00/);
  assert.match(html, /₹105\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
