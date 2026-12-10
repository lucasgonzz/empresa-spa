<template>
	<!--
		Historial de eliminaciones de la venta abierta: por cada baja, cuándo, quién y por qué, y si
		después se restauró, cuándo y quién. Con la venta eliminada (deleted_at), la baja vigente (el
		último registro) va como aviso destacado arriba.
	-->
	<div
	class="historial-eliminaciones"
	data-testid="historial-de-eliminaciones">

		<div
		v-if="venta_eliminada && ultimo_registro"
		class="historial-eliminaciones__aviso">
			<i class="bi bi-trash"></i>
			<span>
				<strong>Venta eliminada.</strong>
				{{ texto_eliminacion(ultimo_registro) }}
			</span>
		</div>

		<ul class="historial-eliminaciones__lista">
			<li
			v-for="registro in registros"
			:key="registro.id">
				<div>{{ texto_eliminacion(registro) }}</div>
				<div
				v-if="registro.restored_at"
				class="historial-eliminaciones__restauracion">
					Restaurada el {{ formato_fecha(registro.restored_at) }}<span v-if="registro.restored_by_name"> por {{ registro.restored_by_name }}</span>.
				</div>
			</li>
		</ul>

	</div>
</template>
<script>
import moment from 'moment'
import { motivo_para_mostrar } from '@/utils/ventas_eliminadas_y_devoluciones'
export default {
	name: 'HistorialDeEliminaciones',
	computed: {
		/**
		 * Venta abierta en el modal.
		 *
		 * @returns {Object|null}
		 */
		venta() {
			return this.$store.state.sale.model
		},
		/**
		 * Registros del historial (sale_deletion_records), del más viejo al más nuevo.
		 *
		 * @returns {Array}
		 */
		registros() {
			return (this.venta && this.venta.sale_deletion_records) ? this.venta.sale_deletion_records : []
		},
		/**
		 * Último registro: la baja vigente cuando la venta está eliminada.
		 *
		 * @returns {Object|null}
		 */
		ultimo_registro() {
			return this.registros.length ? this.registros[this.registros.length - 1] : null
		},
		/**
		 * true si la venta está eliminada (deleted_at).
		 *
		 * @returns {boolean}
		 */
		venta_eliminada() {
			return !!(this.venta && this.venta.deleted_at)
		},
	},
	methods: {
		/**
		 * Formatea una fecha de la API como dd/mm/aaaa hh:mm.
		 *
		 * @param {string} fecha Fecha 'Y-m-d H:i:s'.
		 * @returns {string}
		 */
		formato_fecha(fecha) {
			return fecha ? moment(fecha).format('DD/MM/YYYY HH:mm') : '-'
		},
		/**
		 * Arma la línea "Eliminada el ... por X. Motivo: Y" de un registro.
		 *
		 * @param {Object} registro Registro de sale_deletion_records.
		 * @returns {string}
		 */
		texto_eliminacion(registro) {
			let texto = 'Eliminada el ' + this.formato_fecha(registro.deleted_at)
			if (registro.deleted_by_name) {
				texto += ' por ' + registro.deleted_by_name
			}
			return texto + '. Motivo: ' + motivo_para_mostrar(registro.motivo)
		},
	},
}
</script>
<style lang="sass">
.historial-eliminaciones
	margin-bottom: 12px
	color: var(--color-text-primary)

	&__aviso
		display: flex
		align-items: flex-start
		gap: 10px
		padding: 10px 14px
		margin-bottom: 8px
		border-radius: 10px
		border: 1px solid var(--btn-peligro-borde)
		background: var(--btn-peligro-fondo)
		color: var(--btn-peligro-texto)
		overflow-wrap: anywhere

	&__lista
		list-style: none
		margin: 0
		padding: 0
		font-size: 0.9rem
		li
			padding: 6px 0
			border-bottom: 1px solid var(--color-border-secondary)
			overflow-wrap: anywhere
			&:last-child
				border-bottom: none

	&__restauracion
		color: var(--color-text-secondary)
</style>
