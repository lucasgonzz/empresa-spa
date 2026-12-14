/**
 * Configuración «Vendo en dólares» (misión venta-en-dolares, 14/12/2026).
 *
 * El dueño decide si el negocio vende en dólares con la columna `users.vende_en_dolares` (1 sí, 0 no,
 * null = todavía no se corrió el comando de migración). Cuando es null, o cuando la API es vieja y ni
 * manda la clave, se lee la extensión `ventas_en_dolares` cruda, que es lo que se hacía hasta hoy.
 *
 * Funciones puras (sin store ni red): las usan el mixin de generals, las cuentas corrientes, Ventas y Vender.
 */

/**
 * Slug de la extensión que antes representaba esta configuración.
 */
export const SLUG_VENTAS_EN_DOLARES = 'ventas_en_dolares'

/**
 * ¿El negocio vende en dólares?
 *
 * @param {Object|null|undefined} owner Dueño de la cuenta (`user` o `user.owner`).
 * @param {Array|null|undefined} owner_extencions Extensiones del dueño (para el caso null / API vieja).
 * @returns {Boolean}
 */
export function vende_en_dolares(owner, owner_extencions) {
	// Valor elegido por el dueño (o sembrado por el comando): 1/true/'1' prende y 0/false/'0' apaga.
	let valor = owner ? owner.vende_en_dolares : undefined
	if (valor === 1 || valor === true || valor === '1') {
		return true
	}
	if (valor === 0 || valor === false || valor === '0') {
		return false
	}
	// null / undefined: se lee la extensión cruda, como hasta hoy.
	if (!Array.isArray(owner_extencions)) {
		return false
	}
	return owner_extencions.findIndex(extencion => extencion.slug == SLUG_VENTAS_EN_DOLARES) != -1
}

/**
 * ¿Se muestra esta cuenta corriente? Pesos (moneda 0, 1 o null) siempre; dólares si el negocio vende en
 * dólares o si la cuenta tiene saldo (apagar la configuración nunca esconde plata).
 *
 * @param {Object} credit_account Cuenta corriente (`moneda_id`, `saldo`).
 * @param {Boolean} vende Resultado de vende_en_dolares().
 * @returns {Boolean}
 */
export function mostrar_cuenta_en_moneda(credit_account, vende) {
	let moneda_id = credit_account ? Number(credit_account.moneda_id) : 0
	if (moneda_id != 2) {
		return true
	}
	if (vende) {
		return true
	}
	return Number(credit_account.saldo) != 0 && !isNaN(Number(credit_account.saldo))
}

/**
 * ¿Se muestra el selector de moneda de Vender? Con la configuración prendida, o si la venta ya está en
 * dólares (editar una venta vieja no la puede dejar sin selector).
 *
 * @param {Boolean} vende Resultado de vende_en_dolares().
 * @param {Number|String|null} moneda_id Moneda de la venta en curso.
 * @returns {Boolean}
 */
export function mostrar_selector_de_moneda(vende, moneda_id) {
	return !!vende || Number(moneda_id) == 2
}

/**
 * ¿La cuenta es HÍBRIDA? Vende en dólares por la configuración (users.vende_en_dolares = 1) pero NO tiene
 * la extensión cruda `ventas_en_dolares`. Los pesos de cada lista siguen siendo los del motor de siempre
 * (la pivot del artículo); las cuentas legadas (con la extensión) conservan el comportamiento anterior.
 *
 * @param {Object|null|undefined} owner Dueño de la cuenta.
 * @param {Array|null|undefined} owner_extencions Extensiones del dueño.
 * @returns {Boolean}
 */
export function es_cuenta_hibrida(owner, owner_extencions) {
	let valor = owner ? owner.vende_en_dolares : undefined
	if (!(valor === 1 || valor === true || valor === '1')) {
		return false
	}
	// Con la extensión cruda es una cuenta legada.
	if (Array.isArray(owner_extencions)
		&& owner_extencions.findIndex(extencion => extencion.slug == SLUG_VENTAS_EN_DOLARES) != -1) {
		return false
	}
	return true
}
