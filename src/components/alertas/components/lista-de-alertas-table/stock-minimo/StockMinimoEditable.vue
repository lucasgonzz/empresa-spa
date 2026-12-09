<template>
	<!-- Sólo lectura (sin permiso, aviso al iniciar o fila fuera del alcance): el valor como texto. -->
	<span
	v-if="!puede_editar"
	class="stock-minimo-editable__texto"
	data-testid="stock-minimo-editable-lectura">{{ texto_de_lectura }}</span>

	<div v-else class="stock-minimo-editable">
		<input
		type="text"
		inputmode="numeric"
		autocomplete="off"
		class="form-control form-control-sm stock-minimo-editable__campo"
		data-testid="stock-minimo-editable"
		:class="{ 'is-invalid': !!error }"
		:id="id_campo"
		:aria-label="etiqueta_accesible"
		:title="etiqueta"
		:aria-invalid="error ? 'true' : 'false'"
		:aria-describedby="error ? id_error : null"
		:readonly="guardando"
		:aria-busy="guardando ? 'true' : 'false'"
		placeholder="Sin mínimo"
		v-model="texto"
		@blur="guardar"
		@keyup.enter="$event.target.blur()"
		@keyup.esc="descartar">
		<span
		v-if="guardando"
		class="spinner-border spinner-border-sm stock-minimo-editable__spinner"
		role="status"
		aria-label="Guardando"></span>
		<small
		v-if="error"
		:id="id_error"
		role="alert"
		class="stock-minimo-editable__error">{{ error }}</small>
	</div>
</template>
<script>
/**
 * Campo de una celda de la alerta de stock mínimo que edita el mínimo de UN origen:
 *  - `general`: el mínimo del artículo (`address_id` null);
 *  - `origen`: el mínimo que la fila de la alerta está usando (`address_id` de la sucursal, o general
 *    si la fila usa el general como respaldo).
 *
 * Guarda al salir del campo (blur; Enter sale del campo) y sólo si el valor cambió. Mientras guarda el
 * campo queda de sólo lectura, así Enter + blur o dos clics seguidos nunca mandan dos pedidos. Si el
 * guardado falla, el valor confirmado (el que sigue vigente en el servidor) no cambia y lo que escribió
 * la persona queda en el campo, marcado con el error, para reintentar (blur) o descartar (Esc).
 *
 * Props:
 *  - row: fila de la alerta (artículo con `pivot`).
 *  - modo: 'general' | 'origen'.
 *  - puede_editar: false deja el valor como texto.
 *  - nombre_sucursal: nombre de la sucursal de origen (para el rótulo).
 */
export default {
	props: {
		row: { type: Object, required: true },
		modo: { type: String, default: 'origen' },
		puede_editar: { type: Boolean, default: false },
		nombre_sucursal: { type: String, default: '' },
	},
	data() {
		let inicial = this.formatear(this.valor_fila_inicial())
		return {
			// Lo que hay escrito en el campo (puede diferir del confirmado).
			texto: inicial,
			// Último valor que el servidor confirmó (texto normalizado; '' = en blanco).
			confirmado: inicial,
			guardando: false,
			error: '',
		}
	},
	computed: {
		/**
		 * Origen del mínimo que edita este campo: null = general, número = sucursal. En modo `origen`
		 * se usa el origen que informe la API (`pivot.stock_min_address_id`, opcional) y si falta el
		 * `address_id` del pivot de la fila.
		 *
		 * @returns {Number|null}
		 */
		address_id() {
			if (this.modo === 'general') {
				return null
			}
			let pivot = this.row.pivot || {}
			if (typeof pivot.stock_min_address_id != 'undefined') {
				return pivot.stock_min_address_id || null
			}
			return pivot.address_id || null
		},
		/**
		 * Valor vigente que trae la fila para el origen de este campo.
		 *
		 * @returns {Number|String|null}
		 */
		valor_fila() {
			return this.valor_fila_inicial()
		},
		/**
		 * Rótulo corto de qué mínimo es, para el title y el nombre accesible.
		 *
		 * @returns {String}
		 */
		etiqueta() {
			return this.address_id ? 'Mínimo de ' + (this.nombre_sucursal || 'la sucursal') : 'Mínimo general'
		},
		etiqueta_accesible() {
			return this.etiqueta + ' de ' + (this.row.name || 'artículo ' + this.row.id)
		},
		id_campo() {
			return 'stock-min-' + this.modo + '-' + this.row.id + '-' + (this.address_id || 'g')
		},
		id_error() {
			return this.id_campo + '-error'
		},
		texto_de_lectura() {
			return this.confirmado === '' ? '-' : this.confirmado
		},
	},
	watch: {
		/**
		 * Llegó un valor nuevo desde la lista (refresco, otra edición). Se toma como confirmado y, si la
		 * persona no tiene algo escrito pendiente, también se muestra; si tiene algo sin guardar se respeta.
		 */
		valor_fila() {
			let nuevo = this.formatear(this.valor_fila)
			if (this.guardando) {
				return
			}
			if (this.texto === this.confirmado) {
				this.texto = nuevo
			}
			this.confirmado = nuevo
		},
	},
	methods: {
		/**
		 * Valor del mínimo que corresponde a este campo, leído de la fila.
		 *
		 * @returns {Number|String|null}
		 */
		valor_fila_inicial() {
			if (this.modo === 'general') {
				return this.row.stock_min
			}
			return this.row.pivot ? this.row.pivot.stock_min_address : this.row.stock_min
		},
		/**
		 * Normaliza un valor a texto comparable: null/undefined/'' => '', número => sin ceros de más.
		 *
		 * @param {Number|String|null|undefined} valor
		 * @returns {String}
		 */
		formatear(valor) {
			if (valor === null || typeof valor == 'undefined' || String(valor).trim() === '') {
				return ''
			}
			let numero = Number(valor)
			return isNaN(numero) ? String(valor).trim() : String(numero)
		},
		/**
		 * Guarda el mínimo si cambió, es válido y no hay otro guardado en curso de este campo.
		 */
		guardar() {
			let self = this
			if (!this.puede_editar || this.guardando) {
				return
			}
			let nuevo = String(this.texto).trim()
			if (nuevo === this.confirmado) {
				this.texto = nuevo
				this.error = ''
				return
			}
			if (nuevo !== '' && !/^\d+$/.test(nuevo)) {
				this.error = 'Ingresá un número entero, 0 o más.'
				return
			}
			this.error = ''
			this.guardando = true
			this.$store.dispatch('inventory_performance/guardar_stock_minimo_alerta', {
				article_id: this.row.id,
				address_id: this.address_id,
				stock_min: nuevo,
			})
			.then(function () {
				self.confirmado = nuevo
				self.texto = nuevo
				self.guardando = false
				return self.$store.dispatch('inventory_performance/refrescar_tras_guardar')
			})
			.catch(function (err) {
				self.guardando = false
				self.error = self.mensaje_de_error(err)
			})
		},
		/**
		 * Descarta lo escrito y vuelve al valor confirmado.
		 */
		descartar() {
			if (this.guardando) {
				return
			}
			this.texto = this.confirmado
			this.error = ''
		},
		/**
		 * Texto del error según lo que contestó la API (404/405 = API anterior sin esta función).
		 *
		 * @param {Object} err
		 * @returns {String}
		 */
		mensaje_de_error(err) {
			let status = err && err.response ? err.response.status : null
			if (status === 404 || status === 405) {
				return 'Todavía no está disponible en tu versión. Quedó el mínimo anterior.'
			}
			if (status === 403) {
				return 'No tenés permiso para cambiarlo. Quedó el mínimo anterior.'
			}
			return 'No se guardó. Quedó el mínimo anterior; probá de nuevo.'
		},
	},
}
</script>
<style scoped lang="sass">
// Campo del mínimo editable dentro de la tabla de alertas. Sólo tokens: sin hexadecimales fijos (modo oscuro).
.stock-minimo-editable
	position: relative
	display: flex
	flex-direction: column
	align-items: flex-start
	gap: 2px
	min-width: 96px

	&__campo
		width: 96px
		min-height: 36px
		text-align: right
		background: var(--bg-card)
		color: var(--color-text-primary)
		border-color: var(--color-border)

		&[readonly]
			opacity: .7

	&__spinner
		position: absolute
		right: 6px
		top: 10px
		width: 14px
		height: 14px

	&__error
		display: block
		max-width: 220px
		white-space: normal
		text-align: left
		line-height: 1.25
		color: var(--color-danger, #dc3545)

	&__texto
		white-space: nowrap
</style>
