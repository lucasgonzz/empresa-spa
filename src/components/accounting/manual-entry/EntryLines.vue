<template>
	<div class="contab-renglones">

		<!-- Encabezado de columnas (en teléfono los renglones se apilan y el encabezado se oculta). -->
		<div class="contab-renglones__encabezado">
			<span class="contab-renglones__col-cuenta">Cuenta</span>
			<span
			v-if="opciones_centros.length"
			class="contab-renglones__col-centro">Centro</span>
			<span class="contab-renglones__col-importe">Debe</span>
			<span class="contab-renglones__col-importe">Haber</span>
			<span class="contab-renglones__col-quitar"></span>
		</div>

		<div
		v-for="(linea, index) in lineas"
		:key="'renglon-' + linea.clave"
		class="contab-renglones__fila"
		:data-testid="'contabilidad-renglon-' + index">

			<b-form-select
			class="contab-renglones__col-cuenta"
			:value="linea.accounting_account_id"
			:options="opciones_cuentas"
			:data-testid="'contabilidad-renglon-cuenta-' + index"
			@change="cambiar(index, 'accounting_account_id', $event)"></b-form-select>

			<!-- Centro de costo del renglón (sólo con la extensión `centros_de_costo`). -->
			<b-form-select
			v-if="opciones_centros.length"
			class="contab-renglones__col-centro"
			:value="linea.cost_center_id"
			:options="opciones_centros"
			:data-testid="'contabilidad-renglon-centro-' + index"
			@change="cambiar(index, 'cost_center_id', $event)"></b-form-select>

			<b-form-input
			class="contab-renglones__col-importe"
			type="number"
			step="0.01"
			min="0"
			placeholder="Debe"
			:value="linea.debit"
			:data-testid="'contabilidad-renglon-debe-' + index"
			@input="cambiar(index, 'debit', $event)"></b-form-input>

			<b-form-input
			class="contab-renglones__col-importe"
			type="number"
			step="0.01"
			min="0"
			placeholder="Haber"
			:value="linea.credit"
			:data-testid="'contabilidad-renglon-haber-' + index"
			@input="cambiar(index, 'credit', $event)"></b-form-input>

			<b-button
			class="contab-renglones__col-quitar"
			size="sm"
			variant="outline-danger"
			title="Quitar este renglón"
			:disabled="lineas.length <= 2"
			:data-testid="'contabilidad-renglon-quitar-' + index"
			@click="$emit('quitar', index)">
				<i class="bi bi-x-lg"></i>
			</b-button>

		</div>

		<b-button
		size="sm"
		variant="outline-primary"
		class="btn-modulo contab-renglones__agregar"
		data-testid="contabilidad-renglon-agregar"
		@click="$emit('agregar')">
			Agregar renglón
		</b-button>

	</div>
</template>
<script>
/*
	Renglones de un asiento manual: cuenta, debe y haber. Es un componente "tonto": no cambia los
	datos, avisa lo que se tocó y el modal de asiento manual los actualiza y calcula los totales.

	Eventos:
	- cambiar-renglon: { index, campo, valor }; campo es 'accounting_account_id' | 'cost_center_id' | 'debit' | 'credit'.
	- agregar: se pidió un renglón más.
	- quitar: se pidió sacar el renglón `index` (siempre quedan al menos dos).
*/
export default {
	props: {
		/* Renglones: [{ clave, accounting_account_id, cost_center_id, debit, credit }]. */
		lineas: {
			type: Array,
			required: true,
		},
		/* Opciones del select de cuentas: [{ value, text }] (la primera es el "Elegí una cuenta"). */
		opciones_cuentas: {
			type: Array,
			required: true,
		},
		/* Opciones del select de centros de costo: [{ value, text }]. Vacío = sin la extensión: no hay columna Centro. */
		opciones_centros: {
			type: Array,
			default: function() {
				return []
			},
		},
	},
	methods: {
		/**
		 * Avisa que se tocó un campo de un renglón.
		 *
		 * @param {Number} index Posición del renglón.
		 * @param {String} campo Nombre del campo tocado.
		 * @param {*} valor Valor nuevo.
		 * @returns {void}
		 */
		cambiar(index, campo, valor) {
			this.$emit('cambiar-renglon', { index: index, campo: campo, valor: valor })
		},
	},
}
</script>
<style lang="sass">
.contab-renglones
	&__encabezado, &__fila
		display: flex
		align-items: center
		gap: 8px

	&__encabezado
		margin-bottom: 4px
		font-size: 0.8rem
		font-weight: 600
		color: var(--color-text-secondary)

	&__fila
		margin-bottom: 8px

	&__col-cuenta
		flex: 1 1 auto
		min-width: 0

	&__col-centro
		flex: 0 0 170px
		width: 170px

	&__col-importe
		flex: 0 0 130px
		width: 130px

	&__col-quitar
		flex: 0 0 38px
		width: 38px

	&__agregar
		margin-top: 2px

// Teléfono: cada renglón en dos líneas (cuenta arriba; debe, haber y quitar abajo).
@media (max-width: 575.98px)
	.contab-renglones
		&__encabezado
			display: none
		&__fila
			flex-wrap: wrap
			padding-bottom: 8px
			border-bottom: 1px solid var(--color-border-secondary)
		&__col-cuenta
			flex: 1 0 100%
		&__col-centro
			flex: 1 0 100%
			width: auto
		&__col-importe
			flex: 1 1 0
			width: auto
</style>
