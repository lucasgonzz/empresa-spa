<template>
	<div class="lotes">

		<h4 class="lotes__titulo">Lotes y vencimientos</h4>

		<!-- Sin la extensión no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_extension"
		show
		variant="info"
		data-testid="lotes-sin-extension">
			Esta función no está habilitada para tu comercio.
		</b-alert>

		<template v-else>

			<!--
				Mismo control que usa el resto del sistema para alternar vistas de un módulo (ver
				contexto/estilo_interfaz_empresa.md §5), en modo autónomo: el módulo decide qué
				mostrar según la URL.
			-->
			<horizontal-nav
			class="lotes__nav"
			:items="nav_items"
			:selected_item_value="vista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_vista"></horizontal-nav>

			<template v-if="vista == 'vencimientos'">
				<filtros></filtros>
				<tabla-lotes @abrir="abrir_detalle"></tabla-lotes>
			</template>

			<articulos-con-lotes v-else></articulos-con-lotes>

			<detalle-lote
			:lote="lote_elegido"
			@lote-modificado="al_modificar_lote"></detalle-lote>

		</template>

	</div>
</template>
<script>
/*
	Orquestador de "Lotes y vencimientos": solo layout y registro de sub-componentes.

	- Vencimientos: los lotes con saldo, filtrables por vencimiento y depósito (`Filtros`,
	  `TablaLotes`). Tocar una fila abre el detalle con la trazabilidad y la baja del lote.
	- Artículos: dónde se prende o apaga "Controla lotes y vencimientos" de un artículo.

	La vista activa se refleja en la URL (/lotes/vencimientos, /lotes/articulos).
*/
const VISTAS_VALIDAS = ['vencimientos', 'articulos']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		Filtros: () => import('@/components/lotes/Filtros'),
		TablaLotes: () => import('@/components/lotes/TablaLotes'),
		ArticulosConLotes: () => import('@/components/lotes/ArticulosConLotes'),
		DetalleLote: () => import('@/components/lotes/modals/detalle-lote/Index'),
	},
	data() {
		return {
			/* Vista activa: 'vencimientos' | 'articulos'. */
			vista: 'vencimientos',
			/* Lote que está mirando el modal de detalle (null: ninguno). */
			lote_elegido: null,
		}
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión `lotes_vencimientos`?
		 *
		 * @returns {Boolean}
		 */
		tiene_extension() {
			return !!this.hasExtencion('lotes_vencimientos')
		},
		/**
		 * Items del horizontal-nav: `route_value` coincide con VISTAS_VALIDAS para que la pestaña
		 * activa quede sincronizada con la URL sin traducir nombres.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			return [
				{ name: 'Vencimientos', route_value: 'vencimientos', testid: 'lotes-vista-vencimientos' },
				{ name: 'Artículos con lotes', route_value: 'articulos', testid: 'lotes-vista-articulos' },
			]
		},
	},
	watch: {
		/*
			La URL manda: un clic en "Lotes y vencimientos" del menú estando en la otra pestaña, o un
			enlace directo, tienen que cambiar la vista aunque el componente ya esté montado.
		*/
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
		if (this.tiene_extension) {
			this.cargar_todo()
		}
	},
	methods: {
		/**
		 * Carga la primera página de lotes y los números de los filtros.
		 *
		 * @returns {void}
		 */
		cargar_todo() {
			this.$store.dispatch('article_lot/cargar', { page: 1 })
			this.$store.dispatch('article_lot/cargar_conteos')
		},
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en vencimientos.
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.vista = VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'vencimientos'
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial. El catch vacío es por el
		 * NavigationDuplicated de vue-router 3 cuando la URL ya es esa: no es un error del usuario.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'vencimientos'
			if (vista == this.vista && this.$route.params.view == vista) {
				return
			}
			this.vista = vista
			this.$router.replace({ name: 'lotes', params: { view: vista } }).catch(function() {})
		},
		/**
		 * Abre el detalle de un lote.
		 *
		 * 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma sincrónica y el
		 * detalle tiene que haber recibido ya el lote nuevo por la prop (misma trampa documentada
		 * en ofertas/TablaSugeridas.vue::abrir_activar).
		 *
		 * @param {Object} lote Fila elegida.
		 * @returns {void}
		 */
		abrir_detalle(lote) {
			let self = this
			this.lote_elegido = lote
			this.$nextTick(function() {
				self.$bvModal.show('lote-detalle')
			})
		},
		/**
		 * El detalle dio de baja un lote: se recarga la lista y los números de los filtros.
		 *
		 * @returns {void}
		 */
		al_modificar_lote() {
			this.$store.dispatch('article_lot/recargar')
		},
	},
}
</script>
<style lang="sass">
.lotes
	&__titulo
		margin-bottom: 12px
		color: var(--color-text-primary)

	&__nav
		margin-bottom: 14px
</style>
