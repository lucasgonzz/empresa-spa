<template>
	<!--
		Resumen fiscal de la Factura A (misión soporte-t205-m75, ticket 205): subtotal sin IVA, IVA por
		alícuota y total con IVA, calculados por la API con el mismo código de la emisión.

		Apagado (opción del negocio en 0, otro comprobante, sin facturación o editando una venta previa)
		el v-if de la raíz no dibuja nada y el componente no hace peticiones.
	-->
	<div
	v-if="mostrar"
	class="vender-context-bar__block resumen-fiscal"
	:class="{ 'resumen-fiscal--no-vigente': !vigente }"
	data-testid="resumen-fiscal-factura-a"
	:data-estado="estado_visible"
	:data-vigente="vigente ? 1 : 0"
	:aria-busy="estado_visible === 'actualizando' ? 'true' : 'false'">

		<!-- Importes (vigentes, o los anteriores en gris mientras se recalcula) -->
		<template v-if="estado_visible === 'ok' || estado_visible === 'actualizando'">
			<span
			v-for="fila in renglones"
			:key="fila.testid"
			class="resumen-fiscal__fila"
			:class="{ 'resumen-fiscal__fila--total': fila.testid === 'resumen-fiscal-total' }"
			:data-testid="fila.testid"
			:data-monto="fila.monto">
				<span class="resumen-fiscal__rotulo">{{ fila.rotulo }}</span>
				<span class="resumen-fiscal__monto">{{ fila.monto_texto }}</span>
			</span>

			<!-- Diferencia entre lo que factura ARCA y el total de la venta -->
			<span
			v-if="hay_diferencia"
			class="resumen-fiscal__fila resumen-fiscal__diferencia"
			data-testid="resumen-fiscal-diferencia"
			:data-monto="diferencia">
				La factura sale por {{ total_factura_texto }}; la venta suma {{ total_venta_texto }}
			</span>

			<span
			v-if="estado_visible === 'actualizando'"
			class="resumen-fiscal__aviso">Actualizando…</span>
		</template>

		<span
		v-else-if="estado_visible === 'calculando'"
		class="resumen-fiscal__aviso">Calculando IVA…</span>

		<span
		v-else-if="estado_visible === 'vacio'"
		class="resumen-fiscal__aviso">Agregá artículos para ver el IVA de la Factura A.</span>

		<!-- Faltan datos fiscales o no disponible: los mensajes de la API, sin importes -->
		<template v-else-if="estado_visible === 'faltan_datos' || estado_visible === 'no_disponible'">
			<span
			v-for="(motivo, indice) in motivos"
			:key="indice"
			class="resumen-fiscal__aviso resumen-fiscal__aviso--motivo">{{ motivo.mensaje }}</span>
		</template>

		<template v-else-if="estado_visible === 'error'">
			<span class="resumen-fiscal__aviso">No se pudo calcular el IVA. Se vuelve a intentar cuando cambies la venta.</span>
			<button
			type="button"
			class="btn btn-link btn-sm resumen-fiscal__reintentar"
			@click="reintentar">Reintentar</button>
		</template>
	</div>
</template>

<script>
/*
	Excepción documentada a la regla del indicador global de carga (auth/setLoading, auth/setMessage):
	este componente consulta MIENTRAS el vendedor tipea y el overlay global bloquearía la pantalla en
	cada tecla. Muestra su propio estado (calculando / actualizando).
*/
import axios from 'axios'
import {
	debe_mostrar_resumen,
	armar_borrador_fiscal,
	firma_del_borrador,
	crear_secuenciador,
	renglones_para_mostrar,
	pesos_para_resumen,
} from '@/utils/vista_fiscal_factura_a'

/* Milisegundos que se espera sin cambios en la venta antes de consultar. */
const DEBOUNCE_MS = 400

/*
	La fila de diferencia sólo se muestra si supera $0,01 (PLAN §2.1 punto 7). La tolerancia de 1e-9
	absorbe el ruido de punto flotante: 5316,07 - 5316,06 da 0,010000000000218 y es un centavo exacto.
*/
const UMBRAL_DIFERENCIA = 0.01 + 1e-9

export default {
	name: 'ResumenFiscalFacturaA',
	data() {
		return {
			/*
				Último resultado aplicado: { estado, importes, motivos, diferencia, firma } o null.
				`firma` es la del borrador que se consultó: sólo es vigente si coincide con la actual.
			*/
			resultado: null,
			/* True si el servidor contestó 403 opcion_apagada: no se muestra nada. */
			apagada_por_el_servidor: false,
			/* Si la última consulta falló (red, HTTP inesperado) con la firma que figura acá. */
			error_de_firma: null,
		}
	},
	created() {
		/* Timer del debounce (no reactivo). */
		this.timer_de_consulta = null
		/* Secuenciador de consultas: descarta respuestas viejas (no reactivo). */
		this.secuenciador = crear_secuenciador()
		if (this.mostrar) {
			this.programar_consulta()
		}
	},
	beforeDestroy() {
		this.cancelar_timer()
		/* Invalida lo que esté en vuelo. */
		this.secuenciador.siguiente()
	},
	computed: {
		/**
		 * Opción del negocio (columna del dueño), 1 prendida. Se prende con la opción de este resumen o con la
		 * de los precios sin IVA en Vender (misión soporte-t251-m83): quien carga neto también ve el IVA acumulado.
		 *
		 * @returns {number}
		 */
		opcion() {
			if (!this.owner) {
				return 0
			}
			const resumen_prendido = Number(this.owner.vender_factura_a_iva_summary) === 1
			const precios_sin_iva_prendido = Number(this.owner.vender_net_unit_prices) === 1
			return resumen_prendido || precios_sin_iva_prendido ? 1 : 0
		},

		/**
		 * Si hay que dibujar el resumen y consultar.
		 *
		 * @returns {boolean}
		 */
		mostrar() {
			const state = this.$store.state.vender
			return !this.apagada_por_el_servidor && debe_mostrar_resumen({
				opcion: this.opcion,
				afip_information_id: state.afip_information_id,
				afip_tipo_comprobante_id: state.afip_tipo_comprobante_id,
				editando_venta_previa: this.$store.getters['vender/previus_sales/editando_venta_previa'],
			})
		},

		/**
		 * Borrador fiscal actual (null si no se muestra: no se arma ni se vigila nada).
		 *
		 * @returns {Object|null}
		 */
		borrador() {
			if (!this.mostrar) return null
			const state = this.$store.state.vender
			return armar_borrador_fiscal(
				state,
				{
					recargos_en_precios_efectivos: this.$store.getters['vender/recargos_en_precios_efectivos'],
					descuentos_en_precios_efectivos: this.$store.getters['vender/descuentos_en_precios_efectivos'],
				},
				this.get_models_by_id('discount', state.discounts_id),
				this.get_models_by_id('surchage', state.surchages_id)
			)
		},

		/**
		 * Firma del borrador actual: cambia sólo si cambia algún valor fiscal.
		 *
		 * @returns {string}
		 */
		firma() {
			return this.borrador ? firma_del_borrador(this.borrador) : ''
		},

		/**
		 * Estado que se ve: calculando, actualizando, ok, vacio, faltan_datos, no_disponible o error.
		 *
		 * @returns {string|null}
		 */
		estado_visible() {
			if (!this.mostrar) return null
			if (this.error_de_firma !== null && this.error_de_firma === this.firma) return 'error'
			if (this.resultado && this.resultado.firma === this.firma) return this.resultado.estado
			/* Hay importes de un borrador anterior: se ven en gris, no vigentes. */
			if (this.resultado && this.resultado.estado === 'ok') return 'actualizando'
			return 'calculando'
		},

		/**
		 * Los importes que se muestran son los del borrador actual.
		 *
		 * @returns {boolean}
		 */
		vigente() {
			return this.estado_visible === 'ok'
		},

		/**
		 * Importes a dibujar (los vigentes, o los anteriores en gris mientras se recalcula).
		 *
		 * @returns {Object|null}
		 */
		importes() {
			return (this.estado_visible === 'ok' || this.estado_visible === 'actualizando') && this.resultado
				? this.resultado.importes
				: null
		},

		/**
		 * Filas de importes.
		 *
		 * @returns {Array}
		 */
		renglones() {
			return this.importes ? renglones_para_mostrar(this.importes) : []
		},

		/**
		 * Mensajes de los motivos de faltan_datos / no_disponible.
		 *
		 * @returns {Array}
		 */
		motivos() {
			return this.resultado ? this.resultado.motivos : []
		},

		/**
		 * Diferencia entre el total de la factura y el de la venta (0 si no hay).
		 *
		 * @returns {number}
		 */
		diferencia() {
			return this.resultado ? Number(this.resultado.diferencia) || 0 : 0
		},

		/**
		 * Si hay que mostrar el renglón de diferencia.
		 *
		 * @returns {boolean}
		 */
		hay_diferencia() {
			return this.importes !== null && Math.abs(this.diferencia) > UMBRAL_DIFERENCIA
		},

		/**
		 * Total de la factura en pesos, formateado.
		 *
		 * @returns {string}
		 */
		total_factura_texto() {
			return this.importes ? pesos_para_resumen(this.importes.total) : ''
		},

		/**
		 * Total de la venta en pesos (total de la factura menos la diferencia), formateado.
		 *
		 * @returns {string}
		 */
		total_venta_texto() {
			return this.importes ? pesos_para_resumen(this.importes.total - this.diferencia) : ''
		},
	},
	watch: {
		/**
		 * Cambió algún valor fiscal de la venta: se reprograma la consulta.
		 */
		firma() {
			if (this.mostrar) {
				this.programar_consulta()
			}
		},

		/**
		 * Se prendió o apagó el resumen. Al apagar se cancela lo pendiente y se invalida lo que
		 * esté en vuelo para que una respuesta tardía no reaparezca.
		 *
		 * @param {boolean} ahora
		 */
		mostrar(ahora) {
			if (ahora) {
				this.programar_consulta()
				return
			}
			this.cancelar_timer()
			this.secuenciador.siguiente()
			this.resultado = null
			this.error_de_firma = null
		},

		/**
		 * Si cambia la opción del negocio se vuelve a preguntar al servidor.
		 */
		opcion() {
			this.apagada_por_el_servidor = false
		},
	},
	methods: {
		/**
		 * Cancela la consulta programada, si hay.
		 */
		cancelar_timer() {
			if (this.timer_de_consulta !== null) {
				clearTimeout(this.timer_de_consulta)
				this.timer_de_consulta = null
			}
		},

		/**
		 * Programa una consulta tras el debounce; un cambio nuevo reinicia la espera.
		 */
		programar_consulta() {
			const self = this
			this.cancelar_timer()
			this.timer_de_consulta = setTimeout(function consultar_tras_debounce() {
				self.timer_de_consulta = null
				self.consultar()
			}, DEBOUNCE_MS)
		},

		/**
		 * Pide a la API el resumen del borrador actual. Descarta la respuesta si hay una consulta
		 * más nueva, si el borrador cambió o si el resumen se ocultó.
		 */
		consultar() {
			if (!this.mostrar) return
			const self = this
			/* Firma del borrador que se envía y número de esta consulta. */
			const firma_enviada = this.firma
			const secuencia = this.secuenciador.siguiente()
			const payload = Object.assign({ secuencia: secuencia }, this.borrador)
			/* skip_global_error_event: un 403/422/corte de red no dispara el aviso global; este componente muestra su propio estado. */
			axios.post('/api/sale-fiscal-preview', payload, { skip_global_error_event: true }).then(function aplicar_respuesta(respuesta) {
				self.recibir_respuesta(secuencia, firma_enviada, respuesta.data)
			}).catch(function aplicar_error(error) {
				self.recibir_error(secuencia, firma_enviada, error)
			})
		},

		/**
		 * Dice si una respuesta todavía corresponde a lo que está en pantalla.
		 *
		 * @param {number} secuencia
		 * @param {string} firma_enviada
		 * @returns {boolean}
		 */
		respuesta_vigente(secuencia, firma_enviada) {
			return this.mostrar && this.secuenciador.es_la_ultima(secuencia) && firma_enviada === this.firma
		},

		/**
		 * Aplica la respuesta 200 de la API.
		 *
		 * @param {number} secuencia
		 * @param {string} firma_enviada
		 * @param {Object} datos cuerpo de la respuesta
		 */
		recibir_respuesta(secuencia, firma_enviada, datos) {
			if (!this.respuesta_vigente(secuencia, firma_enviada)) return
			const estados_conocidos = ['ok', 'vacio', 'faltan_datos', 'no_disponible']
			if (!datos || estados_conocidos.indexOf(datos.estado) === -1 || (datos.estado === 'ok' && !datos.importes)) {
				this.error_de_firma = firma_enviada
				this.resultado = null
				return
			}
			this.error_de_firma = null
			this.resultado = {
				estado: datos.estado,
				importes: datos.importes || null,
				motivos: datos.motivos || [],
				diferencia: datos.diferencia_con_la_venta || 0,
				firma: firma_enviada,
			}
		},

		/**
		 * Aplica un fallo de la consulta (403 opción apagada, red o HTTP inesperado).
		 *
		 * @param {number} secuencia
		 * @param {string} firma_enviada
		 * @param {Object} error
		 */
		recibir_error(secuencia, firma_enviada, error) {
			if (!this.respuesta_vigente(secuencia, firma_enviada)) return
			this.resultado = null
			const respuesta = error && error.response
			if (respuesta && respuesta.status === 403 && respuesta.data && respuesta.data.estado === 'opcion_apagada') {
				this.apagada_por_el_servidor = true
				return
			}
			this.error_de_firma = firma_enviada
		},

		/**
		 * Botón «Reintentar»: vuelve a consultar el borrador actual.
		 */
		reintentar() {
			this.error_de_firma = null
			this.resultado = null
			this.programar_consulta()
		},
	},
}
</script>

<style scoped lang="sass">
/* Bloque del resumen: tablita compacta que se lee junto al total; en teléfono entra en el scroll de la barra */
.resumen-fiscal
	gap: 2px
	min-width: 230px
	max-width: 340px
	color: var(--color-text-primary, #212529)

/* Importes anteriores mientras se recalcula: en gris y sin darse por vigentes */
.resumen-fiscal--no-vigente
	color: var(--color-text-secondary, #6c757d)

.resumen-fiscal--no-vigente .resumen-fiscal__fila
	opacity: 0.55

/* Cada renglón: rótulo a la izquierda y monto a la derecha */
.resumen-fiscal__fila
	display: flex
	justify-content: space-between
	gap: 16px
	font-size: 0.72rem
	white-space: nowrap

.resumen-fiscal__fila--total
	font-weight: 700
	color: var(--color-text-success-strong, #198754)

/* Importes alineados a la derecha entre filas (cifras de igual ancho) */
.resumen-fiscal__monto
	margin-left: auto
	text-align: right
	font-variant-numeric: tabular-nums

/* Mensajes de estado: calculando, vacío, faltan datos, error */
.resumen-fiscal__aviso
	font-size: 0.72rem
	color: var(--color-text-secondary, #6c757d)
	white-space: normal

.resumen-fiscal__diferencia
	color: var(--color-text-secondary, #6c757d)
	white-space: normal

.resumen-fiscal__reintentar
	align-self: flex-start
	padding: 0

// Teléfono: la barra es una fila con scroll horizontal; el bloque nunca es más ancho que la pantalla
// (descontando el margen de la barra), así que al desplazarla se lee entero, sin cortar ni desbordar.
@media screen and (max-width: 767px)
	.resumen-fiscal
		min-width: 0
		max-width: calc(100vw - 48px)

	.resumen-fiscal__aviso
		white-space: normal
</style>
