<template>
	<div class="contab-libro">

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger"
		data-testid="contabilidad-libro-error">
			No se pudo armar el libro. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<reconciliation-alert
			:libro="libro"
			:datos="datos"></reconciliation-alert>

			<!-- Comprobantes a los que les faltan datos: el TXT no se puede bajar hasta completarlos. -->
			<b-alert
			v-if="cantidad_incompletos"
			show
			variant="warning"
			data-testid="contabilidad-libro-incompletos">
				Hay {{ cantidad_incompletos }} comprobante{{ cantidad_incompletos == 1 ? '' : 's' }} sin los datos
				que pide ARCA. Podés mirar el libro, pero hasta completarlos no se pueden bajar los archivos.
				<template v-if="libro == 'compras' && !puede_editar">
					Para completarlos hace falta el permiso para editar la contabilidad.
				</template>
			</b-alert>

			<!-- Error al bajar el TXT (por ejemplo, la API encontró incompletos que el libro no marcaba). -->
			<b-alert
			v-if="error_de_descarga"
			show
			variant="danger"
			dismissible
			data-testid="contabilidad-libro-error-txt"
			@dismissed="error_de_descarga = null">
				{{ error_de_descarga.message || 'No se pudo bajar el archivo.' }}
				<ul
				v-if="error_de_descarga.incompletos.length"
				class="contab-libro__lista">
					<li
					v-for="(item, index) in error_de_descarga.incompletos"
					:key="index">
						{{ etiqueta_de_origen(item.source_type, item.source_id) }}<template v-if="item.motivo">: {{ item.motivo }}</template>
					</li>
				</ul>
			</b-alert>

			<div class="contab-libro__acciones">
				<b-button
				variant="primary"
				class="btn-modulo"
				data-testid="contabilidad-libro-txt-comprobantes"
				:disabled="!renglones.length || cantidad_incompletos > 0 || descargando"
				@click="bajar_txt('comprobantes')">
					TXT comprobantes
				</b-button>
				<b-button
				variant="outline-primary"
				class="btn-modulo"
				data-testid="contabilidad-libro-txt-alicuotas"
				:disabled="!renglones.length || cantidad_incompletos > 0 || descargando"
				@click="bajar_txt('alicuotas')">
					TXT alícuotas
				</b-button>
				<small class="contab-libro__ayuda">
					Archivos del Libro IVA Digital de ARCA, con los importes en pesos.
				</small>
			</div>

			<b-alert
			v-if="!renglones.length"
			show
			variant="info"
			data-testid="contabilidad-libro-vacio">
				No hay comprobantes en {{ nombre_del_mes }}.
			</b-alert>

			<div
			v-else
			class="tabla-modulo-wrapper">
				<b-table
				responsive
				hover
				table-class="tabla-modulo contab-libro__tabla"
				:fields="campos"
				:items="renglones"
				:tbody-tr-class="clase_de_fila"
				primary-key="clave">

					<template #cell(fecha)="data">
						{{ fecha_corta(data.item.fecha) }}
					</template>

					<template #cell(comprobante)="data">
						<div>{{ tipo_y_numero(data.item) }}</div>
						<!-- El renglón incompleto dice qué le falta, con la salida más a mano. -->
						<div
						v-if="data.item.incompleto"
						class="contab-libro__incompleto">
							<b-badge variant="warning">Incompleto</b-badge>
							<small>{{ data.item.motivo_incompleto }}</small>
						</div>
					</template>

					<template #cell(acciones)="data">
						<b-button
						v-if="libro == 'compras' && puede_editar"
						size="sm"
						:variant="data.item.incompleto ? 'warning' : 'outline-secondary'"
						:data-testid="'contabilidad-libro-completar-' + data.item.source_id"
						@click="$emit('completar-documento', data.item)">
							{{ data.item.incompleto ? 'Completar' : 'Editar' }}
						</b-button>
					</template>

					<template #custom-foot>
						<b-tr class="contab-libro__totales">
							<b-th
							v-for="(campo, index) in campos"
							:key="campo.key"
							:class="campo.class">
								<template v-if="index == 0">Totales</template>
								<template v-else-if="campo.total">{{ importe(total_de_columna(campo.key)) }}</template>
							</b-th>
						</b-tr>
					</template>

				</b-table>
			</div>

			<small
			v-if="renglones.length"
			class="contab-libro__ayuda contab-libro__ayuda--pie">
				<template v-if="libro == 'ventas'">Las notas de crédito restan: figuran con importes negativos.</template>
				<template v-else>En las facturas B y C el IVA no es crédito fiscal: figura en «IVA» pero no suma al crédito.</template>
			</small>

		</template>

	</div>
</template>
<script>
import {
	formato_importe, a_numero, fecha_corta, nombre_de_mes, etiqueta_de_alicuota, etiqueta_de_origen,
	etiqueta_de_tipo_de_comprobante, numero_de_comprobante, codigos_de_alicuotas, aplanar_renglones,
} from '@/store/accounting'
import ReconciliationAlert from '@/components/accounting/vat-books/ReconciliationAlert'

/*
	Libro de IVA de un mes (ventas o compras): el listado de comprobantes con sus importes por alícuota, los
	totales, la franja de cuadre contra el mayor y los dos archivos TXT para el Libro IVA Digital de ARCA.

	Props:
	- libro: 'ventas' | 'compras'.
	- mes: 'AAAA-MM'.
	- puede_editar: el usuario tiene `contabilidad.editar` (sólo así aparece «Completar»).

	Eventos:
	- completar-documento: se tocó «Completar» / «Editar» en un renglón de compras (viaja el renglón).

	El orquestador vuelve a montar este componente (con `key`) cuando cambia el mes, el libro o hay datos nuevos.
*/
export default {
	components: {
		ReconciliationAlert,
	},
	props: {
		libro: {
			type: String,
			required: true,
		},
		mes: {
			type: String,
			required: true,
		},
		puede_editar: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Cuerpo del libro tal como lo manda la API (null si falló). */
			datos: null,
			/* Hay una descarga en vuelo (candado del doble clic). */
			descargando: false,
			/* Error de la última descarga: { message, incompletos } o null. */
			error_de_descarga: null,
		}
	},
	computed: {
		nombre_del_mes() {
			return nombre_de_mes(this.mes)
		},
		/**
		 * Columnas de alícuota del libro, ordenadas por tasa.
		 *
		 * @returns {Array}
		 */
		codigos() {
			return this.datos ? codigos_de_alicuotas(this.datos.totals) : []
		},
		/**
		 * Renglones del libro con una columna de neto y de IVA por alícuota y su clave única.
		 *
		 * @returns {Array}
		 */
		renglones() {
			if (!this.datos) {
				return []
			}
			let planos = aplanar_renglones(this.datos.models || [], this.codigos)
			planos.forEach(function(plano) {
				plano.clave = plano.source_type + '-' + plano.source_id
			})
			return planos
		},
		/**
		 * Cantidad de comprobantes a los que les faltan datos.
		 *
		 * @returns {Number}
		 */
		cantidad_incompletos() {
			return this.renglones.filter(function(renglon) {
				return !!renglon.incompleto
			}).length
		},
		/**
		 * Columnas de la tabla. `total` marca las que suman en el pie.
		 *
		 * @returns {Array}
		 */
		campos() {
			let self = this
			let formatear = function(valor) {
				return formato_importe(valor)
			}
			let numerica = function(key, label) {
				return { key: key, label: label, class: 'text-right', formatter: formatear, total: true }
			}
			let campos = [
				{ key: 'fecha', label: 'Fecha' },
				{ key: 'comprobante', label: 'Comprobante' },
				{ key: 'doc_numero', label: 'Documento' },
				{ key: 'denominacion', label: 'Denominación' },
			]
			this.codigos.forEach(function(codigo) {
				campos.push(numerica('neto_' + codigo, 'Neto ' + etiqueta_de_alicuota(codigo)))
				campos.push(numerica('iva_' + codigo, 'IVA ' + etiqueta_de_alicuota(codigo)))
			})
			campos.push(numerica('exento', 'Exento'))
			campos.push(numerica('no_gravado', 'No gravado'))
			if (self.libro == 'compras') {
				campos.push(numerica('percepcion_iva', 'Percep. IVA'))
				campos.push(numerica('percepcion_iibb', 'Percep. IIBB'))
				campos.push(numerica('otros_tributos', 'Otros tributos'))
				campos.push(numerica('iva', 'IVA cargado'))
				campos.push(numerica('credito_fiscal', 'Crédito fiscal'))
			} else {
				campos.push(numerica('iva', 'IVA'))
			}
			campos.push(numerica('total', 'Total'))
			if (self.libro == 'compras') {
				campos.push({ key: 'acciones', label: '' })
			}
			return campos
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide el libro del mes.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('accounting/cargar_libro_de_iva', { libro: this.libro, mes: this.mes })
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
			})
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * @param {String} tipo Tabla de origen.
		 * @param {Number} id
		 * @returns {String} Por ejemplo 'Gasto #9'.
		 */
		etiqueta_de_origen(tipo, id) {
			return etiqueta_de_origen(tipo, id)
		},
		/**
		 * Tipo y número del comprobante como se lee en papel: «Factura A 0001-00000001».
		 *
		 * @param {Object} renglon
		 * @returns {String}
		 */
		tipo_y_numero(renglon) {
			let numero = numero_de_comprobante(renglon.punto_venta, renglon.cbte_numero)
			let tipo = etiqueta_de_tipo_de_comprobante(renglon.cbte_tipo)
			return (tipo + ' ' + numero).trim()
		},
		/**
		 * Suma de una columna para el pie: sale de los totales de la API y, donde la API no manda total
		 * (otros tributos), de los renglones.
		 *
		 * @param {String} clave Clave de la columna.
		 * @returns {Number}
		 */
		total_de_columna(clave) {
			let totales = this.datos.totals || {}
			let partes = /^(neto|iva)_(\d{4})$/.exec(clave)
			if (partes) {
				let alicuota = (totales.alicuotas || []).filter(function(item) {
					return item.codigo == partes[2]
				})[0]
				return alicuota ? a_numero(alicuota[partes[1]]) : 0
			}
			if (totales[clave] !== undefined) {
				return a_numero(totales[clave])
			}
			let suma = 0
			this.renglones.forEach(function(renglon) {
				suma += a_numero(renglon[clave])
			})
			return suma
		},
		/**
		 * Clase de la fila: los comprobantes incompletos se resaltan.
		 *
		 * @param {Object} fila
		 * @returns {String}
		 */
		clase_de_fila(fila) {
			return fila && fila.incompleto ? 'contab-libro__fila contab-libro__fila--incompleta' : 'contab-libro__fila'
		},
		/**
		 * Baja un TXT. Si el libro no cuadra con el mayor, antes pide confirmación (el TXT sale igual: el
		 * descuadre se avisa pero no bloquea).
		 *
		 * @param {String} archivo 'comprobantes' | 'alicuotas'
		 * @returns {void}
		 */
		bajar_txt(archivo) {
			let self = this
			if (this.datos.cuadra) {
				this.pedir_txt(archivo)
				return
			}
			this.$bvModal.msgBoxConfirm(
				'El libro no cuadra con el mayor por $ ' + formato_importe(Math.abs(a_numero(this.datos.diferencia))) + '. ¿Bajar igual?',
				{
					title: 'El libro no cuadra',
					okTitle: 'Bajar igual',
					cancelTitle: 'Cancelar',
					okVariant: 'warning',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.pedir_txt(archivo)
				}
			})
		},
		/**
		 * Pide el archivo a la API y lo entrega al navegador. Un archivo vacío (sin registros) no se baja.
		 *
		 * @param {String} archivo 'comprobantes' | 'alicuotas'
		 * @returns {void}
		 */
		pedir_txt(archivo) {
			if (this.descargando) {
				return
			}
			let self = this
			this.descargando = true
			this.error_de_descarga = null
			this.$store.dispatch('accounting/descargar_txt_de_iva', { libro: this.libro, archivo: archivo, mes: this.mes })
			.then(function(archivo_listo) {
				self.descargando = false
				if (!archivo_listo.datos || archivo_listo.datos.size === 0) {
					self.$toast.info('Ese archivo no tiene registros en este mes: no hace falta subirlo a ARCA.')
					return
				}
				self.entregar_archivo(archivo_listo.datos, archivo_listo.nombre)
			})
			.catch(function(err) {
				self.descargando = false
				console.log(err)
				self.error_de_descarga = err && err.detalle ? err.detalle : { message: 'No se pudo bajar el archivo.', incompletos: [] }
			})
		},
		/**
		 * Dispara la descarga de un blob con el nombre dado.
		 *
		 * @param {Blob} datos Contenido del archivo.
		 * @param {String} nombre Nombre del archivo.
		 * @returns {void}
		 */
		entregar_archivo(datos, nombre) {
			let direccion = URL.createObjectURL(new Blob([datos], { type: 'text/plain;charset=utf-8' }))
			let enlace = document.createElement('a')
			enlace.href = direccion
			enlace.download = nombre
			document.body.appendChild(enlace)
			enlace.click()
			document.body.removeChild(enlace)
			URL.revokeObjectURL(direccion)
		},
	},
}
</script>
<style lang="sass">
.contab-libro
	&__acciones
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px
		margin-bottom: 12px

	&__ayuda
		color: var(--color-text-secondary)
		&--pie
			display: block
			margin-top: 6px

	&__lista
		margin: 8px 0 0
		padding-left: 18px

	&__tabla
		// Piso de ancho: con tantas columnas de alícuota la tabla scrollea dentro de su caja, no la página.
		min-width: 1100px
		td, th
			font-variant-numeric: tabular-nums
			white-space: nowrap

	&__incompleto
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 6px
		white-space: normal

// El estilo va en el <td> y no en el <tr> porque _tables.sass y _dark_theme.sass pintan el <tr> con !important
// (ver _controles_modulo.sass).
.tabla-modulo-wrapper .tabla-modulo .contab-libro__fila--incompleta td
	background: var(--bg-section)
	border-top: 1px solid var(--color-text-warning-strong, #7a5b00)

.tabla-modulo-wrapper .tabla-modulo .contab-libro__totales th
	font-weight: 700
	border-top: 2px solid var(--color-border)
</style>
