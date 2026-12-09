<template>
	<!--
		Propiedades de la columna de la tabla seleccionada (misión diseno-ticket-comandera, 9/10/2026;
		plan §7.2): el rótulo que imprime, el ancho (− N/24 +, de a media columna), "Salto de línea"
		si la opción lo permite, la negrita del valor (misión pdf-negrita-perfil, solo en una hoja:
		el ticket de comandera no la lleva por columna) y "Quitar de la tabla". Todo se cambia EN EL LUGAR sobre la columna (la
		misma de la tabla de trabajo): la hoja lo ve al instante. Los estilos de las clases
		dpdf-panel__* y dpdf-toggle están en PanelDePropiedades.vue.
	-->
	<div class="dpdf-panel__cuerpo">
		<p class="dpdf-panel__ayuda dpdf-panel__ayuda--parrafo">
			En {{ disenador.es_ticket ? 'el ticket' : 'el PDF' }} el encabezado de esta columna dice «{{ columna.rotulo }}».
		</p>

		<div class="dpdf-panel__bloque">
			<span
			id="dpdf-panel-etiqueta-ancho-columna"
			class="dpdf-panel__etiqueta">Ancho</span>
			<div
			class="dpdf-panel__paso"
			role="group"
			aria-labelledby="dpdf-panel-etiqueta-ancho-columna">
				<button
				type="button"
				class="dpdf-panel__boton"
				:disabled="columna.cols <= 1"
				title="Achicar media columna"
				aria-label="Achicar la columna media columna"
				data-testid="achicar-columna-panel-disenador-pdf"
				@click="disenador.cambiar_ancho_de_columna(columna, -1)">
					<i class="bi bi-dash-lg"></i>
				</button>
				<span
				class="dpdf-panel__valor"
				aria-live="polite"
				data-testid="ancho-columna-panel-disenador-pdf">{{ columna.cols }}/{{ total }}</span>
				<button
				type="button"
				class="dpdf-panel__boton"
				:disabled="columna.cols >= total"
				title="Agrandar media columna"
				aria-label="Agrandar la columna media columna"
				data-testid="agrandar-columna-panel-disenador-pdf"
				@click="disenador.cambiar_ancho_de_columna(columna, 1)">
					<i class="bi bi-plus-lg"></i>
				</button>
			</div>
			<small class="dpdf-panel__ayuda">{{ ayuda_del_ancho }}</small>
		</div>

		<!-- Toggle tipo iOS, como el del cuadro de importes: solo si la columna admite salto de línea -->
		<div
		v-if="columna.permite_salto"
		class="dpdf-panel__bloque">
			<label
			class="dpdf-toggle"
			for="dpdf-panel-salto-columna">
				<input
				id="dpdf-panel-salto-columna"
				type="checkbox"
				:checked="columna.salto"
				data-testid="salto-columna-panel-disenador-pdf"
				@change="disenador.alternar_salto_de_columna(columna)">
				<span class="dpdf-toggle__pista">
					<span class="dpdf-toggle__perilla"></span>
				</span>
				<span class="dpdf-toggle__texto">Salto de línea</span>
			</label>
			<small class="dpdf-panel__ayuda">
				{{ columna.salto ? 'Un texto largo sigue en el renglón de abajo.' : 'Un texto largo se corta al final de la columna.' }}
			</small>
		</div>

		<!--
			Negrita del VALOR de la columna (el rótulo del encabezado ya sale en negrita). Es el mismo B
			que el de los campos (dpdf-panel__alternar). No se ofrece en un ticket de comandera: su tabla
			se imprime con el motor ESC/POS y la negrita se elige por campo, no por columna.
		-->
		<div
		v-if="!disenador.es_ticket"
		class="dpdf-panel__bloque">
			<span
			id="dpdf-panel-etiqueta-negrita-columna"
			class="dpdf-panel__etiqueta">Letra del valor</span>
			<div
			class="dpdf-panel__letra"
			role="group"
			aria-labelledby="dpdf-panel-etiqueta-negrita-columna">
				<button
				type="button"
				class="dpdf-panel__alternar"
				:class="{ 'dpdf-panel__alternar--activo': columna.negrita }"
				:aria-pressed="columna.negrita ? 'true' : 'false'"
				title="Negrita en el valor de esta columna"
				aria-label="Negrita en el valor de esta columna"
				data-testid="negrita-columna-panel-disenador-pdf"
				@click="disenador.alternar_negrita_de_columna(columna)">
					<i class="bi bi-type-bold"></i>
				</button>
			</div>
			<small class="dpdf-panel__ayuda">
				{{ columna.negrita ? 'Los valores de esta columna salen en negrita.' : 'Los valores de esta columna salen en letra normal.' }}
			</small>
		</div>

		<!--
			Solo en el modo catálogo de artículos (misión pdf-articulos-listas-cc): la letra y la
			alineación de la columna, lo que daba la tabla en mm de siempre (show_typography_columns).
			Sin tocarlas, la columna usa la letra y la alineación automáticas del PDF (null).
		-->
		<div
		v-if="disenador.es_catalogo"
		class="dpdf-panel__bloque">
			<span
			id="dpdf-panel-etiqueta-letra-columna"
			class="dpdf-panel__etiqueta">Letra (pt)</span>
			<div
			class="dpdf-panel__paso"
			role="group"
			aria-labelledby="dpdf-panel-etiqueta-letra-columna">
				<button
				type="button"
				class="dpdf-panel__boton"
				:disabled="tamano_de_letra <= letra_minima"
				title="Letra más chica"
				aria-label="Letra de la columna un punto más chica"
				data-testid="achicar-letra-columna-panel-disenador-pdf"
				@click="cambiar_letra(-1)">
					<i class="bi bi-dash-lg"></i>
				</button>
				<span
				class="dpdf-panel__valor"
				aria-live="polite"
				data-testid="letra-columna-panel-disenador-pdf">{{ columna.font_size ? columna.font_size + ' pt' : 'Auto' }}</span>
				<button
				type="button"
				class="dpdf-panel__boton"
				:disabled="tamano_de_letra >= letra_maxima"
				title="Letra más grande"
				aria-label="Letra de la columna un punto más grande"
				data-testid="agrandar-letra-columna-panel-disenador-pdf"
				@click="cambiar_letra(1)">
					<i class="bi bi-plus-lg"></i>
				</button>
			</div>
			<small class="dpdf-panel__ayuda">
				{{ columna.font_size ? 'Esta columna se imprime con letra de ' + columna.font_size + ' pt.' : 'Automática: el PDF elige la letra de la columna.' }}
			</small>
		</div>

		<div
		v-if="disenador.es_catalogo"
		class="dpdf-panel__bloque">
			<span
			id="dpdf-panel-etiqueta-alineacion-columna"
			class="dpdf-panel__etiqueta">Alineación</span>
			<div
			class="dpdf-panel__alineaciones"
			role="radiogroup"
			aria-labelledby="dpdf-panel-etiqueta-alineacion-columna">
				<button
				v-for="opcion in alineaciones"
				:key="opcion.valor"
				type="button"
				role="radio"
				class="dpdf-panel__alternar"
				:class="{ 'dpdf-panel__alternar--activo': columna.text_align === opcion.valor }"
				:aria-checked="columna.text_align === opcion.valor ? 'true' : 'false'"
				:title="opcion.nombre"
				:aria-label="'Alinear la columna ' + opcion.nombre"
				:data-testid="'alineacion-' + opcion.valor + '-columna-panel-disenador-pdf'"
				@click="cambiar_alineacion(opcion.valor)">
					<i
					class="bi"
					:class="opcion.icono"></i>
				</button>
			</div>
			<small class="dpdf-panel__ayuda">
				{{ columna.text_align ? 'Tocá de nuevo la alineación elegida para volver a la automática.' : 'Automática: el PDF alinea según el tipo de dato.' }}
			</small>
		</div>

		<b-button
		variant="outline-danger"
		size="sm"
		class="dpdf-panel__quitar"
		data-testid="quitar-columna-panel-disenador-pdf"
		@click="disenador.quitar_columna(columna)">
			<i class="bi bi-trash3"></i>
			Quitar de la tabla
		</b-button>
	</div>
</template>
<script>
/* Letra de una columna (pt): los límites que acepta la API y desde dónde parten los pasos − / + */
const LETRA_MINIMA_PT = 4
const LETRA_MAXIMA_PT = 24
const LETRA_INICIAL_PT = 8

/* Alineaciones horizontales del pivot de una columna, con su nombre e ícono */
const ALINEACIONES_DE_COLUMNA = [
	{ valor: 'left', nombre: 'A la izquierda', icono: 'bi-text-left' },
	{ valor: 'center', nombre: 'Centrada', icono: 'bi-text-center' },
	{ valor: 'right', nombre: 'A la derecha', icono: 'bi-text-right' },
]

/**
 * Propiedades de una columna de la tabla en el panel del diseñador de PDF (misión
 * diseno-ticket-comandera, 9/10/2026). Las acciones (ancho con el tope de la fila, salto, negrita, quitar)
 * las resuelve el diseñador, que llega por `inject`.
 */
export default {
	name: 'PanelDeColumna',
	inject: ['disenador'],
	props: {
		/* Columna de trabajo seleccionada (ver tabla_del_disenador.js) */
		columna: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Límites de la letra de una columna (los que acepta la API: 4 a 24 pt) */
			letra_minima: LETRA_MINIMA_PT,
			letra_maxima: LETRA_MAXIMA_PT,
			/* Las alineaciones del pivot, con su nombre e ícono (modo catálogo) */
			alineaciones: ALINEACIONES_DE_COLUMNA,
		}
	},
	computed: {
		/**
		 * Letra con la que parten los pasos − / + cuando la columna está en automática.
		 *
		 * @returns {number}
		 */
		tamano_de_letra() {
			return Number(this.columna.font_size) > 0 ? Number(this.columna.font_size) : LETRA_INICIAL_PT
		},
		/**
		 * Medias columnas de la grilla de la tabla.
		 *
		 * @returns {number}
		 */
		total() {
			return this.disenador.total_de_la_tabla
		},
		/**
		 * La ayuda debajo del ancho: cuánto mide en esta hoja y cuánto queda libre en la fila.
		 *
		 * @returns {string}
		 */
		ayuda_del_ancho() {
			let libre = this.disenador.lugar_libre_en_la_tabla
			let texto = 'Unos ' + this.disenador.mm_de_columna(this.columna) + ' mm en esta hoja. '
			/* En un ticket: los caracteres que le tocan en la comandera (sin el espacio que la separa de la siguiente) */
			let en_el_rollo = this.disenador.es_ticket ? this.disenador.caracteres_de_columna(this.columna) : null
			if (en_el_rollo) {
				texto = en_el_rollo.contenido + (en_el_rollo.contenido === 1 ? ' carácter' : ' caracteres') + ' en la comandera. '
			}
			if (libre <= 0) {
				return texto + 'La tabla ocupa todo el ancho: para agrandarla, achicá otra columna.'
			}
			return texto + 'Quedan ' + libre + (libre === 1 ? ' media columna libre.' : ' medias columnas libres.')
		},
	},
	methods: {
		/**
		 * Sube o baja un punto la letra de la columna (modo catálogo), dentro de los límites de la
		 * API. Una columna en automática parte de LETRA_INICIAL_PT.
		 *
		 * @param {number} paso -1 o 1
		 * @returns {void}
		 */
		cambiar_letra(paso) {
			let nueva = this.tamano_de_letra + paso
			if (nueva < LETRA_MINIMA_PT || nueva > LETRA_MAXIMA_PT) {
				return
			}
			this.columna.font_size = nueva
		},
		/**
		 * Elige la alineación de la columna (modo catálogo); tocar la que ya está elegida vuelve a la
		 * automática (null).
		 *
		 * @param {string} valor 'left' | 'center' | 'right'
		 * @returns {void}
		 */
		cambiar_alineacion(valor) {
			this.columna.text_align = this.columna.text_align === valor ? null : valor
		},
	},
}
</script>
