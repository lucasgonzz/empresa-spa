<template>
<b-modal
hide-footer
size="lg"
:title="title"
id="sale-modification-articles-info">
	<div v-if="articulos_comparados.length">

		<!-- Resumen: cuántos artículos hay de cada tipo (mismo formato que «Dif» de compras) -->
		<div class="mb-3 d-flex flex-wrap" style="gap: 8px">
			<b-badge variant="danger" class="p-2">
				Quitados: {{ contar('quitado') }}
			</b-badge>
			<b-badge variant="warning" class="p-2">
				Cantidad modificada: {{ contar('modificado') }}
			</b-badge>
			<b-badge variant="success" class="p-2">
				Agregados: {{ contar('agregado') }}
			</b-badge>
			<b-badge variant="secondary" class="p-2">
				Sin cambios: {{ contar('sin_cambios') }}
			</b-badge>
		</div>

		<b-table
		:items="articulos_comparados"
		:fields="fields"
		striped
		hover
		small
		responsive
		:tbody-tr-class="clase_de_fila">
			<template #cell(diferencia)="data">
				<span :class="clase_de_diferencia(data.item)">
					{{ diferencia_con_signo(data.item.diferencia) }}
				</span>
			</template>
			<template #cell(estado)="data">
				<b-badge :variant="variante_de_estado(data.item.estado)">
					{{ etiqueta_de_estado(data.item.estado) }}
				</b-badge>
			</template>
		</b-table>
	</div>
	<p v-else class="text-muted">No hay artículos para comparar.</p>
</b-modal>
</template>
<script>
export default {
	props: {
		sale_modification: Object,
	},
	computed: {
		/**
		 * Columnas de la tabla única. Las cantidades pasan por numero_es sólo para mostrarse;
		 * el valor crudo del item no se toca.
		 */
		fields() {
			return [
				{ key: 'nombre', label: 'Artículo' },
				{ key: 'antes', label: 'Antes', formatter: valor => this.numero_es(valor) },
				{ key: 'despues', label: 'Después', formatter: valor => this.numero_es(valor) },
				{ key: 'diferencia', label: 'Diferencia' },
				{ key: 'estado', label: 'Estado' },
			]
		},
		/**
		 * Une los artículos de antes y después (por id) en una sola lista de filas
		 * {id, nombre, antes, despues, diferencia, estado}. Estados: quitado, modificado,
		 * agregado, sin_cambios. Orden: quitados, modificados, agregados, sin cambios.
		 *
		 * @returns {Array}
		 */
		articulos_comparados() {
			if (!this.sale_modification) {
				return []
			}
			let antes = this.sale_modification.articulos_antes_de_actualizar || []
			let despues = this.sale_modification.articulos_despues_de_actualizar || []
			// Filas por id, en orden de aparición (primero los de antes, después los nuevos).
			// Un mismo article.id puede venir en varios renglones (variantes: el pivot tiene id propio),
			// por eso las cantidades se SUMAN por id tanto en antes como en después.
			let filas = []
			let por_id = {}
			// Ids presentes en la lista de después (aunque su cantidad sea 0)
			let ids_despues = {}
			antes.forEach(article => {
				let fila = por_id[article.id]
				if (!fila) {
					fila = {
						id: article.id,
						nombre: article.name,
						antes: 0,
						despues: 0,
					}
					por_id[article.id] = fila
					filas.push(fila)
				}
				fila.antes += Number(article.pivot.amount) || 0
			})
			despues.forEach(article => {
				ids_despues[article.id] = true
				let fila = por_id[article.id]
				if (!fila) {
					fila = {
						id: article.id,
						nombre: article.name,
						antes: 0,
						despues: 0,
						nuevo: true,
					}
					por_id[article.id] = fila
					filas.push(fila)
				}
				fila.despues += Number(article.pivot.amount) || 0
			})
			// Redondeo a 2 decimales (las cantidades son decimal(8,2)) para no mostrar 0,19999999999999996
			let redondear = valor => Math.round(valor * 100) / 100
			// Diferencia y estado de cada fila
			filas.forEach(fila => {
				fila.antes = redondear(fila.antes)
				fila.despues = redondear(fila.despues)
				fila.diferencia = redondear(fila.despues - fila.antes)
				if (fila.nuevo) {
					fila.estado = 'agregado'
				} else if (!ids_despues[fila.id]) {
					fila.estado = 'quitado'
				} else if (fila.diferencia != 0) {
					fila.estado = 'modificado'
				} else {
					fila.estado = 'sin_cambios'
				}
				delete fila.nuevo
			})
			// Orden estable por tipo de cambio
			let orden = ['quitado', 'modificado', 'agregado', 'sin_cambios']
			return orden.reduce((resultado, estado) => {
				return resultado.concat(filas.filter(fila => fila.estado == estado))
			}, [])
		},
		title() {
			if (this.sale_modification) {
				return 'Modificaciones al pasar de "'+this.sale_modification.estado_antes_de_actualizar+'" hacia "'+this.sale_modification.estado_despues_de_actualizar+'"'
			}
			return ''
		}
	},
	methods: {
		/**
		 * Cuántas filas hay de un estado (para los badges de resumen).
		 *
		 * @param {string} estado quitado | modificado | agregado | sin_cambios
		 * @returns {number}
		 */
		contar(estado) {
			return this.articulos_comparados.filter(fila => fila.estado == estado).length
		},
		/**
		 * Clase de Bootstrap para colorear la fila según su estado.
		 *
		 * @param {Object} item Fila de la tabla (puede venir null en el encabezado).
		 * @returns {string}
		 */
		clase_de_fila(item) {
			if (!item) return ''
			let clases = {
				quitado: 'table-danger',
				agregado: 'table-success',
				modificado: 'table-warning',
			}
			return clases[item.estado] || ''
		},
		/**
		 * Variante del badge de estado.
		 *
		 * @param {string} estado
		 * @returns {string}
		 */
		variante_de_estado(estado) {
			let variantes = {
				quitado: 'danger',
				agregado: 'success',
				modificado: 'warning',
			}
			return variantes[estado] || 'secondary'
		},
		/**
		 * Texto del estado para mostrar.
		 *
		 * @param {string} estado
		 * @returns {string}
		 */
		etiqueta_de_estado(estado) {
			let etiquetas = {
				quitado: 'Quitado',
				agregado: 'Agregado',
				modificado: 'Cantidad modificada',
				sin_cambios: 'Sin cambios',
			}
			return etiquetas[estado] || estado
		},
		/**
		 * Diferencia con signo explícito (+3, -2, 0), con formato numérico es-AR.
		 *
		 * @param {number} diferencia
		 * @returns {string}
		 */
		diferencia_con_signo(diferencia) {
			return (diferencia > 0 ? '+' : '') + this.numero_es(diferencia)
		},
		/**
		 * Color del texto de la diferencia: rojo si baja, verde si sube, neutro si no cambia.
		 *
		 * @param {Object} item Fila de la tabla.
		 * @returns {string}
		 */
		clase_de_diferencia(item) {
			if (item.diferencia > 0) return 'text-success'
			if (item.diferencia < 0) return 'text-danger'
			return 'text-muted'
		},
	},
}
</script>
