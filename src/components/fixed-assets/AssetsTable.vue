<template>
	<div class="bienes-tabla">

		<!-- Filtros: fecha de los valores, estado y rubro. -->
		<div class="bienes-tabla__filtros">
			<b-form-group label="Valores al" class="bienes-tabla__filtro">
				<b-form-input
				type="date"
				v-model="fecha"
				data-testid="bienes-fecha"
				@change="cargar"></b-form-input>
			</b-form-group>
			<b-form-group label="Estado" class="bienes-tabla__filtro">
				<b-form-select
				v-model="estado"
				:options="opciones_de_estado"
				data-testid="bienes-estado"
				@change="cargar"></b-form-select>
			</b-form-group>
			<b-form-group label="Rubro" class="bienes-tabla__filtro">
				<b-form-select
				v-model="rubro"
				:options="opciones_de_rubro"
				data-testid="bienes-rubro"
				@change="cargar"></b-form-select>
			</b-form-group>
			<div v-if="puede_editar" class="bienes-tabla__nuevo">
				<b-button variant="outline-primary" size="sm" data-testid="bienes-nuevo" @click="$emit('nuevo')">Nuevo bien</b-button>
			</div>
		</div>

		<b-alert v-if="error" show variant="danger" data-testid="bienes-error-lista">{{ error }}</b-alert>

		<!-- Hay amortización teórica que todavía no se registró: se resuelve con "Amortizar hasta…". -->
		<b-alert v-if="hay_pendientes" show variant="warning" data-testid="bienes-pendientes">
			Hay amortizaciones sin registrar hasta {{ periodo_del_aviso }}. Usá «Amortizar hasta…» para registrarlas.
		</b-alert>

		<p v-if="!filas.length && !cargando" class="bienes-tabla__vacio" data-testid="bienes-vacio">
			No hay bienes de uso para mostrar.
		</p>

		<!-- El scroll horizontal es de la tabla, no de la página; en teléfono cada fila es una tarjeta apilada. -->
		<div v-else-if="filas.length" class="bienes-tabla__scroll">
			<table class="table table-sm bienes-tabla__tabla">
				<thead>
					<tr>
						<th>Nombre</th>
						<th>Rubro</th>
						<th>Alta</th>
						<th class="text-right">Valor de origen</th>
						<th class="text-right">Cuota mensual</th>
						<th class="text-right">Amortización acumulada</th>
						<th class="text-right">Valor residual contable</th>
						<th>Estado</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="fila in filas" :key="fila.id" :data-testid="'bienes-fila-' + fila.id">
						<td class="bienes-tabla__nombre">
							<strong>{{ fila.name }}</strong>
							<div v-if="fila.identification" class="bienes-tabla__chico">{{ fila.identification }}</div>
						</td>
						<td class="bienes-tabla__dato" data-label="Rubro">{{ fila.category_name }}</td>
						<td class="bienes-tabla__dato" data-label="Alta">{{ fecha_corta(fila.acquired_at) }}</td>
						<td class="text-right bienes-tabla__dato" data-label="Valor de origen">{{ importe(fila.origin_value) }}</td>
						<td class="text-right bienes-tabla__dato" data-label="Cuota mensual">{{ importe(fila.monthly_amount) }}</td>
						<td class="text-right bienes-tabla__dato" data-label="Amortización acumulada">{{ importe(fila.accumulated) }}</td>
						<td class="text-right bienes-tabla__dato" data-label="Valor residual contable"><strong>{{ importe(fila.book_value) }}</strong></td>
						<td class="bienes-tabla__dato" data-label="Estado">{{ etiqueta_estado(fila) }}</td>
						<td class="bienes-tabla__acciones">
							<b-button size="sm" variant="outline-secondary" @click="$emit('ver', fila)">Ver</b-button>
							<b-button v-if="puede_editar" size="sm" variant="outline-secondary" @click="$emit('editar', fila)">Editar</b-button>
							<b-button
							v-if="puede_editar && !fila.disposed_at"
							size="sm"
							variant="outline-danger"
							:data-testid="'bienes-baja-' + fila.id"
							@click="$emit('baja', fila)">Baja o venta</b-button>
						</td>
					</tr>
				</tbody>
				<tfoot>
					<tr class="bienes-tabla__totales" data-testid="bienes-totales">
						<td colspan="3">Totales</td>
						<td class="text-right">{{ importe(totales.origin_value) }}</td>
						<td></td>
						<td class="text-right">{{ importe(totales.accumulated) }}</td>
						<td class="text-right">{{ importe(totales.book_value) }}</td>
						<td colspan="2"></td>
					</tr>
				</tfoot>
			</table>
		</div>

	</div>
</template>
<script>
import { etiqueta_estado, etiqueta_de_periodo } from '@/utils/bienes_de_uso'
import { formatear_numero, mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Listado de bienes de uso con su valor residual contable a una fecha (`GET api/fixed-assets?date=`). Solo pide y
	muestra; las acciones suben al orquestador (`ver`, `editar`, `baja`, `nuevo`).
*/
export default {
	props: {
		// ¿El usuario puede cargar, editar y dar de baja?
		puede_editar: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Fecha de los valores ('AAAA-MM-DD'). */
			fecha: this.hoy(),
			/* Estado filtrado: active | disposed | all. */
			estado: 'active',
			/* Rubro filtrado ('' = todos). */
			rubro: '',
			/* Renglones y totales de la respuesta. */
			filas: [],
			totales: { origin_value: 0, accumulated: 0, book_value: 0 },
			/* Último mes que se puede registrar según la API ('AAAA-MM'). */
			amortizar_hasta: '',
			/* Rubros para el filtro. */
			rubros: [],
			cargando: false,
			error: '',
			opciones_de_estado: [
				{ value: 'active', text: 'Vigentes' },
				{ value: 'disposed', text: 'Dados de baja' },
				{ value: 'all', text: 'Todos' },
			],
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones del filtro de rubros.
		 */
		opciones_de_rubro() {
			let opciones = [{ value: '', text: 'Todos' }]
			this.rubros.forEach(function(rubro) {
				opciones.push({ value: rubro.id, text: rubro.name })
			})
			return opciones
		},
		/**
		 * @returns {Boolean} ¿Algún bien tiene amortización sin registrar a la fecha?
		 */
		hay_pendientes() {
			return this.filas.filter(function(fila) {
				return fila.pending_to_register
			}).length > 0
		},
		/**
		 * @returns {String} Último mes que se puede amortizar (tope de la API) como MM/AAAA.
		 */
		periodo_del_aviso() {
			return etiqueta_de_periodo(this.amortizar_hasta)
		},
	},
	created() {
		this.cargar_rubros()
		this.cargar()
	},
	methods: {
		/**
		 * @returns {String} Hoy como 'AAAA-MM-DD' (fecha local: toISOString usa UTC y de noche daría el día siguiente).
		 */
		hoy() {
			let ahora = new Date()
			let mes = ahora.getMonth() + 1
			let dia = ahora.getDate()
			return ahora.getFullYear() + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (dia < 10 ? '0' + dia : dia)
		},
		/**
		 * Pide los rubros para el filtro.
		 *
		 * @returns {void}
		 */
		cargar_rubros() {
			let self = this
			this.$api.get('fixed-assets/categories', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.rubros = res.data.models || []
			})
			.catch(function(err) {
				console.log(err)
			})
		},
		/**
		 * Pide el listado a la fecha y con los filtros elegidos.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			let params = { date: this.fecha, status: this.estado }
			if (this.rubro) {
				params.category_id = this.rubro
			}
			this.error = ''
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Cargando los bienes de uso')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fixed-assets', { params: params, skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.filas = res.data.models || []
				self.totales = res.data.totals || { origin_value: 0, accumulated: 0, book_value: 0 }
				self.amortizar_hasta = res.data.amortize_until || ''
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
		 * @param {Number} valor
		 * @returns {String} Importe con dos decimales.
		 */
		importe(valor) {
			return formatear_numero(valor, 2, 2)
		},
		/**
		 * @param {String} fecha 'AAAA-MM-DD'.
		 * @returns {String} 'DD/MM/AAAA'.
		 */
		fecha_corta(fecha) {
			let partes = String(fecha || '').substring(0, 10).split('-')
			return partes.length == 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : ''
		},
		/**
		 * @param {Object} fila
		 * @returns {String} Estado del bien.
		 */
		etiqueta_estado(fila) {
			return etiqueta_estado(fila)
		},
	},
}
</script>
<style lang="sass">
.bienes-tabla
	&__filtros
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 0 16px

	&__filtro
		flex: 1 1 160px
		max-width: 240px

	&__nuevo
		margin-bottom: 1rem

	&__vacio
		color: var(--color-text-secondary)

	&__scroll
		overflow-x: auto

	&__tabla
		min-width: 860px
		margin-bottom: 0

	&__chico
		font-size: .78rem
		color: var(--color-text-secondary)

	&__acciones
		white-space: nowrap

		.btn
			margin-left: 4px

	&__totales
		font-weight: 600

@media (max-width: 575.98px)
	.bienes-tabla
		&__scroll
			overflow-x: visible

		&__tabla
			min-width: 0

			thead
				display: none

			tr, td
				display: block

			tr
				margin-bottom: 10px
				padding: 8px
				border: 1px solid var(--color-border, #dee2e6)
				border-radius: 8px

			td
				border: 0
				padding: 2px 0
				text-align: left !important

		&__dato::before
			content: attr(data-label) ": "
			color: var(--color-text-secondary)
			font-size: .8rem

		&__acciones .btn
			margin: 6px 6px 0 0
</style>
