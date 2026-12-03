<template>
	<div class="contab">

		<h4 class="contab__titulo">Contabilidad</h4>

		<!-- Sin la extensión no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_extension"
		show
		variant="info"
		data-testid="contabilidad-sin-extension">
			Esta función no está habilitada para tu comercio.
		</b-alert>

		<!-- Con la extensión pero sin el permiso del empleado. -->
		<b-alert
		v-else-if="!tiene_permiso"
		show
		variant="info"
		data-testid="contabilidad-sin-permiso">
			No tenés permiso para ver la contabilidad.
		</b-alert>

		<template v-else>

			<!--
				Mismo control que usa el resto del sistema para alternar vistas de un módulo (ver
				contexto/estilo_interfaz_empresa.md §5), en modo autónomo: el módulo decide qué
				mostrar según la URL.
			-->
			<horizontal-nav
			class="contab__nav"
			:items="nav_items"
			:selected_item_value="vista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_vista"></horizontal-nav>

			<!-- Aviso de fondo: hay documentos que no se pudieron asentar y los números pueden estar incompletos. -->
			<b-alert
			v-if="hay_pendientes && vista != 'pendientes'"
			show
			variant="warning"
			class="contab__aviso"
			data-testid="contabilidad-aviso-pendientes">
				Hay {{ cantidad_pendientes }} documento{{ cantidad_pendientes == 1 ? '' : 's' }} que todavía no se
				pudo asentar, así que los totales pueden estar incompletos.
				<b-link @click="al_elegir_vista({ route_value: 'pendientes' })">Ver cuáles son</b-link>
			</b-alert>

			<!-- La clave con `refresco` vuelve a montar la vista (y a pedir sus datos) cuando se guarda un asiento. -->
			<journal
			v-if="vista == 'diario'"
			:key="'diario-' + refresco"
			@nuevo-asiento="abrir_asiento(null)"
			@editar-asiento="abrir_asiento"></journal>

			<ledger
			v-else-if="vista == 'mayor'"
			:key="'mayor-' + refresco"></ledger>

			<trial-balance
			v-else-if="vista == 'sumas-y-saldos'"
			:key="'sumas-' + refresco"
			@ver-mayor="ver_mayor_de_cuenta"></trial-balance>

			<chart-of-accounts
			v-else-if="vista == 'plan-de-cuentas'"
			:key="'plan-' + refresco"></chart-of-accounts>

			<vat-books
			v-else-if="vista == 'iva'"
			:key="'iva-' + refresco"></vat-books>

			<statements
			v-else-if="vista == 'estados'"
			:key="'estados-' + refresco"></statements>

			<fiscal-years
			v-else-if="vista == 'ejercicios'"
			:key="'ejercicios-' + refresco"></fiscal-years>

			<pending-events
			v-else-if="vista == 'pendientes'"
			:key="'pendientes-' + refresco"></pending-events>

			<period-lock v-else></period-lock>

			<manual-entry
			:asiento="asiento_elegido"
			@guardado="al_guardar_asiento"></manual-entry>

		</template>

	</div>
</template>
<script>
/*
	Orquestador de "Contabilidad": solo layout y registro de sub-componentes.

	Vistas (la activa se refleja en la URL, /contabilidad/<vista>):
	- diario: libro diario, con el alta de asientos manuales.
	- mayor: movimientos de una cuenta con su saldo corrido.
	- sumas-y-saldos: balance de sumas y saldos en árbol.
	- plan-de-cuentas: cuentas y "a qué cuenta va cada operación".
	- pendientes: documentos que no se pudieron asentar (la solapa sólo aparece si hay).
	- iva: libros de IVA ventas y compras con TXT para ARCA, y posición de IVA.
	- estados: estado de resultados y balance.
	- ejercicios: cierre y reapertura de ejercicios.
	- cierre: cierre de período.

	Sin la extensión `contabilidad` (o sin el permiso `contabilidad.index`) muestra un aviso y no pide datos.
*/
const VISTAS_VALIDAS = ['diario', 'mayor', 'sumas-y-saldos', 'plan-de-cuentas', 'iva', 'estados', 'ejercicios', 'pendientes', 'cierre']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		Journal: () => import('@/components/accounting/journal/Index'),
		Ledger: () => import('@/components/accounting/ledger/Index'),
		TrialBalance: () => import('@/components/accounting/trial-balance/Index'),
		ChartOfAccounts: () => import('@/components/accounting/chart-of-accounts/Index'),
		VatBooks: () => import('@/components/accounting/vat-books/Index'),
		Statements: () => import('@/components/accounting/statements/Index'),
		FiscalYears: () => import('@/components/accounting/fiscal-years/Index'),
		PendingEvents: () => import('@/components/accounting/pending-events/Index'),
		PeriodLock: () => import('@/components/accounting/period-lock/Index'),
		ManualEntry: () => import('@/components/accounting/manual-entry/Index'),
	},
	data() {
		return {
			/* Vista activa. */
			vista: 'diario',
			/* Asiento manual que está editando el modal (null: se está creando uno nuevo). */
			asiento_elegido: null,
			/* Contador que se suma cada vez que hay que volver a pedir los datos de la vista activa. */
			refresco: 0,
		}
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión `contabilidad`?
		 *
		 * @returns {Boolean}
		 */
		tiene_extension() {
			return !!this.hasExtencion('contabilidad')
		},
		/**
		 * ¿El usuario tiene el permiso `contabilidad.index`? (el dueño siempre lo tiene)
		 *
		 * @returns {Boolean}
		 */
		tiene_permiso() {
			return !!this.can('contabilidad.index')
		},
		/**
		 * Cantidad de documentos pendientes de asentar.
		 *
		 * @returns {Number}
		 */
		cantidad_pendientes() {
			return this.$store.state.accounting.pendientes.length
		},
		/**
		 * ¿Hay documentos pendientes de asentar?
		 *
		 * @returns {Boolean}
		 */
		hay_pendientes() {
			return this.cantidad_pendientes > 0
		},
		/**
		 * Items del horizontal-nav: `route_value` coincide con VISTAS_VALIDAS para que la pestaña
		 * activa quede sincronizada con la URL. «Pendientes» sólo aparece si hay algo pendiente.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			let items = [
				{ name: 'Libro diario', route_value: 'diario', testid: 'contabilidad-vista-diario' },
				{ name: 'Mayor', route_value: 'mayor', testid: 'contabilidad-vista-mayor' },
				{ name: 'Sumas y saldos', route_value: 'sumas-y-saldos', testid: 'contabilidad-vista-sumas' },
				{ name: 'Plan de cuentas', route_value: 'plan-de-cuentas', testid: 'contabilidad-vista-plan' },
				{ name: 'IVA', route_value: 'iva', testid: 'contabilidad-vista-iva' },
				{ name: 'Estados contables', route_value: 'estados', testid: 'contabilidad-vista-estados' },
				{ name: 'Ejercicios', route_value: 'ejercicios', testid: 'contabilidad-vista-ejercicios' },
			]
			if (this.hay_pendientes || this.vista == 'pendientes') {
				items.push({ name: 'Pendientes', route_value: 'pendientes', testid: 'contabilidad-vista-pendientes', alert: this.cantidad_pendientes || null })
			}
			items.push({ name: 'Cierre de período', route_value: 'cierre', testid: 'contabilidad-vista-cierre' })
			return items
		},
	},
	watch: {
		/*
			La URL manda: un clic en "Contabilidad" del menú estando en otra pestaña, o un enlace
			directo, tienen que cambiar la vista aunque el componente ya esté montado.
		*/
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
		if (this.tiene_extension && this.tiene_permiso) {
			this.$store.dispatch('accounting/cargar_inicial')
		}
	},
	methods: {
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en el diario.
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.vista = VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'diario'
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial. El catch vacío es por el
		 * NavigationDuplicated de vue-router 3 cuando la URL ya es esa: no es un error del usuario.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'diario'
			if (vista == this.vista && this.$route.params.view == vista) {
				return
			}
			this.vista = vista
			this.$router.replace({ name: 'contabilidad', params: { view: vista } }).catch(function() {})
		},
		/**
		 * Abre el modal de asiento manual, vacío o con un asiento para editar.
		 *
		 * 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma sincrónica y el
		 * modal tiene que haber recibido ya el asiento nuevo por la prop (misma trampa documentada
		 * en components/lotes/Index.vue::abrir_detalle).
		 *
		 * @param {Object|null} asiento Asiento manual a editar; null para uno nuevo.
		 * @returns {void}
		 */
		abrir_asiento(asiento) {
			let self = this
			this.asiento_elegido = asiento
			this.$nextTick(function() {
				self.$bvModal.show('contabilidad-asiento-manual')
			})
		},
		/**
		 * El modal guardó un asiento: se vuelve a pedir lo que muestra la vista activa.
		 *
		 * @returns {void}
		 */
		al_guardar_asiento() {
			this.refresco++
		},
		/**
		 * Desde sumas y saldos: abre el mayor de la cuenta tocada con el mismo rango de fechas.
		 *
		 * @param {Number} cuenta_id Cuenta elegida.
		 * @returns {void}
		 */
		ver_mayor_de_cuenta(cuenta_id) {
			this.$store.commit('accounting/set_mayor_cuenta_id', cuenta_id)
			this.al_elegir_vista({ route_value: 'mayor' })
		},
	},
}
</script>
<style lang="sass">
.contab
	&__titulo
		margin-bottom: 12px
		color: var(--color-text-primary)

	&__nav
		margin-bottom: 14px

	&__aviso
		margin-bottom: 14px
</style>
