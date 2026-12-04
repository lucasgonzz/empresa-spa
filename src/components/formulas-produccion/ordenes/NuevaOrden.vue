<template>
	<b-modal
	id="orden-nueva"
	size="xl"
	scrollable
	:title="planificada ? 'Producir la orden planificada N° ' + planificada.run_number : 'Nueva orden de producción'"
	@show="al_abrir">

		<div class="fp-orden">

			<div class="fp-orden__datos">

				<b-form-group
				class="fp-orden__campo fp-orden__campo--ancho"
				label="Fórmula">
					<b-form-select
					v-model="orden.recipe_id"
					:options="opciones_de_formula"
					data-testid="orden-formula"
					@change="al_elegir_formula"></b-form-select>
				</b-form-group>

				<b-form-group
				class="fp-orden__campo"
				label="Unidades a producir">
					<b-form-input
					type="number"
					min="0"
					step="any"
					v-model="orden.amount"
					data-testid="orden-cantidad"></b-form-input>
				</b-form-group>

				<b-form-group
				class="fp-orden__campo"
				label="Fecha de producción">
					<b-form-input
					type="date"
					v-model="orden.production_date"
					data-testid="orden-fecha"></b-form-input>
				</b-form-group>

				<!-- Los depósitos se eligen solo con dos o más sucursales; con una, la API usa la principal. -->
				<template v-if="muestra_sucursales">
					<b-form-group
					class="fp-orden__campo"
					label="Se sacan los insumos de">
						<b-form-select
						v-model="orden.address_id"
						:options="opciones_de_deposito"
						data-testid="orden-deposito-insumos"></b-form-select>
					</b-form-group>

					<b-form-group
					class="fp-orden__campo"
					label="El producto entra en">
						<b-form-select
						v-model="orden.to_address_id"
						:options="opciones_de_deposito"
						data-testid="orden-deposito-producto"></b-form-select>
					</b-form-group>
				</template>

				<b-form-group
				class="fp-orden__campo"
				label="Unidades realmente obtenidas"
				description="Opcional. Dejalo vacío si salió lo esperado.">
					<b-form-input
					type="number"
					min="0"
					step="any"
					v-model="orden.obtained_amount"
					data-testid="orden-obtenida"></b-form-input>
				</b-form-group>

			</div>

			<b-alert
			v-if="error"
			show
			variant="danger"
			data-testid="orden-error">
				{{ error }}
			</b-alert>

			<p
			v-if="!vista_previa"
			class="fp-orden__ayuda">
				Con «Ver qué se va a usar» te mostramos los insumos, los lotes y el costo antes de descontar
				nada del stock.
			</p>

			<vista-previa
			v-else
			:vista_previa="vista_previa"
			:lotes_elegidos="lotes_elegidos"
			:lot_code.sync="orden.lot_code"
			:expiration_date.sync="orden.expiration_date"
			:confirmar_igual.sync="orden.allow_missing_stock"
			@elegir-lote="al_elegir_lote"></vista-previa>

		</div>

		<template #modal-footer>
			<b-button
			variant="outline-secondary"
			@click="$bvModal.hide('orden-nueva')">
				Cancelar
			</b-button>
			<b-button
			variant="outline-primary"
			data-testid="orden-ver-previa"
			:disabled="trabajando"
			@click="pedir_vista_previa">
				Ver qué se va a usar
			</b-button>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="orden-confirmar"
			:disabled="trabajando || !se_puede_confirmar"
			@click="confirmar">
				Confirmar producción
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import VistaPrevia from '@/components/formulas-produccion/ordenes/VistaPrevia'
import {
	armar_payload_orden,
	generar_client_token,
	leer_numero,
	mensaje_de_error,
	normalizar_vista_previa,
	puede_confirmarse,
} from '@/utils/formulas_produccion'

/*
	Orden de producción nueva (modal), en dos pasos con un solo botón visible al pie:
	1. "Ver qué se va a usar": `POST api/production-runs/preview` (no escribe nada) muestra los
	   insumos, los lotes que se proponen (primero el que vence antes, o el que se elija), los
	   faltantes, los avisos de redondeo, el costo y el código y vencimiento del lote del producto.
	2. "Confirmar producción": `POST api/production-runs` descuenta los insumos y da de alta el
	   producto. El `client_token` se genera al abrir el formulario: si se aprieta dos veces o se
	   reintenta tras un corte, la API devuelve la misma orden en vez de producir dos veces.

	Cualquier cambio en los datos de arriba descarta la vista previa: lo que se confirma es siempre
	lo que se vio.

	Eventos:
	- confirmada: se creó la orden (recibe la orden normalizada).

	Con la prop `planificada` el formulario produce esa orden planificada desde pedidos (manda
	`planned_run_id`): la API la cierra en lugar de crear una nueva.
*/
export default {
	components: {
		VistaPrevia,
	},
	props: {
		/* Orden planificada desde pedidos que se va a producir (null: orden nueva común). */
		planificada: {
			default: null,
		},
	},
	data() {
		return {
			/* Lo que se carga en el formulario. */
			orden: this.orden_vacia(),
			/* Vista previa vigente (null: todavía no se pidió o los datos cambiaron). */
			vista_previa: null,
			/* Lote elegido a mano por insumo: { article_id: article_lot_id } (sin clave: automático). */
			lotes_elegidos: {},
			/* Insumos de la fórmula elegida: { article_id: { name, unit_name } }. */
			articulos: {},
			/* Identificador de esta apertura del formulario (evita producir dos veces). */
			client_token: generar_client_token(),
			/* Error de la API o de las validaciones locales. */
			error: '',
			/* Hay un pedido en curso. */
			trabajando: false,
			/* Número de la última vista previa pedida: una respuesta vieja que llega tarde se descarta. */
			secuencia: 0,
		}
	},
	computed: {
		/**
		 * @returns {Array} Fórmulas del store.
		 */
		formulas() {
			return this.$store.state.formulas_produccion.formulas
		},
		/**
		 * @returns {Array} Opciones del select de fórmula.
		 */
		opciones_de_formula() {
			let opciones = [{ value: null, text: 'Elegí una fórmula' }]
			this.formulas.forEach(function(formula) {
				opciones.push({ value: formula.id, text: formula.article_name })
			})
			return opciones
		},
		/**
		 * @returns {Array} Opciones de depósito; "principal" deja que la API elija la sucursal principal.
		 */
		opciones_de_deposito() {
			let opciones = [{ value: null, text: 'Sucursal principal' }]
			this.$store.getters['address/sucursales'].forEach(function(sucursal) {
				opciones.push({ value: sucursal.id, text: sucursal.street })
			})
			return opciones
		},
		/**
		 * @returns {Boolean} Si la vista previa vigente se puede confirmar.
		 */
		se_puede_confirmar() {
			return puede_confirmarse(this.vista_previa, this.orden.allow_missing_stock)
		},
	},
	watch: {
		/* Cambiar cualquiera de estos datos invalida la vista previa que ya se había pedido. */
		'orden.recipe_id'() {
			this.descartar_vista_previa(true)
		},
		'orden.amount'() {
			this.descartar_vista_previa(false)
		},
		'orden.production_date'() {
			this.descartar_vista_previa(false)
		},
		'orden.address_id'() {
			this.descartar_vista_previa(true)
		},
		'orden.to_address_id'() {
			this.descartar_vista_previa(false)
		},
		'orden.obtained_amount'() {
			this.descartar_vista_previa(false)
		},
	},
	methods: {
		/**
		 * Datos de una orden sin completar. La fecha arranca en hoy.
		 *
		 * @returns {Object}
		 */
		orden_vacia() {
			let hoy = new Date()
			let mes = String(hoy.getMonth() + 1).padStart(2, '0')
			let dia = String(hoy.getDate()).padStart(2, '0')
			return {
				recipe_id: null,
				amount: '',
				production_date: hoy.getFullYear() + '-' + mes + '-' + dia,
				address_id: null,
				to_address_id: null,
				obtained_amount: '',
				lot_code: '',
				expiration_date: '',
				allow_missing_stock: false,
				planned_run_id: null,
			}
		},
		/**
		 * Al abrirse el modal: formulario limpio, token nuevo y fórmulas al día.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			this.orden = this.orden_vacia()
			this.vista_previa = null
			this.lotes_elegidos = {}
			this.articulos = {}
			this.error = ''
			this.client_token = generar_client_token()
			this.$store.dispatch('formulas_produccion/cargar_formulas').catch(function() {})
			this.completar_con_la_planificada()
		},
		/**
		 * Producir una planificada: el formulario arranca con la fórmula, la cantidad, la fecha y los
		 * depósitos de la orden, y manda su id para que la API la produzca (no cree otra).
		 *
		 * @returns {void}
		 */
		completar_con_la_planificada() {
			if (!this.planificada) {
				return
			}
			this.orden.recipe_id = this.planificada.recipe_id
			this.orden.amount = this.planificada.planned_amount
			this.orden.production_date = this.planificada.production_date || this.orden.production_date
			this.orden.address_id = this.planificada.address_id || null
			this.orden.to_address_id = this.planificada.to_address_id || null
			this.orden.planned_run_id = this.planificada.id
			this.al_elegir_formula(this.orden.recipe_id)
		},
		/**
		 * Tira la vista previa (y opcionalmente los lotes elegidos, que dependen de la fórmula y del
		 * depósito) porque cambió algún dato.
		 *
		 * @param {Boolean} borrar_lotes Si también se olvidan los lotes elegidos a mano.
		 * @returns {void}
		 */
		descartar_vista_previa(borrar_lotes) {
			this.secuencia++
			this.vista_previa = null
			this.error = ''
			if (borrar_lotes) {
				this.lotes_elegidos = {}
			}
		},
		/**
		 * Se eligió la fórmula: se piden sus insumos para poder ponerles nombre y unidad en la
		 * vista previa.
		 *
		 * @param {Number|null} recipe_id Id de la fórmula.
		 * @returns {void}
		 */
		al_elegir_formula(recipe_id) {
			let self = this
			this.articulos = {}
			if (!recipe_id) {
				return
			}
			this.$store.dispatch('formulas_produccion/cargar_formula', recipe_id)
			.then(function(resultado) {
				let unidades = self.$store.state.unidad_medida.models || []
				let mapa = {}
				resultado.formula.inputs.forEach(function(insumo) {
					let unidad = ''
					unidades.forEach(function(unidad_medida) {
						if (unidad_medida.id == insumo.unidad_medida_id) {
							unidad = unidad_medida.name
						}
					})
					mapa[insumo.article_id] = { name: insumo.name, unit_name: unidad, medida: insumo.medida }
				})
				self.articulos = mapa
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Pide la vista previa con los datos actuales.
		 *
		 * @returns {void}
		 */
		pedir_vista_previa() {
			let self = this
			if (!this.orden.recipe_id) {
				this.error = 'Elegí la fórmula que vas a producir.'
				return
			}
			let cantidad = leer_numero(this.orden.amount)
			if (isNaN(cantidad) || cantidad <= 0) {
				this.error = 'Indicá cuántas unidades querés producir.'
				return
			}
			this.error = ''
			this.trabajando = true
			this.secuencia++
			let secuencia = this.secuencia
			this.$store.dispatch('formulas_produccion/vista_previa_de_orden', armar_payload_orden(this.orden, this.lotes_elegidos, this.client_token))
			.then(function(datos) {
				self.trabajando = false
				if (secuencia != self.secuencia) {
					return
				}
				self.vista_previa = normalizar_vista_previa(datos, self.articulos)
			})
			.catch(function(err) {
				self.trabajando = false
				if (secuencia == self.secuencia) {
					self.vista_previa = null
					self.error = mensaje_de_error(err)
				}
			})
		},
		/**
		 * Se eligió un lote a mano (o "Automático") para un insumo: se recalcula la vista previa.
		 *
		 * @param {Object} eleccion { article_id, article_lot_id } (article_lot_id vacío = automático).
		 * @returns {void}
		 */
		al_elegir_lote(eleccion) {
			if (eleccion.article_lot_id) {
				this.$set(this.lotes_elegidos, eleccion.article_id, eleccion.article_lot_id)
			} else {
				this.$delete(this.lotes_elegidos, eleccion.article_id)
			}
			this.pedir_vista_previa()
		},
		/**
		 * Confirma la producción con lo que se vio en la vista previa.
		 *
		 * @returns {void}
		 */
		confirmar() {
			let self = this
			if (this.trabajando || !this.se_puede_confirmar) {
				return
			}
			this.error = ''
			this.trabajando = true
			this.$store.dispatch('formulas_produccion/confirmar_orden', armar_payload_orden(this.orden, this.lotes_elegidos, this.client_token))
			.then(function(orden) {
				self.trabajando = false
				self.$toast.success('Producción confirmada: orden N° ' + orden.run_number)
				self.$emit('confirmada', orden)
				self.$bvModal.hide('orden-nueva')
			})
			.catch(function(err) {
				self.trabajando = false
				self.error = mensaje_de_error(err)
			})
		},
	},
}
</script>
<style lang="sass">
#orden-nueva
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.fp-orden
	&__datos
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__campo
		flex: 1 1 180px
		min-width: 0
		&--ancho
			flex: 2 1 280px

	&__ayuda
		color: var(--color-text-secondary)
		font-size: 0.9rem
</style>
