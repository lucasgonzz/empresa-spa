function esta_vacio(valor) {
	return valor === null || typeof valor === 'undefined' || valor === '' || Number(valor) === 0
}

export function tiene_datos_de_cobro(renglon) {
	return Boolean(renglon && (
		!esta_vacio(renglon.current_acount_payment_method_id)
		|| !esta_vacio(renglon.amount)
		|| !esta_vacio(renglon.caja_id)
	))
}

function centavos(importe) {
	return Math.round(importe * 100 + 1e-8)
}

/** Valida importes y arma las filas listas para el POST de la venta o su respaldo local. */
export function armar_cobro_al_vender({ renglones, renglon, total, hay_cajas }) {
	const filas = []
	let importe_total = 0

	for (const actual of renglones || [renglon]) {
		if (!tiene_datos_de_cobro(actual)) continue

		const medio = Number(actual.current_acount_payment_method_id)
		if (!Number.isSafeInteger(medio) || medio <= 0) {
			return { filas: [], error: 'Elegí con qué medio se cobra cada importe.' }
		}

		const importe = centavos(Number(String(actual.amount).replace(',', '.')))
		if (!Number.isSafeInteger(importe) || importe <= 0) {
			return { filas: [], error: 'Cada importe que se cobra ahora tiene que ser mayor a 0.' }
		}

		const caja = Number(actual.caja_id)
		if ((hay_cajas || !esta_vacio(actual.caja_id)) && (!Number.isSafeInteger(caja) || caja <= 0)) {
			return { filas: [], error: 'Elegí en qué caja entra cada importe.' }
		}

		importe_total += importe
		filas.push({
			current_acount_payment_method_id: medio,
			amount: importe / 100,
			caja_id: caja || null,
		})
	}

	const total_en_centavos = centavos(Number(total))
	if (filas.length && (!Number.isSafeInteger(total_en_centavos) || importe_total > total_en_centavos)) {
		return { filas: [], error: 'La suma de lo que se cobra ahora no puede ser mayor al total de la venta.' }
	}

	return { filas, error: null }
}
