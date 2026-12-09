<template>
	<div>
		<div v-if="stock_minimo_scope" class="stock-minimo-sucursal m-b-10">
			<label for="stock-minimo-sucursal-select">Sucursal para reponer</label>
			<b-form-select
			v-if="stock_minimo_scope.can_select"
			id="stock-minimo-sucursal-select"
			data-testid="stock-minimo-sucursal"
			v-model="selected_address"
			:options="sucursal_options"></b-form-select>
			<strong v-else data-testid="stock-minimo-sucursal-fija">{{ sucursal_actual }}</strong>
			<small>{{ stock_minimo_scope.can_select ? 'La visión general incluye las alertas sin depósito. Elegir un local solo filtra esta consulta; no mueve stock.' : (stock_minimo_scope.address_id ? 'Ves únicamente las alertas de tu sucursal.' : 'No tenés una sucursal asignada. Pedile al dueño que la configure para ver sus alertas.') }}</small>
		</div>

		<!--
			Cuando se calculo el reporte y el boton para pedir uno nuevo (4.0.24). Desde esta version
			el reporte se calcula una vez por noche y ya no al entrar, asi que el operador tiene que
			poder ver de cuando son estos numeros y pedirlos de nuevo sin esperar a mañana. Va arriba
			de los chips porque es sobre ELLOS: dice de cuando son. Mientras el job corre el boton
			queda deshabilitado y el aviso de mas abajo es el que dice que hay algo en curso.

			El boton no lleva callback a proposito: cuando llega el reporte nuevo cambia
			`inventory_performance.created_at`, y el watcher del final de este archivo ya vuelve a
			pedir la pagina de articulos. Pasarle `fetch_articles` la pediria dos veces.
		-->
		<div
		v-if="inventory_performance"
		class="stock-minimo-actualizacion m-b-10">
			<span
			class="stock-minimo-actualizacion__texto"
			data-testid="stock-minimo-actualizacion-texto">
				Calculado el {{ date(inventory_performance.created_at) }} a las {{ hour(inventory_performance.created_at) }} ({{ inventory_performance_actualizado_hace }}).
				Es una foto del stock a esa hora: si después cargaste o moviste stock, tocá Actualizar para recalcularla. Se hace en segundo plano y podés seguir trabajando.
			</span>
			<b-button
			class="stock-minimo-actualizacion__boton"
			size="sm"
			data-testid="stock-minimo-actualizar"
			:disabled="inventory_performance_generating"
			@click="actualizar_inventory_performance()">
				<i
				class="bi bi-arrow-repeat m-r-5"
				:class="{ 'stock-minimo-actualizacion__icono--girando': inventory_performance_generating }"
				aria-hidden="true"></i>
				{{ inventory_performance_generating ? 'Actualizando...' : 'Actualizar' }}
			</b-button>
		</div>

		<!--
			Resumen del reporte: solo se muestra si ya hay un reporte calculado (evita "0 articulos"
			que seria informacion falsa).

			Vocabulario de chips del sistema (src/sass/_chips_totales.sass, el mismo de Ventas, Cajas
			y Comprobantes): antes era una `custom-card` con cuatro filas de etiqueta-valor apiladas,
			que en esta seccion competia con la tabla en vez de resumirla. Los chips envuelven solos,
			asi que en telefono se acomodan sin desbordar.
		-->
		<div
		v-if="inventory_performance && (!stock_minimo_scope || $store.state.inventory_performance.stock_minimo_summary)"
		class="stock-minimo-resumen m-b-15">

			<!-- data-valor / data-monto: el numero crudo, el texto visible va es-AR. -->
			<div
			class="totales-chip totales-chip--principal"
			data-testid="stock-minimo-chip-bajo-minimo"
			:data-valor="resumen_stock_minimo.stock_minimo">
				<div class="totales-chip__icon-wrap">
					<i class="bi bi-box-seam" aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Bajo el mínimo</span>
					<span class="totales-chip__value">{{ numero_es(resumen_stock_minimo.stock_minimo) }}</span>
				</div>
			</div>

			<div
			class="totales-chip"
			data-testid="stock-minimo-chip-sin-stock"
			:data-valor="resumen_stock_minimo.sin_stock">
				<div class="totales-chip__icon-wrap">
					<i class="bi bi-dash-circle" aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Alertas sin stock</span>
					<span class="totales-chip__value">{{ numero_es(resumen_stock_minimo.sin_stock) }}</span>
				</div>
			</div>

			<!--
				El chip de stock negativo solo toma el acento de alerta cuando hay alguno: en cero es
				un dato mas y no tiene que gritar. La aclaracion de por que puede pasar acompana al
				chip como meta, y tambien solo si hay alguno.
			-->
			<div
			class="totales-chip"
			data-testid="stock-minimo-chip-negativo"
			:data-valor="resumen_stock_minimo.stock_negativo"
			:class="{ 'totales-chip--negativo': resumen_stock_minimo.stock_negativo > 0 }">
				<div class="totales-chip__icon-wrap">
					<i class="bi bi-exclamation-triangle" aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Alertas con stock negativo</span>
					<span class="totales-chip__value">{{ numero_es(resumen_stock_minimo.stock_negativo) }}</span>
					<span
					v-if="resumen_stock_minimo.stock_negativo > 0"
					class="totales-chip__meta">
						Suele ser una venta sin ingreso registrado, o un error de carga
					</span>
				</div>
			</div>

			<div
			class="totales-chip"
			data-testid="stock-minimo-chip-reposicion"
			:data-monto="resumen_stock_minimo.costo_reposicion_stock_minimo">
				<div class="totales-chip__icon-wrap">
					<i class="bi bi-cash-stack" aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Costo de reposición</span>
					<span class="totales-chip__value">{{ price(resumen_stock_minimo.costo_reposicion_stock_minimo) }}</span>
					<!-- La aclaracion vive en el chip al que se refiere, no suelta al pie de la tarjeta. -->
					<span class="totales-chip__meta">
						Lo que costaría comprar lo que falta para llegar al mínimo, sin los artículos sin costo cargado
					</span>
				</div>
			</div>

		</div>

		<!--
			Aviso de regeneracion en background: el reporte sigue vigente, no se oculta la tabla.
			Mismo tratamiento que en el modal de inventario (mision 36): nota discreta con icono chico
			al lado del texto, en vez del cartel azul con el icono de 4em de la clase de textos vieja.
		-->
		<div
		v-if="inventory_performance && inventory_performance_generating"
		data-testid="stock-minimo-aviso"
		class="stock-minimo-aviso">
			<i class="bi bi-arrow-repeat stock-minimo-aviso__icono" aria-hidden="true"></i>
			<span>
				Estamos actualizando el reporte de inventario. Los datos de abajo van a refrescarse solos apenas termine.
			</span>
		</div>

		<!--
			Buscador + columnas configurables: solo tiene sentido si ya hay reporte.
			El buscador toma la metrica del sistema (--toolbar-control-h y el radio de la barra) y deja
			de ocupar el ancho completo de la pantalla; el boton de columnas queda a su lado, en la
			misma fila.
		-->
		<div
		v-if="inventory_performance || !solo_lectura"
		class="stock-minimo-barra m-b-10">

			<div class="stock-minimo-search">
				<i class="bi bi-search stock-minimo-search__lupa" aria-hidden="true"></i>
				<b-form-input
				data-testid="stock-minimo-buscador"
				v-model="search_input"
				@input="on_search_input"
				placeholder="Buscar por nombre, codigo de barras o codigo de proveedor"></b-form-input>
			</div>

			<!-- Sólo en la solapa Alertas: el aviso al iniciar (solo_lectura) nunca ofrece el filtro. -->
			<b-form-checkbox
			v-if="!solo_lectura"
			switch
			class="stock-minimo-filtro"
			data-testid="stock-minimo-filtro-apagados"
			v-model="solo_apagados">
				Ver los que no avisan
			</b-form-checkbox>

			<!-- El Excel es siempre de los que avisan: con el filtro de apagados prendido no se ofrece. -->
			<b-button v-if="inventory_performance && !solo_apagados" size="sm" :disabled="loading_articles" @click="excel_stock_minimo">Excel</b-button>
			<props-to-show
			v-if="inventory_performance"
			model_name="inventory_performance"></props-to-show>
		</div>

		<div v-if="mensaje_guardado" role="alert" class="stock-minimo-mensaje m-b-10" data-testid="stock-minimo-mensaje">
			<span>{{ mensaje_guardado }}</span>
			<b-button size="sm" variant="link" aria-label="Cerrar aviso" @click="mensaje_guardado = ''">Cerrar</b-button>
		</div>

		<div v-if="$store.state.inventory_performance.articles_error" role="alert" class="m-b-10">
			No pudimos cargar las alertas de esta consulta.
			<b-button size="sm" @click="fetch_articles">Reintentar</b-button>
		</div>

		<!-- Caso 1: todavia no hay ningun reporte generado (ni siquiera uno viejo) y se esta calculando el primero -->
		<empty-state
		v-if="sin_reporte_generando"
		data-testid="stock-minimo-vacio-generando"
		icon_class="bi bi-hourglass-split"
		title="Estamos calculando el reporte de inventario"
		hint="Los datos van a aparecer solos en unos minutos, sin que tengas que recargar."></empty-state>

		<!--
			Caso 1-bis: todavia no hay ningun reporte y tampoco hay ninguno generandose (mision
			reporte-inventario-manual, 15/9/2026). Sin este caso la pantalla queda en blanco -- ni
			tabla, ni resumen, ni ningun aviso -- porque desde esta mision entrar aca ya no dispara
			nada solo: el reporte se genera de noche (04:00) o con el boton. Un comercio recien dado
			de alta puede pasar horas en este estado, asi que necesita su propio boton para no
			depender de esperar a la madrugada.
		-->
		<empty-state
		v-else-if="sin_reporte_y_sin_generar"
		data-testid="stock-minimo-vacio-sin-generar"
		icon_class="bi bi-box-seam"
		title="Todavía no hay un reporte de inventario"
		hint="Se genera solo todas las noches. Si no querés esperar, pedilo ahora.">
			<b-button
			class="stock-minimo-actualizacion__boton"
			size="sm"
			@click="actualizar_inventory_performance()">
				<i class="bi bi-arrow-repeat m-r-5" aria-hidden="true"></i>
				Generar ahora
			</b-button>
		</empty-state>

		<!--
			Caso 2: hay reporte pero la pagina actual vino vacia. Son dos situaciones distintas y por
			eso cambian el icono, el titulo y la pista: no encontrar nada buscando no es lo mismo que
			no tener ningun articulo bajo el minimo, que ademas es una buena noticia.
		-->
		<empty-state
		v-else-if="sin_resultados"
		data-testid="stock-minimo-vacio-sin-resultados"
		:icon_class="hay_busqueda_activa ? 'bi bi-search' : 'bi bi-check2-circle'"
		:title="hay_busqueda_activa ? 'Ningún artículo coincide con la búsqueda' : (solo_apagados ? 'No hay artículos con el aviso apagado' : 'No hay artículos con stock mínimo')"
		:hint="hay_busqueda_activa ? 'Probá con otro nombre, código de barras o código de proveedor.' : (solo_apagados ? 'Todos tus artículos avisan cuando bajan del mínimo.' : 'Ningún artículo está por debajo del mínimo que tenés configurado.')"></empty-state>

		<!-- Caso 3: hay reporte y filas para mostrar -->
		<template v-else-if="inventory_performance || solo_apagados">

			<!-- Spinner de carga: se muestra arriba de la tabla sin ocultar las filas de la pagina anterior -->
			<div
			v-if="loading_articles"
			class="d-flex justify-content-center m-b-10">
				<span class="spinner-border spinner-border-sm text-primary" aria-hidden="true"></span>
			</div>

			<b-table
			data-testid="stock-minimo-tabla"
			:key="fields_signature"
			head-variant="dark"
			responsive
			primary-key="row_key"
			:fields="fields"
			:items="table_items">
				<!-- «Avisar»: interruptor por artículo (todas sus sucursales). Al cambiarlo la fila sale de esta lista. -->
				<template v-slot:cell(alertar_stock_minimo)="data">
					<b-form-checkbox
					v-if="puede_cambiar_avisar"
					switch
					data-testid="stock-minimo-avisar"
					:checked="avisa(articles_stock_minimo[data.index])"
					:aria-label="'Avisar stock mínimo de ' + articles_stock_minimo[data.index].name"
					@change="cambiar_avisar(articles_stock_minimo[data.index], $event)"></b-form-checkbox>
					<span v-else>{{ avisa(articles_stock_minimo[data.index]) ? 'Sí' : 'No' }}</span>
				</template>

				<!--
					Un solo mínimo editable: el efectivo de la fila (`stock_min`, que la API deja con el de la
					sucursal en una fila de sucursal). Se guarda contra el origen de esa fila. La columna
					opcional «Stock mínimo del depósito» queda como texto histórico.
				-->
				<template v-slot:cell(stock_min)="data">
					<stock-minimo-editable
					:key="'min-'+row_key(articles_stock_minimo[data.index])"
					:row="articles_stock_minimo[data.index]"
					:nombre_sucursal="nombre_sucursal(origen_del_minimo(articles_stock_minimo[data.index]))"
					:puede_editar="puede_editar_origen(articles_stock_minimo[data.index])"></stock-minimo-editable>
				</template>

				<!-- Columnas de tipo imagen: slot dinamico por cada una elegida por el usuario -->
				<template
				v-for="prop in image_fields"
				v-slot:[cell_slot_name(prop.key)]="data">
					<table-thumbnail-images
					:key="'thumb-'+articles_stock_minimo[data.index].id+'-'+prop.key"
					:model="resolve_pivot_model(articles_stock_minimo[data.index], prop)"
					:prop="prop"></table-thumbnail-images>
				</template>
			</b-table>

			<b-pagination
			v-if="total_stock_minimo > per_page"
			v-model="current_page"
			pills
			:total-rows="total_stock_minimo"
			:per-page="per_page"
			:disabled="loading_articles"></b-pagination>

		</template>

	</div>

</template>
<script>
import inventory_performance from '@/mixins/inventory_performance'
import inventory_performance_model from '@/models/inventory_performance'
import { env } from '@/runtime_config'
// Columnas con control que la solapa Alertas muestra siempre (aunque las preferencias guardadas no las traigan).
const COLUMNAS_DE_LA_ALERTA = ['alertar_stock_minimo', 'stock_min']
// Grupo contextual fijo a la izquierda en la solapa editable (anchos compactos; el nombre envuelve).
const GRUPO_CONTEXTUAL = [{ key: 'name', ancho: 124 }, { key: 'stock_min', ancho: 112 }, { key: 'alertar_stock_minimo', ancho: 78 }]
export default {
	mixins: [inventory_performance],
	components: {
		EmptyState: () => import('@/common-vue/components/display/EmptyState'),
		PropsToShow: () => import('@/common-vue/components/view/header/props-to-show/Index'),
		TableThumbnailImages: () => import('@/common-vue/components/display/table/TableThumbnailImages'),
		StockMinimoEditable: () => import('@/components/alertas/components/lista-de-alertas-table/stock-minimo/StockMinimoEditable'),
	},
	props: {
		// true en el aviso al iniciar: sin filtro de apagados, sin «Avisar» ni mínimos editables.
		solo_lectura: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			// Aviso de un guardado que falló (se muestra arriba de la tabla, role=alert).
			mensaje_guardado: '',
			// Texto tipeado en el buscador. Vive local hasta que el debounce lo confirma contra
			// el store: evita disparar una request al backend por cada tecla presionada.
			search_input: this.$store.state.inventory_performance.search,
			// Timer del debounce del buscador (se reinicia en cada tecla).
			search_debounce_timer: null,
		}
	},
	created() {
		// Pide la pagina actual de articulos bajo el minimo (el reporte de contadores ya lo
		// pide quien contenga a este componente: modal de inicio, modulo de Alertas o modal de Inventario).
		this.fetch_articles()
	},
	computed: {
		stock_minimo_scope() {
			return this.$store.state.inventory_performance.stock_minimo_scope
		},
		resumen_stock_minimo() {
			return this.$store.state.inventory_performance.stock_minimo_summary || this.inventory_performance || {}
		},
		sucursal_options() {
			let addresses = this.stock_minimo_scope ? this.stock_minimo_scope.addresses : []
			return [{ value: null, text: 'Visión general (todos los depósitos y alertas globales)' }].concat(addresses.map(function (address) {
				return { value: address.id, text: address.street }
			}))
		},
		sucursal_actual() {
			let scope = this.stock_minimo_scope
			let address = scope && scope.addresses.find(function (item) { return item.id == scope.address_id })
			return address ? address.street : 'Sin sucursal asignada'
		},
		/**
		 * Filtro «Ver los que no avisan». Al cambiarlo el store vuelve a la página 1 y se pide la lista de nuevo.
		 */
		solo_apagados: {
			get() { return this.$store.state.inventory_performance.solo_apagados },
			set(value) {
				this.$store.commit('inventory_performance/set_solo_apagados', value)
				this.fetch_articles()
			},
		},
		/**
		 * Quien está restringido a una sucursal (el scope no le deja elegir): sólo edita el mínimo de la suya.
		 *
		 * @returns {Boolean}
		 */
		restringido_a_sucursal() {
			if (!!this.stock_minimo_scope && this.stock_minimo_scope.can_select === false) {
				return true
			}
			// `article.edit_stock_only_sucursal` (la misma regla que la edición de stock por sucursal).
			return !this.is_admin && this.can('article.edit_stock_only_sucursal')
		},
		/**
		 * Id de la única sucursal que puede editar quien está restringido (null si no tiene una asignada).
		 *
		 * @returns {Number|null}
		 */
		sucursal_propia() {
			let scope = this.stock_minimo_scope
			let id = scope && scope.can_select === false ? scope.address_id : (this.user && this.user.address_id)
			return id ? Number(id) : null
		},
		/**
		 * «Avisar» y el mínimo general afectan a todas las sucursales: los edita quien tiene el permiso
		 * del mínimo/máximo y no está restringido a una sucursal (el backend lo vuelve a verificar).
		 *
		 * @returns {Boolean}
		 */
		puede_cambiar_avisar() {
			return !this.solo_lectura && this.can('article.stock_min_max') && !this.restringido_a_sucursal
		},
		selected_address: {
			get() { return this.$store.state.inventory_performance.address_id },
			set(value) {
				this.$store.commit('inventory_performance/set_address_id', value)
				this.fetch_articles()
			},
		},
		/**
		 * Pagina actual de articulos con stock minimo (ya no la lista completa: viene paginada
		 * desde el backend a partir del prompt 393/394).
		 *
		 * @returns {Array}
		 */
		articles_stock_minimo() {
			let articles = this.$store.state.inventory_performance.articles_stock_minimo
			if (!this.solo_lectura) {
				return articles
			}
			// El aviso al iniciar nunca muestra los que no avisan, ni un instante con la lista compartida
			// todavía cargada con apagados (un payload sin la propiedad conserva la fila).
			return articles.filter(function (article) {
				return article.alertar_stock_minimo !== false && article.alertar_stock_minimo !== 0
			})
		},
		/**
		 * true mientras se esta pidiendo la pagina actual al backend.
		 *
		 * @returns {Boolean}
		 */
		loading_articles() {
			return this.$store.state.inventory_performance.loading_articles
		},
		/**
		 * Total real de articulos bajo el minimo (para la paginacion), no la cantidad de filas de esta pagina.
		 *
		 * @returns {Number}
		 */
		total_stock_minimo() {
			return this.$store.state.inventory_performance.total_stock_minimo
		},
		/**
		 * Cantidad de filas por pagina configurada en el store.
		 *
		 * @returns {Number}
		 */
		per_page() {
			return this.$store.state.inventory_performance.per_page
		},
		/**
		 * Pagina solicitada al backend. Al cambiarla (b-pagination) vuelve a pedir la pagina nueva.
		 */
		current_page: {
			get() {
				return this.$store.state.inventory_performance.page
			},
			set(value) {
				this.$store.commit('inventory_performance/set_page', value)
				this.fetch_articles()
			},
		},
		/**
		 * true si hay un texto de busqueda aplicado (para diferenciar el mensaje de "vacio").
		 *
		 * @returns {Boolean}
		 */
		hay_busqueda_activa() {
			return !!this.$store.state.inventory_performance.search
		},
		/**
		 * Caso "todavia no hay ningun reporte": se esta generando el primero en background y no
		 * hay ningun dato previo para mostrar (ni tabla ni resumen).
		 *
		 * @returns {Boolean}
		 */
		sin_reporte_generando() {
			return this.inventory_performance_generating && !this.inventory_performance && !this.solo_apagados
		},
		/**
		 * Caso "todavia no hay ningun reporte, y tampoco hay ninguno generandose": desde que
		 * index() dejo de disparar la primera generacion sola (mision reporte-inventario-manual,
		 * 15/9/2026), este es el estado de un comercio recien dado de alta hasta la corrida de las
		 * 04:00 o hasta que alguien pida el reporte a mano.
		 *
		 * @returns {Boolean}
		 */
		sin_reporte_y_sin_generar() {
			return !this.inventory_performance && !this.inventory_performance_generating && !this.solo_apagados
		},
		/**
		 * Caso "hay reporte pero la pagina actual vino vacia": ya sea porque no hay articulos
		 * bajo el minimo, o porque la busqueda aplicada no encontro coincidencias.
		 *
		 * @returns {Boolean}
		 */
		sin_resultados() {
			// Con el filtro de apagados la lista se muestra aunque todavía no haya reporte.
			return (!!this.inventory_performance || this.solo_apagados) && !this.loading_articles && !this.$store.state.inventory_performance.articles_error && !this.articles_stock_minimo.length
		},
		/**
		 * Columnas configurables (props_to_show del store), ya resueltas por el usuario
		 * (orden, visibilidad, ancho, salto de linea). No hay columnas fijas en este modulo
		 * — salvo «Avisar» y «Stock mínimo»: en la solapa Alertas no pueden faltar, así que si las
		 * columnas guardadas antes de esta función no las incluyen se agregan al final (el resto y su
		 * orden no se tocan). El aviso al iniciar (solo_lectura) muestra las columnas tal cual.
		 *
		 * @returns {Array}
		 */
		dynamic_fields() {
			let props = this.$store.state.inventory_performance.props_to_show || []
			if (this.solo_lectura || !props.length) {
				return props
			}
			let faltantes = COLUMNAS_DE_LA_ALERTA.filter(function (key) {
				return !props.some(function (prop) { return prop.key === key })
			}).map(function (key) {
				return Object.assign({}, inventory_performance_model.properties.find(function (prop) { return prop.key === key }), { not_show: false })
			})
			return props.concat(faltantes)
		},
		fields() {
			let self = this
			let fields = []
			// Ancho mínimo de las columnas con control (el interruptor y el campo no se cortan).
			let anchos_minimos = { alertar_stock_minimo: 90, stock_min: 120, stock_min_address: 130 }

			let props = this.dynamic_fields
			// Grupo fijo de la solapa editable: nombre, mínimo y «Avisar» van primero y a la vista sin desplazar.
			// Sólo si existen las tres; el resto de las columnas conserva su orden y su ancho guardado.
			let grupo = this.solo_lectura ? [] : GRUPO_CONTEXTUAL.map(function (g) {
				return props.find(function (prop) { return prop.key === g.key })
			})
			let con_grupo = grupo.length === GRUPO_CONTEXTUAL.length && grupo.every(function (prop) { return !!prop })
			if (con_grupo) {
				props = grupo.concat(props.filter(function (prop) { return grupo.indexOf(prop) === -1 }))
			}
			let izquierda = 0

			props.forEach(function (prop) {
				let fijo = con_grupo ? GRUPO_CONTEXTUAL.find(function (g) { return g.key === prop.key }) : null
				let ancho = fijo ? fijo.ancho : (prop.table_width || anchos_minimos[prop.key])
				let field = {
					key: prop.key,
					label: prop.key === 'alertar_stock_minimo' ? 'Avisar' : self.propText(prop, true, true),
					tdClass: prop.table_wrap_content ? '' : 'text-nowrap',
					thStyle: ancho ? { minWidth: ancho + 'px' } : {},
				}
				if (fijo) {
					field.thStyle = { width: ancho + 'px', minWidth: ancho + 'px', maxWidth: ancho + 'px', left: izquierda + 'px' }
					field.thClass = 'stock-minimo-fija'
					field.tdClass = 'stock-minimo-fija' + (fijo.key === 'name' ? ' stock-minimo-fija--nombre' : '')
					field.tdStyle = { left: izquierda + 'px', maxWidth: ancho + 'px' }
					izquierda += ancho
				}
				fields.push(field)
			})

			return fields
		},
		/**
		 * Firma de la configuracion de columnas (key + ancho + salto de linea) usada como :key
		 * del b-table. BootstrapVue no siempre recalcula el layout de columnas cuando solo
		 * cambian propiedades internas de `fields` (ej. thStyle) sin que cambie la instancia del
		 * componente — forzar el remount con este key es lo que hace que el ancho se vea
		 * actualizado apenas se guarda, sin necesidad de recargar la pagina.
		 *
		 * @returns {string}
		 */
		fields_signature() {
			return this.fields
				.map(function (field) {
					let width = field.thStyle && field.thStyle.minWidth ? field.thStyle.minWidth : ''
					return field.key + ':' + width + ':' + (field.tdClass || '') + ':' + (field.thStyle && field.thStyle.left || '')
				})
				.join('|')
		},
		/**
		 * Subconjunto de dynamic_fields de tipo imagen: necesitan el slot dedicado
		 * (table-thumbnail-images) en vez de texto plano vía propertyText.
		 *
		 * @returns {Array}
		 */
		image_fields() {
			return this.dynamic_fields.filter(prop => this.isImageProp(prop))
		},
		/**
		 * Filas para b-table: valor de cada columna resuelto con propertyText (relaciones,
		 * fechas, booleanos, etc.) — mismo mecanismo que usa cualquier tabla ABM del sistema.
		 * Las columnas de imagen quedan sin resolver aca (las resuelve el slot dedicado).
		 *
		 * @returns {Array}
		 */
		table_items() {
			let self = this
			let items = []

			this.articles_stock_minimo.forEach(function (article) {
				// Clave estable de la fila (artículo + sucursal de origen): sin ella la tabla reutiliza filas por
				// posición y un campo con algo escrito saltaría a otro artículo al quitar una fila de arriba.
				let computed_item = { row_key: self.row_key(article) }

				self.dynamic_fields.forEach(function (prop) {
					if (self.isImageProp(prop)) {
						return
					}
					let model = self.resolve_pivot_model(article, prop)
					// «Stock mínimo del depósito» (texto histórico): si una fila global antigua no lo trae, el efectivo.
					if (prop.key === 'stock_min_address' && model.stock_min_address == null) {
						model = Object.assign({}, model, { stock_min_address: article.stock_min })
					}
					computed_item[prop.key] = self.propertyText(model, prop)
				})

				items.push(computed_item)
			})

			return items
		},
	},
	methods: {
		/**
		 * Clave de una fila de la alerta: el mismo artículo puede aparecer una vez por sucursal.
		 *
		 * @param {Object} article
		 * @returns {String}
		 */
		row_key(article) {
			return article.id + '-' + ((article.pivot && article.pivot.address_id) || 'g')
		},
		/**
		 * Origen del mínimo de la fila: lo que informe la API (`pivot.stock_min_address_id`, opcional)
		 * y si falta el `address_id` del pivot. null = mínimo general.
		 *
		 * @param {Object} article
		 * @returns {Number|null}
		 */
		origen_del_minimo(article) {
			let pivot = article.pivot || {}
			if (typeof pivot.stock_min_address_id != 'undefined') {
				return pivot.stock_min_address_id || null
			}
			return pivot.address_id || null
		},
		/**
		 * Nombre de una sucursal del scope (para el rótulo del campo).
		 *
		 * @param {Number|null} address_id
		 * @returns {String}
		 */
		nombre_sucursal(address_id) {
			let addresses = this.stock_minimo_scope && this.stock_minimo_scope.addresses ? this.stock_minimo_scope.addresses : []
			let address = addresses.find(function (item) { return item.id == address_id })
			return address ? address.street : ''
		},
		/**
		 * El mínimo de la fila lo edita quien tiene el permiso; el general sólo si no está restringido,
		 * el de una sucursal también quien está restringido a esa misma sucursal.
		 *
		 * @param {Object} article
		 * @returns {Boolean}
		 */
		puede_editar_origen(article) {
			if (this.solo_lectura || !this.can('article.stock_min_max')) {
				return false
			}
			if (!this.restringido_a_sucursal) {
				return true
			}
			// Restringido: sólo el mínimo de su sucursal (nunca el general ni el de otra, que la API rechazaría).
			let origen = this.origen_del_minimo(article)
			return !!origen && !!this.sucursal_propia && Number(origen) === this.sucursal_propia
		},
		/**
		 * true si el artículo avisa: en la lista de los que no avisan es siempre false; en la normal,
		 * lo que diga la API (una API anterior no manda el campo: avisa).
		 *
		 * @param {Object} article
		 * @returns {Boolean}
		 */
		avisa(article) {
			if (this.solo_apagados) {
				return false
			}
			return article.alertar_stock_minimo !== false && article.alertar_stock_minimo !== 0
		},
		/**
		 * Prende o apaga «Avisar» de un artículo: la fila sale de esta lista al instante (en la normal
		 * porque dejó de avisar, en la de apagados porque empezó) y se guarda. Si falla, las filas vuelven
		 * a su lugar (mientras la lista siga siendo la misma) y se avisa. Al terminar el último guardado
		 * en curso se vuelve a pedir la página y el reporte (chips y contador del menú).
		 *
		 * @param {Object} article
		 * @param {Boolean} valor Nuevo valor del interruptor
		 */
		cambiar_avisar(article, valor) {
			let self = this
			let state = this.$store.state.inventory_performance
			let contexto = [state.solo_apagados, state.address_id, state.page, state.search].join('|')
			let quitadas = []
			this.mensaje_guardado = ''
			this.$store.commit('inventory_performance/quitar_filas_de_articulo', { article_id: article.id, quitadas: quitadas })
			this.$store.dispatch('inventory_performance/guardar_stock_minimo_alerta', {
				article_id: article.id,
				alertar_stock_minimo: !!valor,
			})
			.catch(function (err) {
				let actual = self.$store.state.inventory_performance
				if (contexto === [actual.solo_apagados, actual.address_id, actual.page, actual.search].join('|')) {
					self.$store.commit('inventory_performance/restituir_filas_quitadas', quitadas)
				}
				let status = err && err.response ? err.response.status : null
				self.mensaje_guardado = (status === 404 || status === 405)
					? 'Esta función todavía no está disponible en tu versión. No se cambió nada.'
					: 'No se pudo guardar el cambio de «Avisar» de «' + article.name + '». Quedó como estaba.'
			})
			.then(function () {
				return self.$store.dispatch('inventory_performance/refrescar_tras_guardar')
			})
		},
		excel_stock_minimo() {
			let state = this.$store.state.inventory_performance
			let params = new URLSearchParams()
			if (state.address_id) { params.set('address_id', state.address_id) }
			if (state.search) { params.set('search', state.search) }
			window.open(env('VUE_APP_API_URL') + '/articles-stock-minimo/excel?' + params.toString())
		},
		/**
		 * Pide al backend la pagina actual de articulos bajo el minimo (page/per_page/search
		 * salen del store del modulo).
		 *
		 * @returns {Promise}
		 */
		fetch_articles() {
			return this.$store.dispatch('inventory_performance/get_articles_stock_minimo')
		},
		/**
		 * Maneja cada tecla del buscador con debounce (~400ms): recien despues de esa pausa
		 * confirma el texto contra el store, vuelve a la pagina 1 y pide de nuevo.
		 */
		on_search_input() {
			clearTimeout(this.search_debounce_timer)
			this.search_debounce_timer = setTimeout(() => {
				this.$store.commit('inventory_performance/set_search', this.search_input)
				this.$store.commit('inventory_performance/set_page', 1)
				this.fetch_articles()
			}, 400)
		},
		/**
		 * Resuelve si una propiedad debe leerse del pivot (depósito/stock del depósito) o
		 * del articulo directamente.
		 *
		 * @param {Object} article
		 * @param {Object} prop
		 * @returns {Object}
		 */
		resolve_pivot_model(article, prop) {
			if (prop.from_pivot) {
				return article.pivot || {}
			}
			return article
		},
		/**
		 * Nombre de slot dinamico de b-table para una columna de imagen configurable.
		 *
		 * @param {string} key
		 * @returns {string}
		 */
		cell_slot_name(key) {
			return 'cell(' + key + ')'
		},
	},
	beforeDestroy() {
		clearTimeout(this.search_debounce_timer)
	},
	watch: {
		/**
		 * Cuando llega un reporte nuevo (broadcast del job en background, escuchado por quien
		 * contenga a este componente), se vuelve a pedir la pagina actual para reflejar los
		 * numeros recalculados sin esperar a que el usuario cambie de pagina.
		 */
		'inventory_performance.created_at'() {
			this.fetch_articles()
		},
	},
}
</script>
<style scoped lang="sass">
// Estilos propios de la seccion de stock minimo (mision 38). Van `scoped` a proposito: el
// vocabulario compartido --el chip-- vive en src/sass/_chips_totales.sass y NO se toca desde aca;
// lo de este bloque es solo como se acomodan las piezas en esta seccion.
//
// Todos los valores salen de tokens (--toolbar-control-h, --toolbar-btn-radius, --color-border,
// --bg-card, --bg-section, --color-text-secondary): un hexadecimal fijo deja la seccion blanca en
// modo oscuro, que es justo lo que le pasaba al cartel azul que esta mision viene a sacar.

.stock-minimo-sucursal
	display: flex
	flex-direction: column
	align-items: flex-start
	gap: 6px
	text-align: left
	min-width: 0

	label
		margin: 0
		font-weight: 600

	select
		max-width: 100%
		width: 480px

	small
		color: var(--color-text-secondary)

// --- Fecha de actualizacion + boton Actualizar (4.0.24) ---------------------------------------
// Texto a la izquierda y boton a la derecha, en una fila que envuelve: en telefono el boton baja
// debajo del texto y con `margin-left: auto` sigue pegado a la derecha. El boton declara su aspecto
// aca por el mismo motivo que el de Excel del modal de inventario: fuera de .view-header-toolbar un
// b-button sin variant cae en el btn-secondary gris macizo de Bootstrap. Se copia el vocabulario
// (tokens, no valores sueltos) mas el centrado por inline-flex de la regla neutra de
// _toolbar_botones.sass, porque con altura fija y el line-height 1.5 de .btn el texto queda arriba.
.stock-minimo-actualizacion
	display: flex
	flex-direction: row
	align-items: center
	flex-wrap: wrap
	gap: 8px 12px

	&__texto
		flex: 1 1 200px
		min-width: 0
		// Medido el 10/9/2026 en 900 y 1366px: sin esto el texto hereda un centrado del contenedor
		// de la seccion y queda flotando en el medio de la fila mientras el boton va a la derecha;
		// en telefono (donde el span ocupa todo el ancho) se veia a la izquierda. Misma alineacion
		// en los tres anchos.
		text-align: left
		font-size: 0.8125rem
		line-height: 1.35
		color: var(--color-text-secondary)

	&__boton
		flex-shrink: 0
		margin-left: auto
		display: inline-flex
		align-items: center
		justify-content: center
		height: var(--toolbar-control-h)
		padding: 0 12px
		line-height: 1
		border-radius: var(--toolbar-btn-radius)
		background: var(--bg-card)
		border: 1px solid var(--color-border)
		color: var(--color-text-primary)
		box-shadow: var(--toolbar-btn-shadow)

		&:hover,
		&:focus,
		&:not(:disabled):not(.disabled):active
			background: var(--bg-hover)
			border-color: var(--color-border)
			color: var(--color-text-primary)

		// Deshabilitado mientras el job corre: el mismo boton, apagado. Sin esta regla Bootstrap
		// lo pinta gris macizo con letra blanca (`.btn-secondary:disabled`).
		&:disabled,
		&.disabled
			background: var(--bg-card)
			border-color: var(--color-border)
			color: var(--color-text-secondary)

		i
			color: var(--color-text-secondary)

	// Mientras el reporte se recalcula en segundo plano, el icono del boton gira: mismo movimiento
	// que el del aviso de abajo, asi se ve que hay algo en curso sin abrir otra cosa.
	&__icono--girando
		display: inline-block
		animation: stock-minimo-aviso-girar 1.6s linear infinite

// --- Resumen en chips -------------------------------------------------------------------------
// Antes era una `custom-card` con las cuatro filas apiladas. Ahora es una fila de chips que
// envuelve sola: en telefono se acomodan en dos o cuatro renglones sin desbordar.
.stock-minimo-resumen
	display: flex
	flex-direction: row
	flex-wrap: wrap
	gap: var(--toolbar-btn-gap)

	// 🔴 El meta de los chips es `white-space: nowrap` en el vocabulario compartido, donde son textos
	// cortos ("3 ventas", "USD"). Acá son dos frases explicativas, y medido en telefono (375px) el
	// chip de costo de reposicion se salia de la pantalla: `document.body.scrollWidth` daba mas que
	// `window.innerWidth`. Se deja envolver SOLO en esta seccion en vez de tocar _chips_totales.sass,
	// que lo comparten Ventas, Cajas y Comprobantes: ahi el nowrap esta bien y no es problema de ellos.
	::v-deep .totales-chip__meta
		white-space: normal

	// El chip de stock negativo con datos: mismo acento de alerta que el resto del sistema usa para
	// un numero que hay que mirar. En cero se queda neutro, porque no hay nada que senalar.
	::v-deep .totales-chip--negativo
		.totales-chip__icon-wrap
			background: var(--totales-acento-principal-bg)
			color: var(--totales-acento-principal)

		.totales-chip__value
			color: var(--totales-acento-principal)

// --- Aviso de regeneracion --------------------------------------------------------------------
// Mismo tratamiento que el aviso del modal de inventario (mision 36): nota discreta con el icono
// chico al lado del texto. Alla vive anidado bajo el id del modal, asi que no se puede reusar la
// clase desde aca sin sacarla a un partial compartido --y eso toca un archivo fuera del alcance de
// esta mision--. Se copia el LENGUAJE (tokens, no valores sueltos), no el archivo. Queda anotado
// como deuda en el informe.
.stock-minimo-aviso
	display: flex
	flex-direction: row
	align-items: flex-start
	gap: 8px
	margin: 0 0 14px
	padding: 8px 12px
	border-radius: var(--toolbar-btn-radius)
	border: 1px solid var(--color-border)
	background: var(--bg-section)
	font-size: 0.8125rem
	line-height: 1.35
	color: var(--color-text-secondary)

	&__icono
		flex-shrink: 0
		// El icono acompana a la PRIMERA linea del texto: con align-items: flex-start y el mismo
		// line-height que el parrafo queda a su altura, en vez de flotar en el medio cuando el
		// texto entra en dos renglones, que es lo que pasa en telefono.
		line-height: 1.35
		animation: stock-minimo-aviso-girar 1.6s linear infinite

// Aviso de un guardado que falló: nota discreta con el mismo lenguaje de tokens que el aviso de regeneración.
.stock-minimo-mensaje
	display: flex
	flex-direction: row
	align-items: center
	flex-wrap: wrap
	gap: 8px
	padding: 8px 12px
	border-radius: var(--toolbar-btn-radius)
	border: 1px solid var(--color-border)
	background: var(--bg-section)
	color: var(--color-text-primary)
	text-align: left

// Interruptor del filtro «Ver los que no avisan»: área táctil cómoda y sin cortar el texto en teléfono.
.stock-minimo-filtro
	min-height: 36px
	display: flex
	align-items: center
	text-align: left

// --- Barra: buscador + boton de columnas ------------------------------------------------------
.stock-minimo-barra
	display: flex
	flex-direction: row
	align-items: center
	flex-wrap: wrap
	gap: var(--toolbar-btn-gap)

.stock-minimo-search
	position: relative
	display: flex
	align-items: center
	// Deja de ocupar el ancho completo de la pantalla --que es lo que hacia un b-form-input suelto,
	// que es width: 100%-- pero sigue siendo el control mas ancho de la fila y se achica solo
	// cuando no entra.
	flex: 1 1 320px
	max-width: 420px
	min-width: 0

	&__lupa
		position: absolute
		left: 12px
		font-size: 0.875rem
		color: var(--color-text-secondary)
		pointer-events: none

	::v-deep input.form-control
		// Metrica del sistema: la misma altura que todo lo que vive en una barra, y el radio del
		// pill del buscador general, que es altura / 2.
		height: var(--toolbar-control-h)
		border-radius: calc(var(--toolbar-control-h) / 2)
		padding-left: 34px
		padding-right: 12px
		font-size: 0.875rem
		box-shadow: var(--toolbar-btn-shadow)

// Grupo contextual fijo (nombre, mínimo, Avisar): queda pegado a la izquierda al desplazar la tabla.
// Las celdas las dibuja b-table, de ahí el ::v-deep. El fondo evita que se vea lo que pasa por debajo.
::v-deep th.stock-minimo-fija,
::v-deep td.stock-minimo-fija
	position: sticky
	z-index: 2
	box-sizing: border-box
	padding-left: 6px
	padding-right: 6px

::v-deep td.stock-minimo-fija
	background: var(--bg-card)

::v-deep td.stock-minimo-fija--nombre
	white-space: normal
	overflow-wrap: anywhere
	line-height: 1.25
	font-size: 0.8125rem

@keyframes stock-minimo-aviso-girar
	from
		transform: rotate(0deg)
	to
		transform: rotate(360deg)

// Quien pidio menos movimiento en su sistema operativo ve la nota quieta: el aviso no depende de
// la animacion para entenderse.
@media (prefers-reduced-motion: reduce)
	.stock-minimo-aviso__icono,
	.stock-minimo-actualizacion__icono--girando
		animation: none
</style>
