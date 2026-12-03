<template>
	<b-modal
	id="remitos-venta"
	size="xl"
	scrollable
	:title="titulo"
	@show="al_abrir">

		<div class="remito-venta">

			<p class="remito-venta__ayuda">
				El stock baja con cada remito, por lo que realmente entregás. Cargá cuánto llevás en este
				remito (por defecto, lo que falta) y emitilo: las unidades que queden pendientes se entregan
				después con otro remito.
			</p>

			<b-alert
			v-if="error"
			show
			variant="danger"
			data-testid="remito-error">
				{{ error }}
			</b-alert>

			<div
			v-if="cargando && !lineas.length"
			class="text-center m-t-20 m-b-20">
				<b-spinner></b-spinner>
			</div>

			<b-alert
			v-else-if="cargado && !lineas.length"
			show
			variant="info"
			data-testid="remito-sin-renglones">
				Esta venta no tiene artículos para remitir.
			</b-alert>

			<template v-else-if="lineas.length">

				<b-alert
				v-if="!queda_pendiente"
				show
				variant="success"
				data-testid="remito-completo">
					Esta venta ya se entregó completa: no queda nada por remitir.
				</b-alert>

				<div class="remito-venta__datos">

					<!-- Los depósitos se eligen solo con dos o más sucursales; con una, sale de la principal. -->
					<b-form-group
					v-if="muestra_sucursales"
					class="remito-venta__campo"
					label="Sale del depósito">
						<b-form-select
						v-model="address_id"
						:options="opciones_de_deposito"
						data-testid="remito-deposito"
						@change="al_cambiar_deposito"></b-form-select>
					</b-form-group>

					<b-form-group
					class="remito-venta__campo remito-venta__campo--ancho"
					label="Observaciones">
						<b-form-input
						v-model="observaciones"
						maxlength="250"
						placeholder="Opcional"
						data-testid="remito-observaciones"></b-form-input>
					</b-form-group>

					<b-form-group
					class="remito-venta__campo"
					label="Precios">
						<b-form-checkbox
						v-model="con_precios"
						switch
						data-testid="remito-con-precios">
							Con precios
						</b-form-checkbox>
					</b-form-group>

				</div>

				<lineas-del-remito
				:lineas="lineas"
				modo="venta"
				:address_id="deposito_para_lotes"
				:con_lotes="con_lotes"
				@cambiar-cantidad="al_cambiar_cantidad"
				@cambiar-lotes="al_cambiar_lotes"
				@volver-a-la-propuesta="proponer_lotes_de_una"></lineas-del-remito>

				<div
				v-if="con_precios && total > 0"
				class="remito-venta__total"
				data-testid="remito-total">
					<span>Total del remito</span>
					<strong>{{ total_en_pesos }}</strong>
				</div>

				<!-- Lo que hay que corregir antes de emitir: el mismo texto que da la API. -->
				<b-alert
				v-for="(problema, indice) in problemas_visibles"
				:key="'problema-' + indice"
				show
				variant="warning"
				class="remito-venta__problema"
				data-testid="remito-problema">
					{{ problema }}
				</b-alert>

			</template>

			<remitos-emitidos
			:remitos="remitos"
			@anulado="recargar"></remitos-emitidos>

		</div>

		<template #modal-footer>
			<b-button
			variant="outline-secondary"
			@click="$bvModal.hide('remitos-venta')">
				Cerrar
			</b-button>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="remito-emitir"
			:disabled="trabajando || cargando || !se_puede_emitir"
			@click="emitir">
				Emitir remito
			</b-button>
		</template>

	</b-modal>
</template>
<script>
// Los componentes que se usan dentro de este modal se importan directo (no async) y se registran:
// un tag sin registrar compila y no se ve. El modal se abre desde afuera ($bvModal.show).
import LineasDelRemito from '@/components/remitos/modal-venta/LineasDelRemito'
import RemitosEmitidos from '@/components/remitos/modal-venta/RemitosEmitidos'
import {
	aplicar_propuesta_a_linea,
	armar_payload_remito,
	cantidad_de_renglon,
	generar_client_token,
	mensaje_de_error,
	normalizar_renglones_de_venta,
	pedir_propuesta_fefo,
	problemas_del_remito,
	total_con_precios,
} from '@/utils/remitos'
import { formatear_plata } from '@/utils/formulas_produccion'

/*
	Remitos de una venta que se entrega por remitos (`uses_delivery_notes = 1`): tabla de pedido,
	remitido y pendiente por artículo, con lo que lleva este remito y, si el artículo usa lotes, de qué
	lote sale (la propuesta del sistema es el que vence antes, y se puede cambiar). Debajo, los remitos
	ya emitidos con imprimir (con o sin precios) y anular.

	- `GET api/delivery-notes/sale/{id}`: pedido, remitido y pendiente por artículo y los remitos.
	- `POST api/delivery-notes`: emite el remito. El `client_token` se genera al abrir el modal y al
	  terminar cada emisión: si se aprieta dos veces o se reintenta tras un corte, la API devuelve el
	  mismo remito en vez de descontar dos veces.

	Los errores de negocio (422) se muestran acá adentro, no con el cartel global.

	Props:
	- sale: la venta { id, num, address_id }. Hace falta antes de abrir el modal.

	Eventos:
	- emitido: se emitió un remito (recibe el remito).
*/
export default {
	components: {
		LineasDelRemito,
		RemitosEmitidos,
	},
	props: {
		sale: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Renglones de la tabla (ver `normalizar_renglones_de_venta`). */
			lineas: [],
			/* Remitos que ya tiene la venta. */
			remitos: [],
			/* Depósito de salida (null: el de la venta). */
			address_id: null,
			/* Si el remito se imprime con precios. */
			con_precios: true,
			/* Observaciones del remito. */
			observaciones: '',
			/* Identificador de esta emisión (evita descontar dos veces). */
			client_token: generar_client_token(),
			/* Error de la API o de las validaciones locales. */
			error: '',
			/* Se está pidiendo la venta. */
			cargando: false,
			/* Ya se pidió la venta al menos una vez. */
			cargado: false,
			/* Se está emitiendo el remito. */
			trabajando: false,
		}
	},
	computed: {
		/**
		 * @returns {String} Título del modal con el número de la venta.
		 */
		titulo() {
			let numero = this.sale && (this.sale.num || this.sale.id)
			return numero ? 'Remitos de la venta N° ' + numero : 'Remitos de la venta'
		},
		/**
		 * @returns {Boolean} Si el comercio controla lotes y vencimientos.
		 */
		con_lotes() {
			return !!this.hasExtencion('lotes_vencimientos')
		},
		/**
		 * @returns {Array} Opciones del select de depósito.
		 */
		opciones_de_deposito() {
			let opciones = [{ value: null, text: 'El de la venta' }]
			this.$store.getters['address/sucursales'].forEach(function(sucursal) {
				opciones.push({ value: sucursal.id, text: sucursal.street })
			})
			return opciones
		},
		/**
		 * @returns {Number|null} Depósito para pedir lotes: el elegido o, si no, el de la venta.
		 */
		deposito_para_lotes() {
			if (this.address_id) {
				return this.address_id
			}
			return this.sale && this.sale.address_id ? this.sale.address_id : null
		},
		/**
		 * @returns {Boolean} Si algún artículo todavía tiene unidades por remitir.
		 */
		queda_pendiente() {
			return this.lineas.some(function(linea) {
				return linea.pending > 0
			})
		},
		/**
		 * @returns {Array} Textos de lo que hay que corregir antes de emitir.
		 */
		problemas() {
			return problemas_del_remito(this.lineas)
		},
		/**
		 * @returns {Array} Los problemas que se muestran: si ya no queda nada por remitir no tiene
		 *          sentido avisar que el remito no lleva nada.
		 */
		problemas_visibles() {
			return this.queda_pendiente ? this.problemas : []
		},
		/**
		 * @returns {Boolean} Si el remito se puede emitir.
		 */
		se_puede_emitir() {
			return this.queda_pendiente && this.problemas.length == 0
		},
		/**
		 * @returns {Number} Total del remito con los precios de la venta.
		 */
		total() {
			return total_con_precios(this.lineas)
		},
		/**
		 * @returns {String} Total en pesos.
		 */
		total_en_pesos() {
			return formatear_plata(this.total)
		},
	},
	methods: {
		/**
		 * Al abrirse el modal: datos limpios, token nuevo y venta al día.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			this.lineas = []
			this.remitos = []
			this.address_id = null
			this.con_precios = true
			this.observaciones = ''
			this.error = ''
			this.cargado = false
			this.client_token = generar_client_token()
			this.cargar()
		},
		/**
		 * Marca el inicio de un pedido en el indicador global de carga.
		 *
		 * @param {String} mensaje Qué se está haciendo.
		 * @returns {void}
		 */
		iniciar_carga(mensaje) {
			this.$store.commit('auth/setMessage', mensaje)
			this.$store.commit('auth/setLoading', true)
		},
		/**
		 * Apaga el indicador global de carga.
		 *
		 * @returns {void}
		 */
		terminar_carga() {
			this.$store.commit('auth/setLoading', false)
			this.$store.commit('auth/setMessage', '')
		},
		/**
		 * Pide pedido, remitido y pendiente de la venta y sus remitos. Después propone los lotes de
		 * los renglones que los usan.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.cargando = true
			this.iniciar_carga('Cargando los remitos de la venta')
			this.$api.get('delivery-notes/sale/' + this.sale.id, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.terminar_carga()
				self.cargando = false
				self.cargado = true
				self.lineas = normalizar_renglones_de_venta(res.data)
				self.remitos = res.data.delivery_notes || []
				self.proponer_lotes_de_todas()
			})
			.catch(function(err) {
				console.log(err)
				self.terminar_carga()
				self.cargando = false
				self.cargado = true
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Vuelve a pedir la venta después de anular un remito.
		 *
		 * @returns {void}
		 */
		recargar() {
			this.error = ''
			this.cargar()
		},
		/**
		 * @param {String} clave Clave del renglón.
		 * @returns {Number} Posición del renglón en la tabla, o -1.
		 */
		posicion_de(clave) {
			let posicion = -1
			this.lineas.forEach(function(linea, indice) {
				if (linea.clave == clave) {
					posicion = indice
				}
			})
			return posicion
		},
		/**
		 * ¿A este renglón hay que proponerle lotes? Si el artículo los usa, el comercio los controla
		 * y el renglón lleva algo.
		 *
		 * @param {Object} linea Renglón.
		 * @returns {Boolean}
		 */
		necesita_lotes(linea) {
			return this.con_lotes && linea.usa_lotes && cantidad_de_renglon(linea) > 0
		},
		/**
		 * Propone los lotes (el que vence antes) de todos los renglones que los usan, en un solo
		 * pedido de carga.
		 *
		 * @returns {void}
		 */
		proponer_lotes_de_todas() {
			let self = this
			let pendientes = this.lineas.filter(function(linea) {
				return self.necesita_lotes(linea)
			})
			if (!pendientes.length) {
				return
			}
			let pedidos = []
			pendientes.forEach(function(linea) {
				pedidos.push(self.pedir_propuesta(linea))
			})
			this.iniciar_carga('Buscando los lotes que vencen antes')
			Promise.all(pedidos)
			.then(function() {
				self.terminar_carga()
			})
			.catch(function() {
				self.terminar_carga()
			})
		},
		/**
		 * Propone los lotes de un renglón (botón "Volver a la propuesta" o cambio de cantidad).
		 *
		 * @param {String} clave Clave del renglón.
		 * @returns {void}
		 */
		proponer_lotes_de_una(clave) {
			let self = this
			let posicion = this.posicion_de(clave)
			if (posicion == -1 || !this.necesita_lotes(this.lineas[posicion])) {
				return
			}
			this.iniciar_carga('Buscando los lotes que vencen antes')
			this.pedir_propuesta(this.lineas[posicion])
			.then(function() {
				self.terminar_carga()
			})
			.catch(function() {
				self.terminar_carga()
			})
		},
		/**
		 * Pide la propuesta FEFO de un renglón y la aplica. Si mientras tanto cambió la cantidad, la
		 * respuesta vieja se descarta.
		 *
		 * @param {Object} linea Renglón.
		 * @returns {Promise} Siempre resuelve (un error queda como aviso del renglón).
		 */
		pedir_propuesta(linea) {
			let self = this
			let cantidad = cantidad_de_renglon(linea)
			return pedir_propuesta_fefo(this.$api, linea.article_id, this.deposito_para_lotes, cantidad)
			.then(function(res) {
				let posicion = self.posicion_de(linea.clave)
				if (posicion == -1 || cantidad_de_renglon(self.lineas[posicion]) != cantidad) {
					return
				}
				self.$set(self.lineas, posicion, aplicar_propuesta_a_linea(self.lineas[posicion], res.data))
			})
			.catch(function(err) {
				console.log(err)
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Cambió la cantidad de un renglón. Mientras se escribe sólo se guarda; al terminar (perder el
		 * foco), si los lotes son la propuesta del sistema, se la recalcula para la cantidad nueva.
		 *
		 * @param {Object} cambio { clave, amount, confirmado }
		 * @returns {void}
		 */
		al_cambiar_cantidad(cambio) {
			let posicion = this.posicion_de(cambio.clave)
			if (posicion == -1) {
				return
			}
			let linea = Object.assign({}, this.lineas[posicion], { amount: cambio.amount })
			this.$set(this.lineas, posicion, linea)
			if (cambio.confirmado && !linea.lots_manual) {
				this.proponer_lotes_de_una(cambio.clave)
			}
		},
		/**
		 * Se eligieron lotes a mano para un renglón: deja de ser la propuesta del sistema.
		 *
		 * @param {Object} cambio { clave, lots }
		 * @returns {void}
		 */
		al_cambiar_lotes(cambio) {
			let posicion = this.posicion_de(cambio.clave)
			if (posicion == -1) {
				return
			}
			this.$set(this.lineas, posicion, Object.assign({}, this.lineas[posicion], {
				lots: cambio.lots,
				lots_manual: true,
				faltante_de_lotes: 0,
			}))
		},
		/**
		 * Cambió el depósito de salida: las propuestas de lote ya no valen.
		 *
		 * @returns {void}
		 */
		al_cambiar_deposito() {
			let self = this
			let sin_lotes = []
			this.lineas.forEach(function(linea) {
				sin_lotes.push(Object.assign({}, linea, { lots: [], lots_manual: false, faltante_de_lotes: 0 }))
			})
			this.lineas = sin_lotes
			this.$nextTick(function() {
				self.proponer_lotes_de_todas()
			})
		},
		/**
		 * Emite el remito con lo cargado en la tabla.
		 *
		 * @returns {void}
		 */
		emitir() {
			let self = this
			if (this.trabajando || !this.se_puede_emitir) {
				return
			}
			this.error = ''
			this.trabajando = true
			this.iniciar_carga('Emitiendo el remito')
			let payload = armar_payload_remito({
				type: 'delivery',
				sale_id: this.sale.id,
				address_id: this.address_id,
				with_prices: this.con_precios,
				observations: this.observaciones,
				client_token: this.client_token,
				lineas: this.lineas,
			})
			this.$api.post('delivery-notes', payload, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.trabajando = false
				self.terminar_carga()
				let remito = res.data.model
				self.$toast.success('Remito N° ' + (remito ? remito.num : '') + ' emitido')
				self.$emit('emitido', remito)
				/* Remito nuevo, token nuevo: el que se usó ya quedó asociado al remito emitido. */
				self.client_token = generar_client_token()
				self.observaciones = ''
				self.cargar()
			})
			.catch(function(err) {
				console.log(err)
				self.trabajando = false
				self.terminar_carga()
				self.error = mensaje_de_error(err)
			})
		},
	},
}
</script>
<style lang="sass">
#remitos-venta
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.remito-venta
	&__ayuda
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__datos
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__campo
		flex: 1 1 180px
		min-width: 0
		&--ancho
			flex: 2 1 280px

	&__total
		display: flex
		justify-content: flex-end
		gap: 24px
		margin-top: 12px
		color: var(--color-text-secondary)
		strong
			color: var(--color-text-primary)
			font-size: 1.1rem

	&__problema
		margin-top: 8px
		margin-bottom: 0
</style>
