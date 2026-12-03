<template>
	<div
	v-if="habilitado"
	class="cc-alloc"
	data-testid="centros-de-costo-campo">

		<!-- Modo de la distribución: por porcentaje o por importe (todos los renglones del mismo modo). -->
		<b-form-radio-group
		v-model="modo"
		class="cc-alloc__modo"
		buttons
		button-variant="outline-primary"
		size="sm"
		:options="opciones_de_modo"
		data-testid="centros-de-costo-modo"></b-form-radio-group>

		<div
		v-for="(renglon, index) in renglones"
		:key="'cc-renglon-' + renglon.clave"
		class="cc-alloc__fila"
		:data-testid="'centros-de-costo-renglon-' + index">

			<b-form-select
			v-model="renglon.cost_center_id"
			class="cc-alloc__centro"
			:options="opciones_de_centros"
			:data-testid="'centros-de-costo-centro-' + index"></b-form-select>

			<b-input-group class="cc-alloc__valor">
				<b-form-input
				v-model="renglon.valor"
				type="number"
				step="0.01"
				min="0"
				:placeholder="modo == 'percentage' ? 'Porcentaje' : 'Importe'"
				:data-testid="'centros-de-costo-valor-' + index"></b-form-input>
				<b-input-group-append v-if="modo == 'percentage'">
					<b-input-group-text>%</b-input-group-text>
				</b-input-group-append>
			</b-input-group>

			<b-button
			class="cc-alloc__quitar"
			size="sm"
			variant="outline-danger"
			title="Quitar este centro"
			:data-testid="'centros-de-costo-quitar-' + index"
			@click="quitar(index)">
				<i class="bi bi-x-lg"></i>
			</b-button>

		</div>

		<div class="cc-alloc__pie">
			<b-button
			size="sm"
			variant="outline-primary"
			class="btn-modulo"
			data-testid="centros-de-costo-agregar"
			@click="agregar">
				Agregar centro
			</b-button>

			<!-- Leyenda viva: cuánto falta o sobra para llegar al 100% o al importe imputable. -->
			<small
			v-if="renglones.length"
			class="cc-alloc__leyenda"
			:class="'cc-alloc__leyenda--' + leyenda.tipo"
			data-testid="centros-de-costo-leyenda">
				{{ leyenda.texto }}
			</small>
			<small
			v-else
			class="cc-alloc__leyenda">
				Sin centros: el {{ tipo == 'expense' ? 'gasto' : 'comprobante' }} no se reparte.
			</small>
		</div>

	</div>
</template>
<script>
/*
	Campo "Centros de costo" del formulario de gasto y de compra (extensión `centros_de_costo`).

	Se monta por slot (`#cost_center_allocations`) en las pantallas de Gastos y de Compras. El usuario reparte el
	gasto o la compra entre uno o varios centros por porcentaje o por importe. Lo que se carga viaja en la clave
	`cost_center_allocations` del modelo: [{ cost_center_id, percentage }] o [{ cost_center_id, amount }].

	- Sin renglones y sin distribución previa, la clave NO se manda (el camino de siempre).
	- Si el documento ya tenía distribución y se quitan todos los renglones, se manda `[]` para borrarla.
	- Al editar, la distribución guardada se pide a la API (GET api/cost-center-allocations/{tipo}/{id}).
	- Sin la extensión el componente no se dibuja ni toca el modelo.
*/
/** Contador de claves de renglón para el v-for. */
let proxima_clave = 1

export default {
	props: {
		/* Modelo del formulario (el del store del gasto o de la compra). */
		model: {
			type: Object,
			default: null,
		},
		/* Tipo de documento para pedir la distribución guardada: 'expense' | 'provider_order'. */
		tipo: {
			type: String,
			required: true,
		},
		/* Importe a repartir (neto del gasto o total de la compra), para la leyenda del modo importe. */
		base: {
			type: Number,
			default: null,
		},
	},
	data() {
		return {
			/* 'percentage' | 'amount'. */
			modo: 'percentage',
			/* Renglones en pantalla: [{ clave, cost_center_id, valor }]. */
			renglones: [],
			/* El documento ya tenía distribución guardada (para mandar `[]` si el usuario la vacía). */
			tenia_distribucion: false,
			/* Id del documento cuya distribución se cargó (evita pedirla dos veces). */
			id_cargado: null,
		}
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión?
		 *
		 * @returns {Boolean}
		 */
		habilitado() {
			return !!this.hasExtencion('centros_de_costo')
		},
		/**
		 * Opciones del selector de modo.
		 *
		 * @returns {Array}
		 */
		opciones_de_modo() {
			return [
				{ value: 'percentage', text: 'Porcentaje' },
				{ value: 'amount', text: 'Importe' },
			]
		},
		/**
		 * Opciones del select de centros: los activos más los que ya usa la distribución (aunque hoy estén desactivados).
		 *
		 * @returns {Array}
		 */
		opciones_de_centros() {
			let usados = {}
			this.renglones.forEach(function(renglon) {
				usados[renglon.cost_center_id] = true
			})
			let opciones = [{ value: null, text: 'Elegí un centro' }]
			this.$store.state.cost_center.centros.forEach(function(centro) {
				let activo = Number(centro.is_active) == 1
				if (activo || usados[centro.id]) {
					opciones.push({ value: centro.id, text: centro.code + ' · ' + centro.name + (activo ? '' : ' (desactivado)') })
				}
			})
			return opciones
		},
		/**
		 * Suma de lo cargado en los renglones.
		 *
		 * @returns {Number}
		 */
		suma() {
			let total = 0
			this.renglones.forEach(function(renglon) {
				total += Number(renglon.valor) || 0
			})
			return total
		},
		/**
		 * Leyenda viva: "Falta asignar 10%", "Sobran $ 500,00" o "Distribución completa".
		 *
		 * @returns {Object} { tipo: 'ok'|'falta'|'sobra'|'info', texto }
		 */
		leyenda() {
			if (this.modo == 'percentage') {
				let diferencia = Math.round((100 - this.suma) * 10000) / 10000
				if (Math.abs(diferencia) <= 0.01) {
					return { tipo: 'ok', texto: 'Distribución completa: 100%.' }
				}
				return diferencia > 0
					? { tipo: 'falta', texto: 'Falta asignar ' + this.numero(diferencia) + '%' }
					: { tipo: 'sobra', texto: 'Sobran ' + this.numero(Math.abs(diferencia)) + '%' }
			}
			if (this.base === null || isNaN(this.base)) {
				return { tipo: 'info', texto: 'Asignado $ ' + this.numero(this.suma) + '. Tiene que coincidir con el total.' }
			}
			let diferencia = Math.round((this.base - this.suma) * 100) / 100
			if (Math.abs(diferencia) <= 0.01) {
				return { tipo: 'ok', texto: 'Distribución completa: $ ' + this.numero(this.base) + '.' }
			}
			return diferencia > 0
				? { tipo: 'falta', texto: 'Falta asignar $ ' + this.numero(diferencia) }
				: { tipo: 'sobra', texto: 'Sobran $ ' + this.numero(Math.abs(diferencia)) }
		},
		/**
		 * Id del documento que se está editando (null en un alta).
		 *
		 * @returns {Number|null}
		 */
		id_del_documento() {
			return this.model && this.model.id ? this.model.id : null
		},
	},
	watch: {
		/* Cada cambio de renglones o de modo se vuelca al modelo. */
		renglones: {
			deep: true,
			handler() {
				this.volcar_al_modelo()
			},
		},
		modo() {
			this.volcar_al_modelo()
		},
		/* Otro documento (o uno nuevo): se arranca de cero y, si ya existe, se trae su distribución. */
		id_del_documento() {
			this.reiniciar()
		},
	},
	created() {
		if (this.habilitado) {
			this.$store.dispatch('cost_center/cargar')
			this.reiniciar()
		}
	},
	methods: {
		/**
		 * Vacía el campo y, si el documento ya existe, carga su distribución guardada.
		 *
		 * @returns {void}
		 */
		reiniciar() {
			let self = this
			this.renglones = []
			this.modo = 'percentage'
			this.tenia_distribucion = false
			this.id_cargado = this.id_del_documento
			if (!this.id_del_documento) {
				return
			}
			let id_pedido = this.id_del_documento
			this.$store.dispatch('cost_center/cargar_distribucion', { tipo: this.tipo, id: id_pedido })
			.then(function(filas) {
				if (self.id_del_documento !== id_pedido || !filas.length) {
					return
				}
				self.tenia_distribucion = true
				self.modo = filas[0].percentage !== null && filas[0].percentage !== undefined ? 'percentage' : 'amount'
				self.renglones = filas.map(function(fila) {
					return {
						clave: proxima_clave++,
						cost_center_id: fila.cost_center_id,
						valor: self.modo == 'percentage' ? Number(fila.percentage) : Number(fila.amount),
					}
				})
			})
		},
		/**
		 * Agrega un renglón vacío.
		 *
		 * @returns {void}
		 */
		agregar() {
			this.renglones.push({ clave: proxima_clave++, cost_center_id: null, valor: '' })
		},
		/**
		 * Quita el renglón de la posición dada.
		 *
		 * @param {Number} index
		 * @returns {void}
		 */
		quitar(index) {
			this.renglones.splice(index, 1)
		},
		/**
		 * Pasa lo cargado al modelo del formulario como `cost_center_allocations`.
		 *
		 * @returns {void}
		 */
		volcar_al_modelo() {
			if (!this.model || !this.habilitado) {
				return
			}
			let self = this
			let filas = []
			this.renglones.forEach(function(renglon) {
				if (renglon.cost_center_id && Number(renglon.valor) > 0) {
					let fila = { cost_center_id: renglon.cost_center_id }
					fila[self.modo == 'percentage' ? 'percentage' : 'amount'] = Number(renglon.valor)
					filas.push(fila)
				}
			})
			if (filas.length) {
				this.$set(this.model, 'cost_center_allocations', filas)
			} else if (this.tenia_distribucion && !this.renglones.length) {
				// Se vació una distribución que existía: `[]` le dice a la API que la borre.
				this.$set(this.model, 'cost_center_allocations', [])
			} else {
				this.$set(this.model, 'cost_center_allocations', undefined)
			}
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Número con coma decimal y punto de miles, sin ceros finales de más.
		 */
		numero(valor) {
			return Number(valor).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
		},
	},
}
</script>
<style lang="sass">
.cc-alloc
	padding: 10px 12px
	border-radius: 10px
	border: 1px solid var(--color-border)
	background: var(--bg-card)

	&__modo
		margin-bottom: 10px

	// La fila envuelve por el ancho del CONTENEDOR (el formulario es una columna angosta): cuando el centro no
	// entra con su ancho minimo, pasa a su propia linea y el valor con el boton de quitar quedan abajo.
	&__fila
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px
		margin-bottom: 8px

	&__centro
		flex: 1 1 200px
		min-width: 180px

	&__valor
		flex: 1 1 130px
		max-width: 200px
		width: auto

	&__quitar
		flex: 0 0 38px
		width: 38px

	&__pie
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px 14px

	&__leyenda
		color: var(--color-text-secondary)
		font-variant-numeric: tabular-nums
		&--ok
			color: var(--bs-success, #28a745)
		&--falta, &--sobra
			color: var(--bs-danger, #dc3545)
</style>
