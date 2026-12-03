<template>
	<b-modal
	id="remito-muestra"
	size="xl"
	scrollable
	title="Remito de muestra"
	@show="al_abrir">

		<div class="remito-muestra">

			<p class="remito-muestra__ayuda">
				Una muestra baja el stock pero no es una venta: no genera deuda ni factura y no tiene valor
				comercial. Si usás contabilidad, el costo va a «Muestras sin cargo».
			</p>

			<b-alert
			v-if="error"
			show
			variant="danger"
			data-testid="muestra-error">
				{{ error }}
			</b-alert>

			<div class="remito-muestra__datos">

				<!-- A quién va: un cliente cargado, o el nombre de quien la recibe (una feria, un contacto nuevo). -->
				<b-form-group
				class="remito-muestra__campo"
				label="Para">
					<b-form-radio-group
					v-model="destino"
					:options="opciones_de_destino"
					buttons
					button-variant="outline-secondary"
					size="sm"
					data-testid="muestra-destino"></b-form-radio-group>
				</b-form-group>

				<b-form-group
				v-if="destino == 'cliente'"
				class="remito-muestra__campo remito-muestra__campo--ancho"
				label="Cliente">
					<search-component
					:key="'cliente-' + clave_de_buscadores"
					id="remito-muestra-cliente"
					model_name="client"
					:model="modelo_de_cliente"
					:prop="{key: 'client_id', text: 'Cliente', search_from_api: true}"
					placeholder="Buscar un cliente"
					search_from_api
					:save_if_not_exist="false"
					@setSelected="al_elegir_cliente"
					@clearSelected="client_id = null"></search-component>
				</b-form-group>

				<b-form-group
				v-else
				class="remito-muestra__campo remito-muestra__campo--ancho"
				label="Nombre de quien la recibe">
					<b-form-input
					v-model="recipient_name"
					maxlength="120"
					placeholder="Ej.: Feria Expo Helado"
					data-testid="muestra-destinatario"></b-form-input>
				</b-form-group>

				<!-- Los depósitos se eligen solo con dos o más sucursales; con una, sale de la principal. -->
				<b-form-group
				v-if="muestra_sucursales"
				class="remito-muestra__campo"
				label="Sale del depósito">
					<b-form-select
					v-model="address_id"
					:options="opciones_de_deposito"
					data-testid="muestra-deposito"
					@change="al_cambiar_deposito"></b-form-select>
				</b-form-group>

			</div>

			<b-form-group
			class="remito-muestra__buscador"
			label="Agregar un artículo">
				<search-component
				:key="'articulo-' + clave_de_buscadores"
				id="remito-muestra-articulo"
				model_name="article"
				:model="modelo_de_articulo"
				:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
				placeholder="Buscar un artículo para agregar"
				search_from_api
				:show_selected="false"
				:save_if_not_exist="false"
				@setSelected="al_elegir_articulo"></search-component>
			</b-form-group>

			<p
			v-if="!lineas.length"
			class="remito-muestra__vacio"
			data-testid="muestra-sin-renglones">
				Todavía no agregaste artículos.
			</p>

			<lineas-del-remito
			v-else
			:lineas="lineas"
			modo="muestra"
			:address_id="deposito_para_lotes"
			:con_lotes="con_lotes"
			@cambiar-cantidad="al_cambiar_cantidad"
			@cambiar-lotes="al_cambiar_lotes"
			@volver-a-la-propuesta="proponer_lotes_de_una"
			@quitar="quitar"></lineas-del-remito>

			<b-form-group
			class="m-t-15"
			label="Observaciones">
				<b-form-input
				v-model="observaciones"
				maxlength="250"
				placeholder="Opcional"
				data-testid="muestra-observaciones"></b-form-input>
			</b-form-group>

			<b-alert
			v-for="(problema, indice) in problemas_visibles"
			:key="'problema-' + indice"
			show
			variant="warning"
			class="remito-muestra__problema"
			data-testid="muestra-problema">
				{{ problema }}
			</b-alert>

		</div>

		<template #modal-footer>
			<b-button
			variant="outline-secondary"
			@click="$bvModal.hide('remito-muestra')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="muestra-emitir"
			:disabled="trabajando || problemas.length > 0"
			@click="emitir">
				Emitir muestra
			</b-button>
		</template>

	</b-modal>
</template>
<script>
// Buscador de common-vue y tabla de renglones: se importan directo y se registran (un tag sin
// registrar compila y no se ve). El modal se abre desde afuera ($bvModal.show).
import SearchComponent from '@/common-vue/components/search/Index'
import LineasDelRemito from '@/components/remitos/modal-venta/LineasDelRemito'
import {
	TIPO_MUESTRA,
	aplicar_propuesta_a_linea,
	armar_payload_remito,
	cantidad_de_renglon,
	clave_de_renglon,
	generar_client_token,
	mensaje_de_error,
	pedir_propuesta_fefo,
	problemas_del_remito,
} from '@/utils/remitos'

/*
	Remito de muestra (extensión `remitos_entregas` + permiso `remitos.muestras`): baja stock de los
	artículos que se regalan o se dejan para probar, sin venta, sin deuda y sin factura.

	Va a un cliente o a quien se escriba (una feria, un contacto nuevo). Si hay varias sucursales hay
	que elegir de qué depósito sale. Si el artículo usa lotes, se propone el que vence antes y se
	puede cambiar, igual que en el remito de una venta.

	`POST api/delivery-notes` con `type: 'sample'`. El `client_token` se genera al abrir el modal: si se
	aprieta dos veces, la API devuelve la misma muestra. Los 422 se muestran acá adentro.

	Eventos:
	- emitida: se emitió la muestra (recibe el remito).
*/
export default {
	components: {
		SearchComponent,
		LineasDelRemito,
	},
	data() {
		return {
			/* A quién va: 'cliente' | 'otro'. */
			destino: 'cliente',
			/* Cliente elegido. */
			client_id: null,
			/* Nombre de quien la recibe cuando no es un cliente. */
			recipient_name: '',
			/* Depósito de salida (null: el principal, o sin elegir cuando hay varios). */
			address_id: null,
			/* Observaciones del remito. */
			observaciones: '',
			/* Renglones (artículo y cantidad, con sus lotes si los usa). */
			lineas: [],
			/* Modelos de los buscadores (el search-component escribe el id acá). */
			modelo_de_cliente: { client_id: 0 },
			modelo_de_articulo: { article_id: 0 },
			/* Se cambia al abrir y después de cada alta para que los buscadores queden vacíos. */
			clave_de_buscadores: 0,
			/* Identificador de esta emisión (evita descontar dos veces). */
			client_token: generar_client_token(),
			/* Error de la API. */
			error: '',
			/* Se está emitiendo. */
			trabajando: false,
		}
	},
	computed: {
		/**
		 * @returns {Boolean} Si el comercio controla lotes y vencimientos.
		 */
		con_lotes() {
			return !!this.hasExtencion('lotes_vencimientos')
		},
		/**
		 * @returns {Array} Opciones de "Para".
		 */
		opciones_de_destino() {
			return [
				{ value: 'cliente', text: 'Un cliente' },
				{ value: 'otro', text: 'Otra persona' },
			]
		},
		/**
		 * @returns {Array} Opciones del select de depósito: hay que elegir uno.
		 */
		opciones_de_deposito() {
			let opciones = [{ value: null, text: 'Elegí un depósito' }]
			this.$store.getters['address/sucursales'].forEach(function(sucursal) {
				opciones.push({ value: sucursal.id, text: sucursal.street })
			})
			return opciones
		},
		/**
		 * @returns {Number|null} Depósito para pedir lotes: el elegido o, sin sucursales, la principal que decide la API.
		 */
		deposito_para_lotes() {
			return this.address_id ? this.address_id : null
		},
		/**
		 * @returns {Array} Textos de lo que hay que corregir antes de emitir.
		 */
		problemas() {
			let problemas = []
			if (this.destino == 'cliente' && !this.client_id) {
				problemas.push('Elegí el cliente al que va la muestra.')
			}
			if (this.destino == 'otro' && String(this.recipient_name).trim() === '') {
				problemas.push('Escribí el nombre de quien recibe la muestra.')
			}
			if (this.muestra_sucursales && !this.address_id) {
				problemas.push('Elegí el depósito de donde sale la muestra.')
			}
			return problemas.concat(problemas_del_remito(this.lineas))
		},
		/**
		 * @returns {Array} Los avisos que se muestran: mientras no hay artículos alcanza con el texto de "todavía no agregaste".
		 */
		problemas_visibles() {
			let self = this
			return this.problemas.filter(function(problema) {
				return !(self.lineas.length == 0 && problema == 'El remito no tiene ningún renglón con cantidad.')
			})
		},
	},
	methods: {
		/**
		 * Al abrirse el modal: todo limpio y token nuevo.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			this.destino = 'cliente'
			this.client_id = null
			this.recipient_name = ''
			this.address_id = null
			this.observaciones = ''
			this.lineas = []
			this.error = ''
			this.clave_de_buscadores++
			this.client_token = generar_client_token()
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
		 * Se eligió un cliente en el buscador.
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_cliente(resultado) {
			this.client_id = resultado && resultado.model ? resultado.model.id : null
		},
		/**
		 * Se eligió un artículo: entra como un renglón más (o se avisa que ya estaba).
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_articulo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			let articulo = resultado.model
			let clave = clave_de_renglon(articulo.id, null)
			if (this.posicion_de(clave) != -1) {
				this.$toast.warning(articulo.name + ' ya está en la muestra')
				this.clave_de_buscadores++
				return
			}
			let linea = {
				clave: clave,
				article_id: articulo.id,
				article_variant_id: null,
				name: articulo.name,
				ordered: 0,
				delivered: 0,
				pending: null,
				usa_lotes: !!articulo.usa_lotes,
				price: null,
				amount: '1',
				lots: [],
				lots_manual: false,
				faltante_de_lotes: 0,
			}
			this.lineas.push(linea)
			this.clave_de_buscadores++
			this.proponer_lotes_de_una(clave)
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
		 * Saca un renglón.
		 *
		 * @param {String} clave Clave del renglón.
		 * @returns {void}
		 */
		quitar(clave) {
			this.lineas = this.lineas.filter(function(linea) {
				return linea.clave != clave
			})
		},
		/**
		 * ¿A este renglón hay que proponerle lotes?
		 *
		 * @param {Object} linea Renglón.
		 * @returns {Boolean}
		 */
		necesita_lotes(linea) {
			return this.con_lotes && linea.usa_lotes && cantidad_de_renglon(linea) > 0
		},
		/**
		 * Propone los lotes (el que vence antes) de un renglón y los aplica. Si mientras tanto cambió la
		 * cantidad, la respuesta vieja se descarta.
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
			let cantidad = cantidad_de_renglon(this.lineas[posicion])
			let article_id = this.lineas[posicion].article_id
			this.iniciar_carga('Buscando los lotes que vencen antes')
			pedir_propuesta_fefo(this.$api, article_id, this.deposito_para_lotes, cantidad)
			.then(function(res) {
				self.terminar_carga()
				let actual = self.posicion_de(clave)
				if (actual == -1 || cantidad_de_renglon(self.lineas[actual]) != cantidad) {
					return
				}
				self.$set(self.lineas, actual, aplicar_propuesta_a_linea(self.lineas[actual], res.data))
			})
			.catch(function(err) {
				console.log(err)
				self.terminar_carga()
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Cambió la cantidad de un renglón. Al terminar de escribir, si los lotes son la propuesta del
		 * sistema, se la recalcula para la cantidad nueva.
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
		 * Cambió el depósito de salida: las propuestas de lote ya no valen y se piden de nuevo.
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
				self.lineas.forEach(function(linea) {
					self.proponer_lotes_de_una(linea.clave)
				})
			})
		},
		/**
		 * Emite la muestra.
		 *
		 * @returns {void}
		 */
		emitir() {
			let self = this
			if (this.trabajando || this.problemas.length) {
				return
			}
			this.error = ''
			this.trabajando = true
			this.iniciar_carga('Emitiendo el remito de muestra')
			let payload = armar_payload_remito({
				type: TIPO_MUESTRA,
				client_id: this.destino == 'cliente' ? this.client_id : null,
				recipient_name: this.destino == 'otro' ? this.recipient_name : '',
				address_id: this.address_id,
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
				self.$toast.success('Remito de muestra N° ' + (remito ? remito.num : '') + ' emitido')
				self.$emit('emitida', remito)
				self.$bvModal.hide('remito-muestra')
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
#remito-muestra
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.remito-muestra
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

	&__vacio
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__problema
		margin-top: 8px
		margin-bottom: 0
</style>
