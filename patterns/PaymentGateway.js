/**
 * PaymentGateway — the "interface" of the external payment provider.
 * DELEGATION design pattern: the Payment model does not process cards itself, it
 * forwards (delegates) the charge to a gateway object. The gateway can be replaced
 * at runtime (sandbox, Paymob, Fawry ...) without changing the Payment model.
 */
class PaymentGateway {
  /** @returns {{approved:boolean, transactionRef?:string, reason?:string}} */
  charge(amount, card) { throw new Error('charge() must be implemented'); }
  refund(transactionRef) { throw new Error('refund() must be implemented'); }
}

/** Luhn check used to validate card numbers. */
function luhnValid(number) {
  const digits = String(number).replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Sandbox implementation used in release 1.0 (no real money).
 * Test cards: 4242 4242 4242 4242 = approved, 4000 0000 0000 0002 = declined.
 */
class SandboxPaymentGateway extends PaymentGateway {
  charge(amount, card) {
    const number = String(card.number || '').replace(/\D/g, '');
    if (!luhnValid(number)) return { approved: false, reason: 'Invalid card number' };
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry || '')) return { approved: false, reason: 'Invalid expiry date (MM/YY)' };
    const [mm, yy] = card.expiry.split('/').map(Number);
    const now = new Date();
    if (2000 + yy < now.getFullYear() || (2000 + yy === now.getFullYear() && mm < now.getMonth() + 1)) {
      return { approved: false, reason: 'Card expired' };
    }
    if (!/^\d{3}$/.test(card.cvv || '')) return { approved: false, reason: 'Invalid CVV' };
    if (number.endsWith('0002')) return { approved: false, reason: 'Card declined by bank' };
    if (!(amount > 0)) return { approved: false, reason: 'Invalid amount' };
    return { approved: true, transactionRef: 'TXN-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1e4) };
  }
  refund(transactionRef) { return { refunded: true, transactionRef }; }
}

module.exports = { PaymentGateway, SandboxPaymentGateway, luhnValid };
