<template>
	<div class="lotes-filtros">

		<!-- Estado de vencimiento: un botón por filtro, con la cantidad de lotes que entra en cada uno. -->
		<div
		class="lotes-filtros__estados"
		role="group"
		aria-label="Filtrar por vencimiento">
			<button
			v-for="estado in estados"
			:key="estado.key"
			type="button"
			class="lotes-filtros__estado"
			:class="[
				'lotes-filtros__estado--' + estado.key,
				{ 'lotes-filtros__estado--activo': estado.key == filtros.estado },
			]"
			:aria-pressed="estado.key == filtros.estado ? 'true' : 'false'"
			:data-testid="'lotes-filtro-' + estado.key"
			@click="elegir_estado(estado.key)">
				<span>{{ estado.texto }}</span>
				<span
				v-if="conteos[estado.key] !== null"
				class="lotes-filtros__conteo">
					{{ numero_es(conteos[estado.key]) }}
				</span>
			</button>
		</div>

		<div class="lotes-filtros__campos">

			<!-- Artículo: busca entre los artículos del comercio y filtra los lotes de ese artículo. -->
			<b-form-group
			class="lotes-filtros__articulo"
			label="Artículo">
				<search-component
				id="lotes-filtro-articulo"
				model_name="article"
				:model="modelo_de_busqueda"
				:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
				placeholder="Buscar un artículo"
				search_from_api
				:save_if_not_exist="false"
				@setSelected="al_elegir_articulo"
				@clearSelected="al_quitar_articulo"></search-component>
			</b-form-group>

			<!-- Depósito: solo si el comercio trabaja con más de una sucursal. -->
			<b-form-group
			v-if="muestra_sucursales"
			class="lotes-filtros__deposito"
			label="Depósito">
				<b-form-select
				v-model="address_id"
				:options="opciones_deposito"
				data-testid="lotes-filtro-deposito"></b-form-select>
			</b-form-group>

			<b-form-checkbox
			class="lotes-filtros__sin-saldo"
			v-model="incluir_sin_saldo"
			data-testid="lotes-filtro-sin-saldo">
				Incluir lotes sin saldo
			</b-form-checkbox>

		</div>

	</div>
</template>
<script>
import { ESTADOS_DE_VENCIMIENTO } from '@/store/article_lot'

/*
	Filtros de "Lotes y vencimientos": estado de vencimiento (con conteos), artículo, depósito y
	"incluir lotes sin saldo". Cada cambio se guarda en el store y vuelve a pedir la página 1 y los
	números de los botones: el filtrado es del lado de la API, nunca sobre la página cargada.
*/
export default {
	components: {
		SearchComponent: () => import('@/common-vue/components/search/Index'),
	},
	data() {
		return {
			/* Los cuatro filtros de vencimiento, en orden. */
			estados: ESTADOS_DE_VENCIMIENTO,
			/* Modelo vacío que le pasamos al buscador: solo lo usa para saber qué hay elegido. */
			modelo_de_busqueda: { article_id: 0 },
		}
	},
	computed: {
		filtros() {
			return this.$store.state.article_lot.filtros
		},
		conteos() {
			return this.$store.state.article_lot.conteos
		},
		/**
		 * Opciones del select de depósito, con el 0 como "todos".
		 *
		 * @returns {Array}
		 */
		opciones_deposito() {
			let opciones = [{ value: 0, text: 'Todos los depósitos' }]
			this.$store.getters['address/sucursales'].forEach(function(sucursal) {
				opciones.push({ value: sucursal.id, text: sucursal.street })
			})
			return opciones
		},
		address_id: {
			get() {
				return this.filtros.address_id
			},
			set(valor) {
				this.aplicar_filtro({ address_id: valor })
			},
		},
		incluir_sin_saldo: {
			get() {
				return !this.filtros.con_saldo
			},
			set(valor) {
				this.aplicar_filtro({ con_saldo: valor ? 0 : 1 })
			},
		},
	},
	methods: {
		/**
		 * Elige el estado de vencimiento a mostrar.
		 *
		 * @param {String} estado 'vencidos' | 'por_vencer_7' | 'por_vencer_30' | 'todos'
		 * @returns {void}
		 */
		elegir_estado(estado) {
			if (estado == this.filtros.estado) {
				return
			}
			this.aplicar_filtro({ estado: estado })
		},
		/**
		 * Filtra por el artículo elegido en el buscador.
		 *
		 * @param {Object} resultado Lo que emite el buscador ({ model, query, ... }).
		 * @returns {void}
		 */
		al_elegir_articulo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			this.aplicar_filtro({ article_id: resultado.model.id, article_name: resultado.model.name })
		},
		/**
		 * Quita el filtro de artículo (el botón de limpiar del buscador).
		 *
		 * @returns {void}
		 */
		al_quitar_articulo() {
			this.aplicar_filtro({ article_id: 0, article_name: '' })
		},
		/**
		 * Guarda el filtro cambiado y recarga la lista desde la página 1: cambiar un filtro
		 * invalida la página en la que se estaba parado. También se actualizan los conteos.
		 *
		 * @param {Object} filtro Parte del estado de filtros que cambió.
		 * @returns {void}
		 */
		aplicar_filtro(filtro) {
			this.$store.commit('article_lot/set_filtros', filtro)
			this.$store.dispatch('article_lot/cargar', { page: 1 })
			this.$store.dispatch('article_lot/cargar_conteos')
		},
	},
}
</script>
<style lang="sass">
.lotes-filtros
	margin-bottom: 14px

	&__estados
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 12px

	&__estado
		display: inline-flex
		align-items: center
		gap: 8px
		min-height: 38px
		padding: 6px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-size: 0.9rem
		cursor: pointer
		&:hover
			background: var(--bg-hover)
		&:focus-visible
			outline: 2px solid var(--color-primary)
			outline-offset: 2px
		&--activo
			border-color: var(--color-primary)
			background: var(--bg-nav-hover)
			font-weight: 600

	// Cantidad de lotes del filtro: un globito discreto al lado del texto.
	&__conteo
		min-width: 24px
		padding: 0 7px
		border-radius: 999px
		background: var(--bg-section)
		border: 1px solid var(--color-border-secondary)
		color: var(--color-text-secondary)
		font-size: 0.8rem
		text-align: center

	// Los vencidos y los por vencer llevan su color de alerta aunque no estén elegidos.
	&__estado--vencidos .lotes-filtros__conteo
		background: var(--bg-danger-soft, #fdecec)
		color: var(--color-text-danger-strong, #9c3a36)
	&__estado--por_vencer_7 .lotes-filtros__conteo,
	&__estado--por_vencer_30 .lotes-filtros__conteo
		background: var(--bg-warning-soft, #fff3cd)
		color: var(--color-text-warning-strong, #7a5b00)

	&__campos
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 12px

	&__articulo
		flex: 1 1 280px
		max-width: 420px
		margin-bottom: 0

	&__deposito
		flex: 0 1 240px
		margin-bottom: 0

	&__sin-saldo
		padding-bottom: 8px

// Teléfono: cada filtro ocupa todo el ancho y los botones de estado se reparten en dos columnas.
@media (max-width: 575.98px)
	.lotes-filtros
		&__estado
			flex: 1 1 calc(50% - 8px)
			justify-content: space-between
		&__articulo, &__deposito
			flex: 1 1 100%
			max-width: none
</style>
