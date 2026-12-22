export function canShowPickupCode(order) {
  return !!order?.codigo_recogida && !order.dispute_review_required && !['pendiente', 'cancelado', 'recogido', 'entregado'].includes(order.estado)
    && (order.metodo_pago === 'efectivo' || order.dc_payment_state === 'paid');
}
export function stripeRefundMessage(order) {
  if (order?.dispute_review_required) return {title:'Pago en disputa',description:'Administración está revisando el pago. La recogida permanece suspendida.'};
  return {
    refunded: { title: 'Pago devuelto', description: 'Se devolvió el pago. Este pedido no tiene un código válido para recoger.' },
    partially_refunded: { title: 'Devolución parcial', description: 'Se devolvió parte del pago. Confirma con el comercio cómo continuará el pedido antes de recoger.' },
    refund_pending: { title: 'Devolución en proceso', description: 'La devolución está en proceso. No recojas este pedido mientras se confirma.' },
    refund_required: { title: 'Devolución pendiente de revisión', description: 'El pedido requiere una devolución. No recojas este pedido; Administración debe revisar el pago.' },
  }[order?.dc_payment_state] || null;
}
