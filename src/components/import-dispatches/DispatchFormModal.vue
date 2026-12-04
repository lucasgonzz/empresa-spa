<template>
	<b-modal
	id="importaciones-formulario"
	size="xl"
	:title="despacho ? 'Editar despacho de importación' : 'Nuevo despacho de importación'"
	ok-title="Guardar"
	cancel-title="Cancelar"
	:ok-disabled="enviando"
	scrollable
	@show="al_abrir"
	@ok="guardar">

		<b-alert v-if="errores.length" show variant="danger" data-testid="despacho-errores">
			<div v-for="texto in errores" :key="texto">{{ texto }}</div>
		</b-alert>

		<!-- Cabecera -->
		<div class="despacho-form">
			<b-form-group label="Número del despacho" class="despacho-form__campo">
				<b-form-input v-model="form.number" maxlength="40" data-testid="despacho-numero"></b-form-input>
			</b-form-group>
			<b-form-group label="Fecha del despacho" class="despacho-form__campo">
				<b-form-input type="date" v-model="form.dispatch_date" data-testid="despacho-fecha"></b-form-input>
			</b-form-group>
			<b-form-group label="Proveedor del exterior" class="despacho-form__campo">
				<div v-if="despacho" class="despacho-form__fijo" data-testid="despacho-proveedor-fijo">{{ form.provider_name }}</div>
				<search-component
				v-else
				id="despacho-proveedor"
				model_name="provider"
				:model="modelo_de_proveedor"
				:prop="{key: 'provider_id', text: 'Proveedor del exterior', search_from_api: true}"
				placeholder="Buscar el proveedor"
				search_from_api
				:save_if_not_exist="false"
				@setSelected="al_elegir_proveedor"
				@clearSelected="al_quitar_proveedor"></search-component>
			</b-form-group>
			<b-form-group label="Moneda" class="despacho-form__campo">
				<b-form-select v-model="form.moneda_id" :options="opciones_de_moneda" :disabled="!!despacho" data-testid="despacho-moneda"></b-form-select>
			</b-form-group>
			<b-form-group v-if="form.moneda_id == 2" label="Tipo de cambio del despacho" class="despacho-form__campo">
				<b-form-input type="number" min="0" step="0.0001" v-model="form.exchange_rate" data-testid="despacho-tipo-de-cambio"></b-form-input>
			</b-form-group>
			<b-form-group label="Repartir los gastos por" class="despacho-form__campo">
				<b-form-select v-model="form.allocation_method" :options="opciones_de_reparto" data-testid="despacho-reparto"></b-form-select>
			</b-form-group>
			<b-form-group label="Depósito destino" class="despacho-form__campo">
				<b-form-select v-model="form.address_id" :options="opciones_de_deposito" data-testid="despacho-deposito"></b-form-select>
			</b-form-group>
		</div>

		<!-- Renglones: una tarjeta por artículo (en teléfono se apilan). -->
		<h6 class="despacho-form__titulo">Artículos importados</h6>

		<b-form-group v-if="!despacho" label="Agregar un artículo">
			<search-component
			:key="clave_del_buscador"
			id="despacho-articulo-nuevo"
			model_name="article"
			:model="modelo_de_articulo"
			:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
			placeholder="Buscar un artículo para agregar"
			search_from_api
			:show_selected="false"
			:save_if_not_exist="false"
			@setSelected="al_elegir_articulo"></search-component>
		</b-form-group>

		<p v-if="!form.items.length" class="despacho-form__vacio" data-testid="despacho-sin-renglones">Todavía no agregaste artículos.</p>

		<div v-for="(renglon, i) in form.items" :key="'r' + i" class="despacho-form__tarjeta" :data-testid="'despacho-renglon-' + i">
			<div class="despacho-form__tarjeta-cabecera">
				<strong>{{ renglon.name }}</strong>
				<b-button v-if="!despacho" size="sm" variant="outline-danger" @click="quitar_renglon(i)">Quitar</b-button>
			</div>
			<div class="despacho-form__fila">
				<b-form-group label="Cantidad" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="renglon.amount" :disabled="!!despacho" :data-testid="'despacho-cantidad-' + i"></b-form-input>
				</b-form-group>
				<b-form-group :label="'FOB unitario (' + simbolo_de_moneda + ')'" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.0001" v-model="renglon.fob_unit" :disabled="!!despacho" :data-testid="'despacho-fob-' + i"></b-form-input>
				</b-form-group>
				<b-form-group label="Peso por unidad (kg)" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.0001" v-model="renglon.unit_weight" :data-testid="'despacho-peso-' + i"></b-form-input>
				</b-form-group>
				<b-form-group label="Lote" class="despacho-form__campo-chico">
					<b-form-input v-model="renglon.lot_code" maxlength="60" :data-testid="'despacho-lote-' + i"></b-form-input>
				</b-form-group>
				<b-form-group label="Vencimiento del lote" class="despacho-form__campo-chico">
					<b-form-input type="date" v-model="renglon.lot_expiration_date"></b-form-input>
				</b-form-group>
				<b-form-group label=" " class="despacho-form__campo-chico">
					<b-form-checkbox v-model="renglon.update_cost">Actualizar el costo del artículo</b-form-checkbox>
				</b-form-group>
			</div>
		</div>

		<!-- Gastos -->
		<h6 class="despacho-form__titulo">Gastos del despacho</h6>

		<p class="despacho-form__ayuda">
			El neto de cada gasto es costo y se reparte entre los artículos. El IVA y las percepciones son crédito fiscal (en una cuenta que no recupera IVA, el IVA suma al costo).
		</p>

		<div v-for="(gasto, i) in form.costs" :key="'g' + i" class="despacho-form__tarjeta" :data-testid="'despacho-gasto-' + i">
			<div class="despacho-form__tarjeta-cabecera">
				<strong>{{ etiqueta_tipo_gasto(gasto.type) }}</strong>
				<b-button size="sm" variant="outline-danger" @click="quitar_gasto(i)">Quitar</b-button>
			</div>
			<div class="despacho-form__fila">
				<b-form-group label="Tipo" class="despacho-form__campo-chico">
					<b-form-select v-model="gasto.type" :options="tipos_de_gasto"></b-form-select>
				</b-form-group>
				<b-form-group label="Moneda" class="despacho-form__campo-chico">
					<b-form-select v-model="gasto.moneda_id" :options="opciones_de_moneda"></b-form-select>
				</b-form-group>
				<b-form-group v-if="gasto.moneda_id == 2" :label="form.moneda_id == 1 ? 'Tipo de cambio del gasto' : 'Tipo de cambio (vacío: el del despacho)'" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.0001" v-model="gasto.exchange_rate" :data-testid="'despacho-gasto-tc-' + i"></b-form-input>
				</b-form-group>
				<b-form-group label="Neto (costo)" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="gasto.amount" :data-testid="'despacho-gasto-neto-' + i"></b-form-input>
				</b-form-group>
				<b-form-group label="IVA" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="gasto.vat"></b-form-input>
				</b-form-group>
				<b-form-group label="Percepción de IVA" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="gasto.vat_perception"></b-form-input>
				</b-form-group>
				<b-form-group label="Percepción de Ganancias" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="gasto.income_tax_perception"></b-form-input>
				</b-form-group>
				<b-form-group label="Percepción de IIBB" class="despacho-form__campo-chico">
					<b-form-input type="number" min="0" step="0.01" v-model="gasto.iibb_perception"></b-form-input>
				</b-form-group>
			</div>
		</div>

		<b-button size="sm" variant="outline-primary" data-testid="despacho-agregar-gasto" @click="agregar_gasto">Agregar un gasto</b-button>

		<b-form-group label="Notas" class="despacho-form__notas">
			<b-form-textarea v-model="form.notes" rows="2"></b-form-textarea>
		</b-form-group>

	</b-modal>
</template>
<script>
import { validar_despacho, armar_payload, etiqueta_tipo_gasto, TIPOS_DE_GASTO } from '@/utils/importaciones'
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Alta y edición de un despacho de importación. En una edición los artículos, las cantidades y el FOB no se cambian
	(la API los fija al registrar el despacho): se pueden tocar la cabecera, los gastos y el peso, el lote y
	"actualizar costo" de cada renglón.
*/
export default {
	components: {
		/* Buscador de proveedor y de artículo: es el de common-vue, y hay que registrarlo (no es global). */
		SearchComponent: () => import('@/common-vue/components/search/Index'),
	},
	props: {
		/* Despacho a editar (null: alta). */
		despacho: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Formulario del despacho. */
			form: this.formulario_vacio(),
			/* Modelo del buscador de proveedor (el search-component escribe `provider_id` acá). */
			modelo_de_proveedor: { provider_id: 0 },
			/* Modelo del buscador de artículo. */
			modelo_de_articulo: { article_id: 0 },
			/* Se cambia después de cada alta de renglón para que el buscador vuelva a quedar vacío. */
			clave_del_buscador: 0,
			/* Textos de error de la validación o de la API. */
			errores: [],
			/* Mientras espera la respuesta de la API. */
			enviando: false,
			/* Opciones de moneda. */
			opciones_de_moneda: [
				{ value: 2, text: 'Dólares' },
				{ value: 1, text: 'Pesos' },
			],
			/* Opciones del método de reparto. */
			opciones_de_reparto: [
				{ value: 'value', text: 'Valor FOB' },
				{ value: 'weight', text: 'Peso' },
			],
			/* Tipos de gasto. */
			tipos_de_gasto: TIPOS_DE_GASTO,
		}
	},
	computed: {
		/**
		 * @returns {String} Símbolo de la moneda del despacho.
		 */
		simbolo_de_moneda() {
			return this.form.moneda_id == 2 ? 'u$s' : '$'
		},
		/**
		 * Depósitos del comercio para el selector.
		 *
		 * @returns {Array}
		 */
		opciones_de_deposito() {
			let depositos = (this.$store.state.address && this.$store.state.address.models) || []
			let opciones = [{ value: null, text: 'Elegí el depósito' }]
			depositos.forEach(function(deposito) {
				opciones.push({ value: deposito.id, text: deposito.street })
			})
			return opciones
		},
	},
	methods: {
		etiqueta_tipo_gasto,
		/**
		 * @returns {Object} Formulario de un despacho nuevo: en dólares, reparto por valor y fecha de hoy.
		 */
		formulario_vacio() {
			return {
				number: '',
				dispatch_date: new Date().toISOString().substring(0, 10),
				provider_id: null,
				provider_name: '',
				moneda_id: 2,
				exchange_rate: '',
				allocation_method: 'value',
				address_id: null,
				notes: '',
				items: [],
				costs: [],
			}
		},
		/**
		 * Al abrir: un alta parte de cero; una edición pide el despacho completo a la API.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let self = this
			this.errores = []
			this.enviando = false
			this.form = this.formulario_vacio()
			this.modelo_de_proveedor = { provider_id: 0 }
			this.clave_del_buscador++
			if (!this.despacho) {
				return
			}
			this.$store.commit('auth/setMessage', 'Cargando el despacho')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('import-dispatches/' + this.despacho.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.llenar_desde_la_api(res.data.model)
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.errores = [mensaje_de_error(err)]
			})
		},
		/**
		 * Carga el formulario con el despacho que devuelve la API.
		 *
		 * @param {Object} modelo Despacho con `items` y `costs`.
		 * @returns {void}
		 */
		llenar_desde_la_api(modelo) {
			let renglones = []
			;(modelo.items || []).forEach(function(renglon) {
				renglones.push({
					id: renglon.id,
					article_id: renglon.article_id,
					name: renglon.article ? renglon.article.name : '#' + renglon.article_id,
					amount: renglon.amount,
					fob_unit: renglon.fob_unit,
					unit_weight: renglon.unit_weight,
					lot_code: renglon.lot_code || '',
					lot_expiration_date: renglon.lot_expiration_date ? String(renglon.lot_expiration_date).substring(0, 10) : '',
					update_cost: !!Number(renglon.update_cost),
				})
			})
			this.form = {
				number: modelo.number,
				dispatch_date: String(modelo.dispatch_date).substring(0, 10),
				provider_id: modelo.provider_id,
				provider_name: modelo.provider ? modelo.provider.name : '',
				moneda_id: modelo.moneda_id,
				exchange_rate: modelo.exchange_rate,
				allocation_method: modelo.allocation_method,
				address_id: modelo.address_id,
				notes: modelo.notes || '',
				items: renglones,
				costs: modelo.costs || [],
			}
		},
		/**
		 * Se eligió el proveedor del exterior en el buscador.
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_proveedor(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			this.form.provider_id = resultado.model.id
			this.form.provider_name = resultado.model.name
		},
		/**
		 * Se limpió el buscador de proveedor.
		 *
		 * @returns {void}
		 */
		al_quitar_proveedor() {
			this.form.provider_id = null
			this.form.provider_name = ''
		},
		/**
		 * Agrega el artículo elegido como un renglón (con su peso precargado).
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_articulo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			let articulo = resultado.model
			let ya_esta = this.form.items.some(function(renglon) {
				return renglon.article_id == articulo.id
			})
			if (ya_esta) {
				this.$toast.warning(articulo.name + ' ya está en el despacho')
				this.clave_del_buscador++
				return
			}
			this.form.items.push({
				article_id: articulo.id,
				name: articulo.name,
				amount: '',
				fob_unit: '',
				unit_weight: articulo.peso ? articulo.peso : '',
				lot_code: '',
				lot_expiration_date: '',
				update_cost: true,
			})
			this.clave_del_buscador++
		},
		/**
		 * @param {Number} indice Posición del renglón.
		 * @returns {void}
		 */
		quitar_renglon(indice) {
			this.form.items.splice(indice, 1)
		},
		/**
		 * Agrega un gasto vacío (flete por defecto, en pesos).
		 *
		 * @returns {void}
		 */
		agregar_gasto() {
			this.form.costs.push({
				type: 'freight',
				description: '',
				provider_id: null,
				moneda_id: 1,
				exchange_rate: '',
				amount: '',
				vat: '',
				vat_perception: '',
				income_tax_perception: '',
				iibb_perception: '',
			})
		},
		/**
		 * @param {Number} indice Posición del gasto.
		 * @returns {void}
		 */
		quitar_gasto(indice) {
			this.form.costs.splice(indice, 1)
		},
		/**
		 * Valida y guarda. No cierra el modal si hay errores.
		 *
		 * @param {Object} evento Evento de b-modal.
		 * @returns {void}
		 */
		guardar(evento) {
			let self = this
			evento.preventDefault()
			this.errores = validar_despacho(this.form)
			if (this.errores.length) {
				return
			}
			this.enviando = true
			this.$store.commit('auth/setMessage', 'Guardando el despacho')
			this.$store.commit('auth/setLoading', true)
			let payload = armar_payload(this.form)
			let pedido = this.despacho
				? this.$api.put('import-dispatches/' + this.despacho.id, payload, { skip_global_error_event: true, skip_global_validation_toast: true })
				: this.$api.post('import-dispatches', payload, { skip_global_error_event: true, skip_global_validation_toast: true })
			pedido
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.$emit('guardado')
				self.$bvModal.hide('importaciones-formulario')
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.errores = [mensaje_de_error(err)]
			})
		},
	},
}
</script>
<style lang="sass">
.despacho-form
	display: flex
	flex-wrap: wrap
	gap: 0 16px

	&__campo
		flex: 1 1 220px

	&__campo-chico
		flex: 1 1 140px

	&__fijo
		padding: 6px 0
		font-weight: 600

	&__titulo
		margin: 16px 0 8px

	&__ayuda, &__vacio
		color: var(--color-text-secondary)
		font-size: .85rem

	&__tarjeta
		border: 1px solid var(--color-border, #dee2e6)
		border-radius: 6px
		padding: 10px 12px
		margin-bottom: 10px

	&__tarjeta-cabecera
		display: flex
		justify-content: space-between
		align-items: center
		margin-bottom: 6px

	&__fila
		display: flex
		flex-wrap: wrap
		gap: 0 12px

	&__notas
		margin-top: 12px
</style>
