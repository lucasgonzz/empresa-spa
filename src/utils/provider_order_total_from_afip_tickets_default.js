/**
 * Con qué valor arranca «Total de las facturas» en una compra nueva (misión
 * total-facturas-por-defecto). La preferencia vive en la fila del dueño:
 * `provider_order_total_from_afip_tickets_default`.
 *
 * Sin dueño o sin la clave (una API anterior a la preferencia) arranca desactivado, como antes.
 * Se compara con Number() porque la clave puede llegar como true, 1 o '1' (y '0' es desactivado).
 *
 * @param {object|null|undefined} owner Usuario dueño del negocio.
 * @returns {number} 1 activado, 0 desactivado.
 */
export function initial_total_from_afip_tickets(owner) {
	if (!owner) {
		return 0
	}
	return Number(owner.provider_order_total_from_afip_tickets_default) ? 1 : 0
}
