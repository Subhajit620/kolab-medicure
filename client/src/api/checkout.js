let checkoutScript;

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!checkoutScript) {
    checkoutScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      const unavailable = () => {
        script.remove();
        reject(new Error('Could not load payment checkout. Please try again.'));
      };
      script.onload = () => window.Razorpay ? resolve(window.Razorpay) : unavailable();
      script.onerror = unavailable;
      document.head.appendChild(script);
    }).catch((error) => {
      checkoutScript = undefined;
      throw error;
    });
  }
  return checkoutScript;
}

export async function checkoutPayment(order, patient) {
  if (order.mocked) {
    return { gatewayOrderId: order.id, gatewayPaymentId: 'pay_mock_' + order.id, mockOutcome: 'success' };
  }
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    const checkout = new Razorpay({
      key: order.keyId,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      name: 'MediCore Solutions',
      description: 'Consultation booking',
      prefill: { name: patient.name, contact: patient.mobile },
      handler: (response) => resolve({
        gatewayOrderId: response.razorpay_order_id,
        gatewayPaymentId: response.razorpay_payment_id,
        signature: response.razorpay_signature,
      }),
      modal: { ondismiss: () => reject(new Error('Checkout closed. You can resume payment while the slot is reserved.')) },
    });
    checkout.open();
  });
}
