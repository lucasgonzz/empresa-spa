<template>
	<!--
		Bloque de totales del módulo de Ventas (misión 32, 11/8/2026).

		Antes era una hilera de <p> separados por caracteres `|` literales, con dos botones verdes
		`outline-success` colgando a la derecha y el contador de ventas viviendo aparte. Ahora usa el
		mismo vocabulario de chip que el módulo de Cajas —ícono en celda, etiqueta chica arriba, valor
		grande abajo— porque ese problema ya estaba resuelto en este sistema y no hacía falta un
		quinto estilo de tarjeta.

		Permisos (ticket #28, 28/10/2026): Total y Total USD se muestran por defecto;
		`sale.index.hide_total` los oculta solo al empleado que lo tenga tildado.
		Dueño y administradores conservan sus tarjetas. El permiso positivo
		`can('sale.index.total')` gobierna solo lo demás que no es el Total: Cuenta corriente (pesos
		y USD) y el contador de Ventas. `is_admin` sigue gobernando costos, ganancia y los dos
		Excel, igual que antes.

		El importe del Total NO depende de este archivo: la API le acota las ventas a
		las que tiene permitido ver (sale.index.addresses.* / sale.index.employees.*, ver
		ListadoVentasHelper::alcance_permitido) y calcula la suma de todas las páginas.
	-->
	<div
	data-tour="ventas.totales"
	class="ventas-totales">

		<template v-if="!loading">

			<!-- ============ Pesos ============ -->
			<explicacion-de-numero
			class="totales-chip totales-chip--principal"
			v-if="mostrar_total_ventas"
			:explicacion="explicaciones.total">
				<div class="totales-chip__icon-wrap">
					<i
					class="bi bi-cash-stack"
					aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Total</span>
					<span class="totales-chip__value">{{ price(total) }}</span>
					<span
					class="totales-chip__meta"
					v-if="total_selected_payment_method > 0">
						{{ price(total_selected_payment_method) }} en {{ selected_payment_method }}
					</span>
					<!--
						El Total lleva el IVA de lo facturado y la Ganancia no: sin este renglón, la cuenta
						Total − Costos = Ganancia no cierra a la vista y parece un error. Solo aparece cuando
						la API mandó el dato y cuando de verdad hay IVA que descontar.
					-->
					<span
					class="totales-chip__meta"
					v-if="mostrar_total_sin_iva">
						sin IVA: {{ price(total_sin_iva) }}
					</span>
				</div>
			</explicacion-de-numero>

			<!--
				El `d-none d-lg-block` viene de refractor y se conserva: los dos <p> de Costos y
				Ganancia en pesos estaban ocultos abajo de 992px. Es una decisión de qué se muestra y
				esta misión es de disposición, así que no le tocaba cambiarla. (Los de USD nunca las
				tuvieron, así que ahí no hay nada que conservar.)

				`d-lg-flex` y no `d-lg-block`: el chip es un contenedor flex y con `display: block` se
				le desarma la fila de ícono + cuerpo.
			-->
			<explicacion-de-numero
			class="totales-chip d-none d-lg-flex"
			v-if="is_admin"
			:explicacion="explicaciones.costos">
				<div class="totales-chip__icon-wrap">
					<i
					class="bi bi-tag"
					aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Costos</span>
					<span class="totales-chip__value">{{ price(total_cost) }}</span>
					<span
					class="totales-chip__meta"
					v-if="mostrar_costos_sin_iva">
						sin IVA: {{ price(costos_sin_iva) }}
					</span>
				</div>
			</explicacion-de-numero>

			<explicacion-de-numero
			class="totales-chip totales-chip--positivo d-none d-lg-flex"
			v-if="is_admin"
			:explicacion="explicaciones.ganancia">
				<div class="totales-chip__icon-wrap">
					<i
					class="bi bi-graph-up-arrow"
					aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Ganancia</span>
					<span class="totales-chip__value">{{ price(total_ganancia) }}</span>
				</div>
			</explicacion-de-numero>

			<!--
				Este chip tambien perdió su guarda, y va declarado igual que el de dólares aunque la
				misión solo pedía el otro: en refractor iba con `v-if="total_cuenta_corriente_pesos >
				-1"`, que es la misma condición muerta de más abajo y por los mismos motivos. Acá la
				salida es distinta y a propósito: la cuenta corriente en pesos aplica siempre —no hay
				extensión que la habilite—, así que el chip se muestra sin condición. Los dos casos que
				aquella condición ocultaba (un NaN por un ítem sin precio, un saldo negativo real) son
				MÁS frecuentes de este lado, que es donde está el volumen y las notas de crédito.
			-->
			<explicacion-de-numero
			class="totales-chip"
			v-if="can('sale.index.total')"
			:explicacion="explicaciones.cuenta_corriente">
				<div class="totales-chip__icon-wrap">
					<i
					class="bi bi-person-lines-fill"
					aria-hidden="true"></i>
				</div>
				<div class="totales-chip__body">
					<span class="totales-chip__label">Cuenta corriente</span>
					<span class="totales-chip__value">{{ price(total_cuenta_corriente_pesos) }}</span>
				</div>
			</explicacion-de-numero>

			<!-- ============ Dólares ============ -->
			<!--
				🔴 Los CUATRO chips de dólares cuelgan de `hasExtencion('ventas_en_dolares')`, incluido
				el de cuenta corriente. Antes ese último iba condicionado a
				`total_cuenta_corriente_dolar > -1`.

				Lo que la misión pedía verificar era si esa condición distinguía "no hay dato" de "es
				cero". NO lo hacía: el computed arranca en 0 y solo acumula, nunca devuelve null ni
				undefined, así que con cero ventas daba 0 y el renglón se mostraba igual — un "Total
				C/C: usd $0" a un cliente que no vende en dólares.

				Lo que sí filtraba, y conviene tenerlo escrito porque no es evidente, son los dos casos
				en que el acumulador NO es un positivo: si algún ítem viene sin `pivot.price` o sin
				`pivot.amount`, `getTotalItem` multiplica undefined y el total queda en NaN, y
				`NaN > -1` es false; y un neto de cuenta corriente puede ser negativo de verdad, porque
				`totalSale` resta descuentos sin piso y toma el `sale.total` persistido, que una nota de
				crédito deja abajo de cero.

				O sea que la condición vieja hacía DESAPARECER el renglón justo en los dos casos en los
				que hay algo para mirar: un dato roto y un saldo negativo real. Ocultar ahí es peor que
				mostrar. Por eso la extensión la reemplaza en vez de sumarse a ella: no había nada que
				conservar.
			-->
			<!-- Misión venta-en-dolares: los chips en dólares con la configuración prendida, o apagada pero con ventas en dólares (no se esconde plata). -->
			<template v-if="mostrar_chips_dolares">
				<explicacion-de-numero
				class="totales-chip totales-chip--usd"
				v-if="mostrar_total_ventas"
				:explicacion="explicaciones.total_usd">
					<div class="totales-chip__icon-wrap">
						<i
						class="bi bi-currency-exchange"
						aria-hidden="true"></i>
					</div>
					<div class="totales-chip__body">
						<span class="totales-chip__label">Total USD</span>
						<span class="totales-chip__value">{{ price(total_usd) }}</span>
					</div>
				</explicacion-de-numero>

				<explicacion-de-numero
				class="totales-chip totales-chip--usd"
				v-if="is_admin"
				:explicacion="explicaciones.costos_usd">
					<div class="totales-chip__icon-wrap">
						<i
						class="bi bi-tag"
						aria-hidden="true"></i>
					</div>
					<div class="totales-chip__body">
						<span class="totales-chip__label">Costos USD</span>
						<span class="totales-chip__value">{{ price(total_cost_usd) }}</span>
					</div>
				</explicacion-de-numero>

				<explicacion-de-numero
				class="totales-chip totales-chip--usd"
				v-if="is_admin"
				:explicacion="explicaciones.ganancia_usd">
					<div class="totales-chip__icon-wrap">
						<i
						class="bi bi-graph-up-arrow"
						aria-hidden="true"></i>
					</div>
					<div class="totales-chip__body">
						<span class="totales-chip__label">Ganancia USD</span>
						<span class="totales-chip__value">{{ price(total_ganancia_usd) }}</span>
					</div>
				</explicacion-de-numero>

				<explicacion-de-numero
				class="totales-chip totales-chip--usd"
				v-if="can('sale.index.total')"
				:explicacion="explicaciones.cuenta_corriente_usd">
					<div class="totales-chip__icon-wrap">
						<i
						class="bi bi-person-lines-fill"
						aria-hidden="true"></i>
					</div>
					<div class="totales-chip__body">
						<span class="totales-chip__label">Cuenta corriente USD</span>
						<span class="totales-chip__value">{{ price(total_cuenta_corriente_dolar) }}</span>
					</div>
				</explicacion-de-numero>
			</template>

			<!-- ============ Contador y acciones, a la derecha ============ -->
			<div
			v-if="can('sale.index.total')"
			class="ventas-totales__derecha">
				<explicacion-de-numero
				class="totales-chip"
				:explicacion="explicaciones.ventas">
					<div class="totales-chip__icon-wrap">
						<i
						class="bi bi-receipt-cutoff"
						aria-hidden="true"></i>
					</div>
					<div class="totales-chip__body">
						<span class="totales-chip__label">Ventas</span>
						<span class="totales-chip__value">{{ numero_es(cantidad_ventas) }}</span>
					</div>
				</explicacion-de-numero>

				<b-button
				v-if="is_admin"
				@click="export_excel"
				class="ventas-totales__btn">
					<i class="bi bi-download"></i>
					Excel
				</b-button>
				<b-button
				v-if="is_admin"
				@click="export_breakdown_excel"
				class="ventas-totales__btn">
					<i class="bi bi-download"></i>
					Excel full
				</b-button>
			</div>

		</template>

		<!-- Sin m-b-20: el margen inferior lo pone .ventas-totales (15px), y el de bootstrap encima
		     hacia saltar el bloque 5px al terminar de cargar. -->
		<b-skeleton
		v-else
		type="button"
		width="200px"></b-skeleton>
	</div>
</template>
<script>
/**
 * Regla de los chips en dólares de Ventas (misión venta-en-dolares): con «Vendo en dólares» prendido, o
 * apagado pero con algún total en dólares distinto de cero (ventas viejas en dólares: no se esconde plata).
 * Función suelta (recibe el `this` del componente) para usarla igual en el computed y en `explicaciones`.
 *
 * @param {Object} contexto Instancia del componente (hasExtencion y los totales en dólares).
 * @returns {boolean}
 */
function es_visible_en_dolares(contexto) {
	if (contexto.hasExtencion('ventas_en_dolares')) {
		return true
	}
	let totales = [contexto.total_usd, contexto.total_cost_usd, contexto.total_ganancia_usd, contexto.total_cuenta_corriente_dolar]
	return totales.filter(total => Number(total) != 0 && !isNaN(Number(total))).length > 0
}
import sale from '@/mixins/sale'
import explicacion_de_tarjeta from '@/components/ventas/components/explicaciones_totales'
// Import ESTATICO a proposito: este componente es la RAIZ de cada tarjeta de totales. Si fuera un
// chunk perezoso, hasta que bajara (o si fallara la descarga tras un deploy) desapareceria el
// Total mismo y no solo su explicacion.
import ExplicacionDeNumero from '@/components/common/ExplicacionDeNumero'
export default {
	mixins: [sale],
	components: {
		ExplicacionDeNumero,
	},
	computed: {
		/**
		 * ¿Se dibujan los chips y las explicaciones en dólares? Con «Vendo en dólares» prendido, o apagado
		 * pero con algún total en dólares distinto de cero (ventas viejas en dólares).
		 *
		 * @returns {boolean}
		 */
		mostrar_chips_dolares() {
			return es_visible_en_dolares(this)
		},
		mostrar_total_ventas() {
			// can() concede todos los permisos al dueño/admin: invertirlo sin
			// esta excepción les escondería el total aunque no tengan el tilde.
			return this.is_admin || !this.can('sale.index.hide_total')
		},
		loading() {
			return this.$store.state.sale.loading
		},
		selected_payment_method_id() {
			return this.$store.state.sale.payment_method_show_option
		},
		selected_payment_method() {
			let payment_method = this.$store.state.current_acount_payment_method.models.find(p => p.id == this.selected_payment_method_id)
			if (typeof payment_method != 'undefined') {
				return payment_method.name
			}
			return ''
		},
		/*
		 * 🔴 Doble fuente de los totales (14/9/2026).
		 *
		 * En modo paginado por fecha `state.sale.models` es UNA página del día, así que sumar acá
		 * daría el total de esas 25 filas y no el del día: los números vienen calculados en SQL por
		 * la API (`totales_del_dia`, ver mixins/sale.js) sobre el mismo conjunto que se está
		 * mostrando (día o rango + solapa de sucursal/empleado + show options). Cuando no hay
		 * totales del servidor —API vieja, otro módulo, o modo filtrado con una API que no mandó
		 * `totales`— cada computed hace EXACTAMENTE la cuenta de siempre sobre `sales_to_show`.
		 *
		 * (16/10/2026) El modo filtrado (buscador general / filtro de columna / N° de factura) ya
		 * tiene fuente del servidor: la pantalla de Ventas marca su pedido de búsqueda y la API
		 * responde `totales` sobre TODAS las páginas del resultado, acotados a lo que el usuario
		 * puede ver. `totales_del_dia` (mixins/sale.js) los devuelve en ese modo, así que los
		 * computed de abajo no se enteran de si vienen del día o de la búsqueda; solo las
		 * explicaciones lo distinguen (`totales_son_de_busqueda`).
		 *
		 * Las claves del contrato son `pesos.total`, `pesos.costos`, `pesos.ganancia`,
		 * `pesos.cuenta_corriente` (ídem en `dolares`), `cantidad` y `metodo_de_pago.total`.
		 */
		total_selected_payment_method() {
			if (this.totales_del_dia) {
				let metodo_de_pago = this.totales_del_dia.metodo_de_pago
				return Number(metodo_de_pago ? metodo_de_pago.total : 0) || 0
			}
			let total = 0
			if (this.selected_payment_method_id != 'Todos') {
				this.sales_to_show.forEach(sale => {
					let payment_method = sale.current_acount_payment_methods.find(p => p.id == this.selected_payment_method_id)
					if (typeof payment_method != 'undefined') {
						total += Number(payment_method.pivot.amount)
					}
				})
			}
			return total
		},
		total_cuenta_corriente_pesos() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('pesos', 'cuenta_corriente')
			}
			let total = 0
			this.sales_to_show.forEach(model => {
				if (
					model.client_id
					&& !model.omitir_en_cuenta_corriente
					&& this.es_en_pesos(model)
				) {
					total += Number(this.totalSale(model, false))
				}
			})
			return total
		},
		total_cuenta_corriente_dolar() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('dolares', 'cuenta_corriente')
			}
			let total = 0
			this.sales_to_show.forEach(model => {
				if (
					model.client_id
					&& !model.omitir_en_cuenta_corriente
					&& model.moneda_id == 2
				) {
					total += Number(this.totalSale(model, false))
				}
			})
			return total
		},
		total() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('pesos', 'total')
			}
			let total = 0
			this.sales_to_show.forEach(model => {
				if (this.es_en_pesos(model)) {
					total += Number(this.totalSale(model, false))
				}
			})
			return total
		},
		total_cost() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('pesos', 'costos')
			}
			/* Acumulador de costos para ventas en pesos. */
			let total = 0
			this.sales_to_show.forEach(model => {
				if (this.es_en_pesos(model)) {
					total += Number(model.total_cost)
				}
			})
			return total
		},
		total_ganancia() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('pesos', 'ganancia')
			}
			/* Acumulador de ganancia persistida para ventas en pesos. */
			let total = 0
			this.sales_to_show.forEach(model => {
				if (this.es_en_pesos(model)) {
					/* Se usa el campo persistido por backend y no un calculo local. */
					total += Number(model.ganancia)
				}
			})
			return total
		},
		total_usd() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('dolares', 'total')
			}
			/* Acumulador de total de ventas en dolares. */
			let total = 0
			this.sales_to_show.forEach(model => {
				if (model.moneda_id == 2) {
					total += Number(this.totalSale(model, false))
				}
			})
			return total
		},
		total_cost_usd() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('dolares', 'costos')
			}
			/* Acumulador de costos para ventas en dolares. */
			let total = 0
			this.sales_to_show.forEach(model => {
				if (model.moneda_id == 2) {
					total += Number(model.total_cost)
				}
			})
			return total
		},
		total_ganancia_usd() {
			if (this.totales_del_dia) {
				return this.total_del_servidor('dolares', 'ganancia')
			}
			/* Acumulador de ganancia persistida para ventas en dolares. */
			let total = 0
			this.sales_to_show.forEach(model => {
				if (model.moneda_id == 2) {
					/* Se usa el campo persistido por backend y no un calculo local. */
					total += Number(model.ganancia)
				}
			})
			return total
		},
		cantidad_ventas() {
			if (this.totales_del_dia) {
				return Number(this.totales_del_dia.cantidad) || 0
			}
			let total = 0
			this.sales_to_show.forEach(model => {
				total++
			})
			return total
		},
		/**
		 * `total_sin_iva` y `costos_sin_iva`: claves NUEVAS y OPCIONALES de `totales.pesos` (24/9/2026).
		 * Con una API vieja no vienen, y con el buscador o un filtro de columna tampoco hay totales del
		 * servidor: en los dos casos valen null y la pantalla se ve exactamente como antes, sin
		 * renglón "sin IVA".
		 */
		total_sin_iva() {
			return this.total_opcional_del_servidor('pesos', 'total_sin_iva')
		},
		costos_sin_iva() {
			return this.total_opcional_del_servidor('pesos', 'costos_sin_iva')
		},
		/* Cantidad de ventas con comprobante autorizado y el IVA sin medir; null con API vieja. */
		ventas_con_iva_sin_medir() {
			return this.total_opcional_del_servidor('pesos', 'ventas_con_iva_sin_medir')
		},
		/*
		 * El renglón "sin IVA" solo aparece si hay algo que mostrar: si la venta no tiene IVA
		 * declarado, "sin IVA: $X" repetiría el número de arriba y agregaría ruido a cada tarjeta.
		 * La tolerancia de un peso es el redondeo de los centavos.
		 */
		mostrar_total_sin_iva() {
			return this.total_sin_iva !== null && (this.total - this.total_sin_iva) > 1
		},
		mostrar_costos_sin_iva() {
			return this.costos_sin_iva !== null && (this.total_cost - this.costos_sin_iva) > 1
		},
		/**
		 * Las explicaciones de cada tarjeta. Un solo computed con todas, para que dependan del mismo
		 * contexto y se recalculen juntas cuando cambian los totales, no en cada render.
		 */
		explicaciones() {
			let metodo_de_pago = null
			if (this.total_selected_payment_method > 0) {
				metodo_de_pago = {
					nombre: this.selected_payment_method,
					total: this.total_selected_payment_method,
				}
			}
			let contexto = {
				formatear: this.price,
				usa_totales_del_servidor: !!this.totales_del_dia,
				// true si esos totales del servidor son los de una BÚSQUEDA (suma de cualquier fecha, sin
				// período) y no los del día: las explicaciones dejan de hablar de fechas.
				de_busqueda: this.totales_son_de_busqueda,
				total: this.total,
				costos: this.total_cost,
				ganancia: this.total_ganancia,
				total_sin_iva: this.total_sin_iva,
				costos_sin_iva: this.costos_sin_iva,
				sin_medir: this.ventas_con_iva_sin_medir,
				mostrar_consolidadas: !!this.$store.state.sale.mostrar_consolidadas,
				desde: this.from_date,
				tiene_dolares: es_visible_en_dolares(this),
				metodo_de_pago: metodo_de_pago,
			}
			let tarjetas = ['total', 'costos', 'ganancia', 'cuenta_corriente', 'ventas', 'total_usd', 'costos_usd', 'ganancia_usd', 'cuenta_corriente_usd']
			let explicaciones = {}
			tarjetas.forEach(tarjeta => {
				explicaciones[tarjeta] = explicacion_de_tarjeta(tarjeta, contexto)
			})
			return explicaciones
		},
		from_date() {
			return this.$store.state.sale.from_date
		},
		until_date() {
			return this.$store.state.sale.until_date
		},
	},
	methods: {
		/**
		 * ¿La venta cuenta en los totales en PESOS? Todo lo que no es dolares.
		 *
		 * Decision de Lucas (30/9/2026): una venta con `moneda_id` NULL o 0 se trata SIEMPRE como pesos.
		 * Antes los acumuladores comparaban `moneda_id == 1` y una venta sin moneda no sumaba en ninguno
		 * de los dos paneles. Es el espejo de `Sale::EXPRESION_EN_PESOS` de la API, que es quien arma los
		 * mismos totales cuando vienen del servidor (`totales_del_dia`): los dos tienen que decir lo
		 * mismo. Los acumuladores de dolares siguen comparando `== 2`.
		 *
		 * @param {Object} model La venta.
		 * @returns {boolean}
		 */
		es_en_pesos(model) {
			return Number(model.moneda_id) !== 2
		},
		export_excel() {
			this.download_sales_excel('sales/excel/export', 'ventas')
		},
		export_breakdown_excel() {
			this.download_sales_excel('sales/excel/breakdown-export', 'ventas_desglosado')
		},
		/**
		 * Arma el cuerpo del POST con el estado completo del filtro que ve la pantalla.
		 * @returns {Object}
		 */
		build_export_body() {
			let state = this.$store.state.sale
			let scope = this.resolve_view_scope()
			return {
				is_filtered: state.is_filtered,
				filters: state.filters,
				from_date: this.from_date,
				until_date: this.until_date,
				ventas_cobradas_show_option: state.ventas_cobradas_show_option,
				afip_ticket_show_option: state.afip_ticket_show_option,
				payment_method_show_option: state.payment_method_show_option,
				address_id: scope.address_id,
				employee_id: scope.employee_id,
				only_owner: scope.only_owner,
			}
		},
		/**
		 * Lee un total del servidor: `grupo` es 'pesos' o 'dolares', `clave` la columna del
		 * contrato (total / costos / ganancia / cuenta_corriente). Solo se llama con
		 * `totales_del_dia` cargado. Devuelve 0 si el grupo o la clave no vinieron, para no
		 * imprimir NaN en un chip.
		 *
		 * (`resolve_view_scope()`, que estaba acá, vive en mixins/sale.js desde el 14/9/2026;
		 * build_export_body lo sigue llamando igual.)
		 *
		 * @param {string} grupo
		 * @param {string} clave
		 * @returns {number}
		 */
		total_del_servidor(grupo, clave) {
			let grupo_de_totales = this.totales_del_dia[grupo]
			if (!grupo_de_totales) {
				return 0
			}
			return Number(grupo_de_totales[clave]) || 0
		},
		/**
		 * Igual que `total_del_servidor`, pero para claves OPCIONALES: devuelve null cuando la clave no
		 * vino (API vieja, o no hay totales del servidor), y no 0. La diferencia importa: un 0 se
		 * dibujaría como "sin IVA: -" y afirmaría que no hay ventas sin IVA, cuando en realidad el
		 * dato no existe.
		 *
		 * @param {string} grupo
		 * @param {string} clave
		 * @returns {number|null}
		 */
		total_opcional_del_servidor(grupo, clave) {
			if (!this.totales_del_dia) {
				return null
			}
			let grupo_de_totales = this.totales_del_dia[grupo]
			if (!grupo_de_totales) {
				return null
			}
			let valor = grupo_de_totales[clave]
			if (valor === null || typeof valor == 'undefined' || valor === '' || isNaN(Number(valor))) {
				return null
			}
			return Number(valor)
		},
		/**
		 * POST autenticado al endpoint de export; descarga el .xlsx desde la respuesta (blob).
		 * @param {string} endpoint 'sales/excel/export' | 'sales/excel/breakdown-export'
		 * @param {string} filename_prefix Prefijo del nombre del archivo.
		 * @returns {void}
		 */
		download_sales_excel(endpoint, filename_prefix) {
			this.$api.post(endpoint, this.build_export_body(), { responseType: 'blob' })
				.then(res => {
					// Se arma un link temporal para disparar la descarga del blob recibido.
					let url = window.URL.createObjectURL(new Blob([res.data]))
					let a = document.createElement('a')
					a.href = url
					let now = new Date()
					let stamp = ('0' + now.getDate()).slice(-2)
						+ '-' + ('0' + (now.getMonth() + 1)).slice(-2)
						+ '-' + String(now.getFullYear()).slice(-2)
					a.download = filename_prefix + '_' + stamp + '.xlsx'
					document.body.appendChild(a)
					a.click()
					a.remove()
					window.URL.revokeObjectURL(url)
				})
				.catch(() => {
					this.$toast.error('No se pudo generar el Excel', { duration: 4000 })
				})
		},
	}
}
</script>
<style lang="sass">
// El VOCABULARIO del chip --caja, celda del icono, etiqueta, valor y los tres acentos-- ya no vive
// aca: lo declara src/sass/_chips_totales.sass desde la mision 34, porque Comprobantes es el tercer
// modulo que lo necesita y tres copias del mismo chip era la deuda que esta tanda viene a pagar.
//
// Lo que queda es lo que si es propio de este bloque: como se ordenan los chips, que se va a la
// derecha, y los dos botones de Excel.
.ventas-totales
	display: flex
	flex-direction: row
	flex-wrap: wrap
	align-items: stretch
	gap: 10px
	margin-bottom: 15px

	// El contador y los dos Excel se van a la derecha con margin-left auto, no con un
	// justify-content del contenedor: asi los chips de la izquierda siguen pegados entre si cuando
	// la fila se corta y baja.
	&__derecha
		display: flex
		flex-direction: row
		// `stretch` y no `center`: el contenedor estira con la hilera (el padre es align-items:
		// stretch) pero adentro centraba, asi que el chip del contador se quedaba en su alto natural
		// de 52px contra los 56 de sus hermanos y sus bordes quedaban 2px para adentro.
		align-items: stretch
		gap: 10px
		margin-left: auto

	// Los dos Excel toman la altura, el radio y la sombra de los controles de la barra.
	//
	// 🔴 SOBRE EL COLOR, y este parrafo reemplaza al que decia que iban neutros (mision 40,
	// 12/8/2026). La mision 32 los saco del `outline-success` con el argumento correcto de que el
	// verde macizo competia con el unico acento de la pantalla. Lucas lo uso asi y pidio el punto
	// medio: que se distingan de los chips, pero sin volver a ser botones verdes.
	//
	// La solucion es la misma IDEA que usan los botones de modulo del Listado: el color va en el
	// ICONO, y el fondo solo aparece al pasar el mouse. El relleno macizo sigue reservado para el
	// unico acento de la pantalla, asi que la decision de la 32 no se cae: se corrige el valor.
	// (El tono del glifo es el mismo; el relleno del hover queda en 0,12 de alpha contra el 0,10 de
	// aquellos, porque es el valor que ya trae el token de totales. La diferencia no se ve, pero no
	// son el mismo numero y conviene no decir que lo son.)
	//
	// 🔴 Y el verde NO se declara de nuevo: sale de `--totales-acento-positivo`, que vive en
	// src/sass/_chips_totales.sass --el archivo que declara el vocabulario de ESTE bloque de
	// totales, no este <style>-- y que ya tiene su contraparte mas clara en `html.dark-mode`. Es
	// exactamente el mismo #059669 que el `--toolbar-tinte` verde de la barra del Listado. Reusarlo
	// es lo que evita un tercer juego de verdes: el sistema ya tiene dos declarados con los mismos
	// valores, y sumar uno mas para estos dos botones era el camino corto. Que sean dos y no uno
	// esta registrado como hallazgo aparte.
	//
	// La sombra sale de --toolbar-btn-shadow y no de un `none` ni de un valor propio: ese token lo
	// definio la mision 27, y tiene contraparte en oscuro con la proporcion calculada contra la
	// sombra del pill. Estos botones viven FUERA del .view-header-toolbar, asi que las reglas de la
	// barra no los alcanzan solas y hay que nombrar el token: es la unica forma de que no queden
	// planos al lado de sus hermanos de arriba.
	&__btn.btn
		height: var(--toolbar-control-h)
		display: inline-flex
		align-items: center
		gap: 6px
		padding: 0 12px
		font-size: 0.875rem
		line-height: 1
		border-radius: var(--toolbar-btn-radius)
		box-shadow: var(--toolbar-btn-shadow)
		background: var(--bg-card)
		border: 1px solid var(--color-border)
		color: var(--color-text-primary)
		transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease

		&:hover,
		&:focus
			background: var(--totales-acento-positivo-bg)
			border-color: var(--totales-acento-positivo)
			color: var(--color-text-primary)

		// El tinte va SOLO en el glifo. El texto queda en el color primario del sistema: si tambien
		// se pintara, el boton se leeria como un boton verde, que es lo que no se quiere.
		i
			color: var(--totales-acento-positivo)

	@media screen and (max-width: 576px)
		gap: 8px

		&__derecha
			margin-left: 0
			width: 100%

		&__btn.btn
			flex: 1 1 0
</style>
