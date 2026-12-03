<template>
	<section class="lista-de-claves">

		<h5 class="lista-de-claves__titulo">Claves de acceso</h5>

		<p v-if="!claves.length" class="lista-de-claves__vacia" data-testid="tableros-externos-sin-claves">
			Todavía no creaste ninguna clave. Creá una para conectar Power BI, Excel o Looker Studio.
		</p>

		<table v-else class="lista-de-claves__tabla">
			<thead>
				<tr>
					<th>Nombre</th>
					<th>Clave</th>
					<th>Datos</th>
					<th class="lista-de-claves__col-creada">Creada</th>
					<th>Último uso</th>
					<th>Consultas (30 días)</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				<tr
				v-for="clave in claves"
				:key="clave.id"
				:class="{ 'lista-de-claves__fila--revocada': !!clave.revoked_at }"
				data-testid="tableros-externos-clave">
					<td data-label="Nombre">{{ clave.name }}</td>
					<td data-label="Clave"><code>{{ clave.token_prefix }}…</code></td>
					<td data-label="Datos">{{ alcances_de(clave) }}</td>
					<td data-label="Creada" class="lista-de-claves__col-creada">{{ fecha_legible(clave.created_at) }}</td>
					<td data-label="Último uso">{{ clave.ultimo_uso_at ? fecha_legible(clave.ultimo_uso_at) : 'Nunca' }}</td>
					<td data-label="Consultas (30 días)">{{ clave.consultas_30_dias }}</td>
					<td class="lista-de-claves__accion">
						<b-badge v-if="clave.revoked_at" variant="secondary">Revocada</b-badge>
						<b-button v-else size="sm" variant="outline-danger" @click="pedir_confirmacion(clave)">Revocar</b-button>
					</td>
				</tr>
			</tbody>
		</table>

	</section>
</template>
<script>
import { texto_de_alcances } from '@/utils/tableros_externos'

/*
	Lista de claves de acceso: nombre, prefijo, datos que comparte, creada, último uso y consultas. Revocar pide
	confirmación y avisa al orquestador; la fila queda marcada "Revocada". En el teléfono cada clave es una tarjeta.
*/
export default {
	props: {
		/* Claves del comercio. */
		claves: { type: Array, default: () => [] },
		/* Catálogo de datasets (para mostrar nombres legibles). */
		catalogo: { type: Array, default: () => [] },
	},
	methods: {
		/**
		 * Nombres de los datasets que comparte una clave.
		 *
		 * @param {Object} clave
		 * @returns {String}
		 */
		alcances_de(clave) {
			return texto_de_alcances(clave.scopes, this.catalogo)
		},
		/**
		 * Fecha legible en el huso del navegador.
		 *
		 * @param {String} valor Fecha de la API.
		 * @returns {String}
		 */
		fecha_legible(valor) {
			if (!valor) {
				return ''
			}
			let fecha = new Date(valor)
			return isNaN(fecha.getTime()) ? String(valor) : fecha.toLocaleString('es-AR')
		},
		/**
		 * Pide confirmación antes de revocar. ¿Seguro? Una clave revocada deja de funcionar al instante y los
		 * tableros que la usan dejan de actualizarse.
		 *
		 * @param {Object} clave
		 * @returns {void}
		 */
		pedir_confirmacion(clave) {
			let self = this
			this.$bvModal.msgBoxConfirm('¿Seguro que querés revocar la clave "' + clave.name + '"? Deja de funcionar al instante y los tableros que la usan dejan de actualizarse.', {
				title: 'Revocar clave',
				okVariant: 'danger',
				okTitle: 'Revocar',
				cancelTitle: 'Cancelar',
			})
			.then(function(confirmado) {
				if (confirmado) {
					self.$emit('revocar', clave)
				}
			})
			.catch(function(err) {
				console.log(err)
			})
		},
	},
}
</script>
<style lang="sass">
.lista-de-claves
	&__titulo
		margin: 0 0 8px
	&__vacia
		color: var(--color-text-secondary)
	&__tabla
		width: 100%
		max-width: 100%
		table-layout: fixed
		border-collapse: collapse
		th, td
			padding: 6px 8px
			text-align: left
			white-space: normal
			overflow-wrap: break-word
			border-bottom: 1px solid var(--color-border, #dee2e6)
		// Reparto del ancho (con table-layout fijo las columnas quedarian iguales): Datos es la que mas texto lleva.
		th:nth-child(1)
			width: 14%
		th:nth-child(2)
			width: 10%
		th:nth-child(3)
			width: 35%
		th:nth-child(4)
			width: 12%
		th:nth-child(5)
			width: 12%
		th:nth-child(6)
			width: 8%
		th:nth-child(7)
			width: 9%
	&__fila--revocada
		opacity: .6
	@media (max-width: 1024px)
		&__col-creada
			display: none
	@media (max-width: 576px)
		&__tabla
			thead
				display: none
			tr
				display: block
				margin-bottom: 10px
				border: 1px solid var(--color-border, #dee2e6)
				border-radius: 6px
			td
				display: flex
				justify-content: space-between
				gap: 12px
				border-bottom: 0
				text-align: right
				&::before
					content: attr(data-label)
					font-weight: 600
					flex: 0 0 auto
					white-space: nowrap
					overflow-wrap: normal
					text-align: left
</style>
