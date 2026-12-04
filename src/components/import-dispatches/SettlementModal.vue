<template>
	<b-modal
	id="importaciones-liquidacion"
	size="xl"
	:title="'Despacho N° ' + (despacho ? despacho.number : '')"
	hide-footer
	scrollable
	@show="al_abrir">

		<b-alert v-if="error" show variant="danger" data-testid="liquidacion-error">{{ error }}</b-alert>

		<p v-if="cargando" class="liquidacion__ayuda">Calculando el reparto…</p>

		<template v-if="vista_previa">

			<p class="liquidacion__ayuda">
				Así queda el costo puesto de cada artículo. El IVA y las percepciones de aduana no entran al costo (son crédito fiscal), salvo el IVA en una cuenta que no lo recupera.
			</p>

			<!-- El scroll horizontal es de la tabla, no de la página. -->
			<div class="liquidacion__scroll">
				<table class="table table-sm liquidacion__tabla" data-testid="liquidacion-tabla">
					<thead>
						<tr>
							<th>Artículo</th>
							<th class="text-right">Cantidad</th>
							<th class="text-right">FOB en pesos</th>
							<th class="text-right">Gastos asignados</th>
							<th class="text-right">Costo total puesto</th>
							<th class="text-right">Unitario puesto</th>
							<th class="text-right">Costo actual</th>
							<th v-if="vista_previa.price_warnings">Aviso de precio</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="fila in vista_previa.rows" :key="fila.article_id" :data-testid="'liquidacion-fila-' + fila.article_id">
							<td>{{ nombre_del_articulo(fila.article_id) }}</td>
							<td class="text-right">{{ formato_plata(fila.amount) }}</td>
							<td class="text-right">{{ formato_plata(fila.fob_pesos) }}</td>
							<td class="text-right">{{ formato_plata(fila.allocated_cost) }}</td>
							<td class="text-right">{{ formato_plata(fila.total_cost) }}</td>
							<td class="text-right"><strong>{{ formato_plata(fila.unit_cost) }}</strong></td>
							<td class="text-right">{{ fila.current_cost === null ? '—' : formato_plata(fila.current_cost) }}</td>
							<td v-if="vista_previa.price_warnings">
								<b-badge v-if="aviso_de(fila.article_id)" :variant="aviso_de(fila.article_id).supera_umbral ? 'warning' : 'light'">
									{{ formato_plata(aviso_de(fila.article_id).variacion_porcentaje) }} %
								</b-badge>
							</td>
						</tr>
					</tbody>
					<tfoot>
						<tr>
							<th>Total</th>
							<th></th>
							<th class="text-right">{{ formato_plata(vista_previa.totals.fob_pesos) }}</th>
							<th class="text-right">{{ formato_plata(vista_previa.totals.allocated_cost) }}</th>
							<th class="text-right" data-testid="liquidacion-total">{{ formato_plata(vista_previa.totals.total_cost) }}</th>
							<th></th>
							<th></th>
							<th v-if="vista_previa.price_warnings"></th>
						</tr>
					</tfoot>
				</table>
			</div>

			<div class="liquidacion__creditos" data-testid="liquidacion-creditos">
				<strong>Crédito fiscal del despacho</strong>
				<div>IVA de importación: $ {{ formato_plata(vista_previa.credits.vat) }}</div>
				<div>Percepciones de IVA: $ {{ formato_plata(vista_previa.credits.vat_perception) }}</div>
				<div>Percepciones de Ganancias: $ {{ formato_plata(vista_previa.credits.income_tax_perception) }}</div>
				<div>Percepciones de IIBB: $ {{ formato_plata(vista_previa.credits.iibb_perception) }}</div>
			</div>

		</template>

		<!-- Acciones: liquidar (en tránsito) o deshacer la liquidación (liquidado). -->
		<div v-if="puede_editar && despacho" class="liquidacion__acciones">
			<template v-if="despacho.status != 'settled'">
				<b-form-group label="Fecha de liquidación" class="liquidacion__fecha">
					<b-form-input type="date" v-model="fecha" data-testid="liquidacion-fecha"></b-form-input>
				</b-form-group>
				<b-button variant="primary" :disabled="enviando || !vista_previa" data-testid="liquidacion-liquidar" @click="liquidar">Liquidar</b-button>
			</template>
			<b-button v-else variant="outline-danger" :disabled="enviando" data-testid="liquidacion-deshacer" @click="deshacer">Deshacer la liquidación</b-button>
		</div>

	</b-modal>
</template>
<script>
import { formato_plata } from '@/utils/importaciones'
import { mensaje_de_error } from '@/utils/formulas_produccion'

export default {
	props: {
		/* Despacho elegido en el listado. */
		despacho: {
			type: Object,
			default: null,
		},
		/* ¿Puede liquidar y deshacer? */
		puede_editar: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Respuesta de la vista previa del reparto. */
			vista_previa: null,
			/* Nombres de los artículos del despacho: [article_id => nombre]. */
			nombres: {},
			/* Fecha de liquidación elegida. */
			fecha: new Date().toISOString().substring(0, 10),
			/* Error de la API. */
			error: '',
			/* Mientras espera la vista previa. */
			cargando: false,
			/* Mientras espera liquidar o deshacer. */
			enviando: false,
		}
	},
	methods: {
		formato_plata,
		/**
		 * Al abrir: pide la vista previa del reparto y el detalle (para los nombres de los artículos).
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let self = this
			this.error = ''
			this.vista_previa = null
			this.nombres = {}
			this.enviando = false
			if (!this.despacho) {
				return
			}
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Calculando el reparto del despacho')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('import-dispatches/' + this.despacho.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				;(res.data.model.items || []).forEach(function(renglon) {
					self.$set(self.nombres, renglon.article_id, renglon.article ? renglon.article.name : '#' + renglon.article_id)
				})
				return self.$api.post('import-dispatches/' + self.despacho.id + '/preview', {}, { skip_global_error_event: true, skip_global_validation_toast: true })
			})
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.vista_previa = res.data
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * @param {Number} article_id
		 * @returns {String} Nombre del artículo del renglón.
		 */
		nombre_del_articulo(article_id) {
			return this.nombres[article_id] || '#' + article_id
		},
		/**
		 * @param {Number} article_id
		 * @returns {Object|null} Fila del aviso de precio del artículo (si el comercio lo usa).
		 */
		aviso_de(article_id) {
			let avisos = this.vista_previa && this.vista_previa.price_warnings ? this.vista_previa.price_warnings : []
			return avisos.filter(function(aviso) {
				return aviso.article_id == article_id
			})[0] || null
		},
		/**
		 * Liquida el despacho (el stock entra con el costo puesto).
		 *
		 * @returns {void}
		 */
		liquidar() {
			this.enviar('settle', { settled_at: this.fecha }, 'Liquidando el despacho')
		},
		/**
		 * Deshace la liquidación (el stock vuelve; el costo de los artículos no).
		 *
		 * @returns {void}
		 */
		deshacer() {
			this.enviar('undo-settlement', {}, 'Deshaciendo la liquidación')
		},
		/**
		 * Pide una acción sobre el despacho y, si sale bien, avisa y cierra.
		 *
		 * @param {String} accion Fin de la ruta (`settle` | `undo-settlement`).
		 * @param {Object} cuerpo
		 * @param {String} mensaje Texto del indicador global de carga.
		 * @returns {void}
		 */
		enviar(accion, cuerpo, mensaje) {
			let self = this
			this.error = ''
			this.enviando = true
			this.$store.commit('auth/setMessage', mensaje)
			this.$store.commit('auth/setLoading', true)
			this.$api.post('import-dispatches/' + this.despacho.id + '/' + accion, cuerpo, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.$emit('guardado')
				self.$bvModal.hide('importaciones-liquidacion')
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.error = mensaje_de_error(err)
			})
		},
	},
}
</script>
<style lang="sass">
.liquidacion
	&__ayuda
		color: var(--color-text-secondary)
		font-size: .85rem

	&__scroll
		overflow-x: auto

	&__tabla
		min-width: 720px

	&__creditos
		margin: 12px 0

	&__acciones
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 8px 16px
		margin-top: 12px

		.form-group
			margin-bottom: 0
</style>
