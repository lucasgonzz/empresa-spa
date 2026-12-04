<template>
	<b-modal
	id="transferencia-nueva"
	title="Nueva transferencia"
	size="lg"
	hide-footer
	@show="reiniciar">

		<b-alert v-if="error" show variant="danger" data-testid="transferencia-nueva-error">{{ error }}</b-alert>

		<b-row>
			<b-col cols="12" md="6">
				<b-form-group label="Desde (quien envía)">
					<b-form-select v-model="from_address_id" :options="opciones_de_sucursales" data-testid="transferencia-origen"></b-form-select>
				</b-form-group>
			</b-col>
			<b-col cols="12" md="6">
				<b-form-group label="Hacia (quien recibe)">
					<b-form-select v-model="to_address_id" :options="opciones_de_sucursales" data-testid="transferencia-destino"></b-form-select>
				</b-form-group>
			</b-col>
		</b-row>

		<!-- El buscador de artículos es el de siempre (common-vue); acá solo se consume. -->
		<b-form-group label="Agregar un artículo">
			<search-component
			:key="clave_del_buscador"
			id="transferencia-articulo-nuevo"
			model_name="article"
			:model="modelo_de_busqueda"
			:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
			placeholder="Buscar un artículo para pedir"
			search_from_api
			:show_selected="false"
			:save_if_not_exist="false"
			@setSelected="al_elegir_articulo"></search-component>
		</b-form-group>

		<p v-if="!articulos.length" class="tr-nueva__vacio">Todavía no agregaste artículos.</p>

		<div v-for="(articulo, indice) in articulos" :key="'art-' + articulo.id" class="tr-nueva__fila" data-testid="transferencia-articulo">
			<span class="tr-nueva__nombre">{{ articulo.name }}</span>
			<!-- Un artículo con variantes se pide por variante (igual que en el movimiento de depósito). -->
			<b-form-select
			v-if="articulo.variants.length"
			v-model="articulo.article_variant_id"
			:options="opciones_de_variante(articulo.variants)"
			size="sm"
			class="tr-nueva__variante"
			data-testid="transferencia-variante"></b-form-select>
			<b-form-input
			v-model="articulo.amount"
			type="number"
			min="0"
			step="any"
			size="sm"
			class="tr-nueva__cantidad"
			data-testid="transferencia-cantidad"></b-form-input>
			<b-button size="sm" variant="outline-danger" title="Sacar el artículo" @click="quitar(indice)">
				<i class="bi bi-x-lg"></i>
			</b-button>
		</div>

		<b-form-group label="Nota">
			<b-form-textarea v-model="notes" rows="2"></b-form-textarea>
		</b-form-group>

		<div class="tr-nueva__acciones">
			<b-button variant="outline-secondary" data-testid="transferencia-guardar-pedido" @click="guardar(false)">Guardar pedido</b-button>
			<b-button v-if="puede_enviar" variant="primary" data-testid="transferencia-crear-y-enviar" @click="guardar(true)">Crear y enviar</b-button>
		</div>

	</b-modal>
</template>
<script>
import SearchComponent from '@/common-vue/components/search/Index'
import { mensaje_de_error } from '@/store/unit_transfer'
import { armar_payload_pedido, opciones_de_variante, validar_pedido } from '@/utils/transferencias_entre_unidades'

/*
	Alta de un pedido de transferencia: sucursal de origen y de destino, artículos con cantidad y una nota. «Guardar pedido» solo
	crea el pedido (no mueve stock); «Crear y enviar» lo crea y abre el modal de envío.

	Eventos: guardada (se creó el pedido), enviar-ahora (con el pedido creado, para abrir el modal de envío).
*/
export default {
	components: {
		SearchComponent,
	},
	data() {
		return {
			from_address_id: null,
			to_address_id: null,
			notes: '',
			/* Artículos del pedido: [{ id, name, amount, variants, article_variant_id }]. */
			articulos: [],
			/* Modelo del buscador (el search-component escribe `article_id` acá). */
			modelo_de_busqueda: { article_id: 0 },
			/* Se cambia después de cada alta para que el buscador vuelva a quedar vacío. */
			clave_del_buscador: 0,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones del select de sucursales.
		 */
		opciones_de_sucursales() {
			let opciones = [{ value: null, text: 'Elegí una sucursal' }]
			this.$store.state.address.models.forEach(function(address) {
				opciones.push({ value: address.id, text: address.street })
			})
			return opciones
		},
		/**
		 * @returns {Boolean} ¿Puede enviar? (el permiso de pedir es el mismo).
		 */
		puede_enviar() {
			return !!this.can('unidades_transferencias.enviar')
		},
	},
	methods: {
		/**
		 * Deja el formulario en blanco al abrir.
		 *
		 * @returns {void}
		 */
		reiniciar() {
			this.from_address_id = null
			this.to_address_id = null
			this.notes = ''
			this.articulos = []
			this.error = ''
			this.clave_del_buscador++
		},
		/**
		 * @param {Array} variantes Variantes del artículo.
		 * @returns {Array} Opciones del select de variante.
		 */
		opciones_de_variante(variantes) {
			return opciones_de_variante(variantes)
		},
		/**
		 * Agrega el artículo elegido en el buscador.
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_articulo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			let articulo = resultado.model
			let ya_esta = this.articulos.some(function(actual) {
				return actual.id == articulo.id
			})
			if (!ya_esta) {
				this.articulos.push({ id: articulo.id, name: articulo.name, amount: '', variants: articulo.article_variants || [], article_variant_id: null })
			}
			this.clave_del_buscador++
		},
		/**
		 * @param {Number} indice Artículo que se saca.
		 * @returns {void}
		 */
		quitar(indice) {
			this.articulos.splice(indice, 1)
		},
		/**
		 * Valida y crea el pedido.
		 *
		 * @param {Boolean} enviar_ahora Si es true, abre el modal de envío con el pedido creado.
		 * @returns {void}
		 */
		guardar(enviar_ahora) {
			let self = this
			this.error = ''
			let form = { from_address_id: this.from_address_id, to_address_id: this.to_address_id, notes: this.notes, articulos: this.articulos }
			let error = validar_pedido(form)
			if (error) {
				this.error = error
				return
			}
			this.$store.dispatch('unit_transfer/crear', armar_payload_pedido(form))
			.then(function(modelo) {
				self.$bvModal.hide('transferencia-nueva')
				self.$emit('guardada')
				if (enviar_ahora) {
					self.$emit('enviar-ahora', modelo)
				}
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo guardar el pedido')
			})
		},
	},
}
</script>
<style lang="sass">
.tr-nueva
	&__vacio
		color: var(--color-text-secondary)

	&__fila
		display: flex
		align-items: center
		gap: 8px
		margin-bottom: 6px

	&__nombre
		flex: 1

	&__cantidad
		width: 110px

	&__variante
		width: 160px

	&__acciones
		display: flex
		gap: 8px
		justify-content: flex-end
</style>
