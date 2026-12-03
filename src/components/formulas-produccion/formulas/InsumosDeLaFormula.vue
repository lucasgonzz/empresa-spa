<template>
	<div class="fp-insumos">

		<!-- Agregar un insumo: se busca el artículo y entra como una línea más. -->
		<b-form-group
		class="fp-insumos__buscador"
		label="Agregar un insumo">
			<search-component
			:key="clave_del_buscador"
			id="formula-insumo-nuevo"
			model_name="article"
			:model="modelo_de_busqueda"
			:prop="{key: 'article_id', text: 'Insumo', search_from_api: true}"
			placeholder="Buscar un insumo para agregar"
			search_from_api
			:show_selected="false"
			:save_if_not_exist="false"
			@setSelected="al_elegir_insumo"></search-component>
		</b-form-group>

		<p
		v-if="!value.length"
		class="fp-insumos__vacio"
		data-testid="formula-sin-insumos">
			Todavía no agregaste insumos.
		</p>

		<!-- El scroll lateral en teléfono es de la tabla, no de la página. -->
		<div
		v-else
		class="fp-insumos__contenedor">
			<table
			class="fp-insumos__tabla"
			data-testid="formula-insumos">
				<thead>
					<tr>
						<th>Insumo</th>
						<th>Cantidad por tanda</th>
						<th>Unidad</th>
						<th class="fp-insumos__numero">En stock</th>
						<th class="fp-insumos__numero">Costo</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="(insumo, index) in value"
					:key="'insumo-' + index + '-' + insumo.article_id"
					data-testid="formula-insumo-fila">
						<td class="fp-insumos__nombre">{{ insumo.name }}</td>
						<td>
							<b-form-input
							type="number"
							min="0"
							step="any"
							class="fp-insumos__cantidad"
							:value="insumo.formula_amount"
							data-testid="formula-insumo-cantidad"
							@input="cambiar_cantidad(index, $event)"
							@change="avisar_cambio"></b-form-input>
						</td>
						<td>
							<b-form-select
							class="fp-insumos__unidad"
							:value="insumo.formula_unit"
							:options="opciones_de_unidad(insumo)"
							data-testid="formula-insumo-unidad"
							@change="cambiar_unidad(index, $event)"></b-form-select>
						</td>
						<td class="fp-insumos__numero">{{ texto_en_stock(insumo) }}</td>
						<td class="fp-insumos__numero">{{ texto_de_costo(insumo) }}</td>
						<td>
							<b-button
							size="sm"
							variant="outline-danger"
							title="Sacar este insumo"
							data-testid="formula-insumo-quitar"
							@click="quitar(index)">
								Quitar
							</b-button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

	</div>
</template>
<script>
import SearchComponent from '@/common-vue/components/search/Index'
import {
	UNIDADES_DE_FORMULA,
	UNIDAD_IGUAL_QUE_EL_INSUMO,
	magnitud_de_unidad_medida,
	unidades_para_magnitud,
	unidad_inicial_para_magnitud,
	cantidad_con_etiqueta,
	formatear_plata,
} from '@/utils/formulas_produccion'

/*
	Tabla de insumos de una fórmula: un buscador para agregar, y por cada insumo la cantidad por
	tanda, la unidad (solo las que se pueden convertir a la del insumo), la cantidad ya convertida
	a la unidad de stock y el costo de la línea, que los calcula la API.

	Se usa con v-model: la lista de insumos es del formulario padre; acá se emite una copia nueva
	en cada cambio.

	Props:
	- value: [{ article_id, name, formula_amount, formula_unit, unidad_medida_id, medida }].
	- lineas_de_costo: [{ article_id, stock_amount, cost }] que devolvió la API.

	Eventos:
	- input: la lista cambió.
	- cambio: hay que volver a calcular el costo.
*/
export default {
	components: {
		/* Buscador de common-vue: sin registrarlo, no se puede agregar ningún insumo. */
		SearchComponent,
	},
	props: {
		value: {
			type: Array,
			required: true,
		},
		lineas_de_costo: {
			type: Array,
			default: function() {
				return []
			},
		},
	},
	data() {
		return {
			/* Modelo del buscador (el search-component escribe `article_id` acá). */
			modelo_de_busqueda: { article_id: 0 },
			/* Se cambia después de cada alta para que el buscador vuelva a quedar vacío. */
			clave_del_buscador: 0,
		}
	},
	methods: {
		/**
		 * Unidad de medida (fila de `unidad_medidas`) del insumo, si se conoce.
		 *
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {Object|null}
		 */
		unidad_de_stock(insumo) {
			if (!insumo.unidad_medida_id) {
				return null
			}
			let unidades = this.$store.state.unidad_medida.models || []
			let encontrada = null
			unidades.forEach(function(unidad) {
				if (unidad.id == insumo.unidad_medida_id) {
					encontrada = unidad
				}
			})
			return encontrada
		},
		/**
		 * Magnitud del insumo. Si no se conoce su unidad de stock (fórmula cargada desde la API sin
		 * ese dato), se deduce de la unidad con la que se guardó la fórmula.
		 *
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {String|null|undefined} undefined si no se puede saber (se ofrecen todas).
		 */
		magnitud_del_insumo(insumo) {
			if (insumo.unidad_medida_id && this.unidad_de_stock(insumo)) {
				return magnitud_de_unidad_medida(this.unidad_de_stock(insumo))
			}
			let guardada = null
			UNIDADES_DE_FORMULA.forEach(function(unidad) {
				if (unidad.key == insumo.formula_unit) {
					guardada = unidad
				}
			})
			return guardada ? guardada.magnitud : undefined
		},
		/**
		 * Opciones del select de unidad para un insumo: solo las que se pueden convertir.
		 *
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {Array} [{ value, text }]
		 */
		opciones_de_unidad(insumo) {
			let magnitud = this.magnitud_del_insumo(insumo)
			let unidades = magnitud === undefined ? UNIDADES_DE_FORMULA : unidades_para_magnitud(magnitud)
			let nombre_de_stock = this.unidad_de_stock(insumo) ? this.unidad_de_stock(insumo).name : ''
			let opciones = []
			unidades.forEach(function(unidad) {
				opciones.push({
					value: unidad.key,
					text: unidad.key == UNIDAD_IGUAL_QUE_EL_INSUMO
						? 'Igual que el insumo' + (nombre_de_stock ? ' (' + nombre_de_stock.toLowerCase() + ')' : '')
						: unidad.texto,
				})
			})
			return opciones
		},
		/**
		 * Línea de costo que mandó la API para un insumo.
		 *
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {Object|null}
		 */
		linea_de_costo(insumo) {
			let encontrada = null
			this.lineas_de_costo.forEach(function(linea) {
				if (linea.article_id == insumo.article_id) {
					encontrada = linea
				}
			})
			return encontrada
		},
		/**
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {String} La cantidad convertida a la unidad de stock ("2,90 litro"), o un guion.
		 */
		texto_en_stock(insumo) {
			let linea = this.linea_de_costo(insumo)
			if (!linea) {
				return '—'
			}
			let unidad = this.unidad_de_stock(insumo)
			/* Con insumos en bulto la API manda la etiqueta ("bolsa (25 kg)") y la equivalencia en unidad base. */
			return cantidad_con_etiqueta(linea.stock_amount, {
				stock_unit: linea.stock_unit,
				stock_equivalent: linea.stock_equivalent,
				unit_name: unidad ? unidad.name : '',
				medida: insumo.medida,
			})
		},
		/**
		 * @param {Object} insumo Línea de la fórmula.
		 * @returns {String} Costo de la línea en pesos, o un guion.
		 */
		texto_de_costo(insumo) {
			let linea = this.linea_de_costo(insumo)
			return linea ? formatear_plata(linea.cost) : '—'
		},
		/**
		 * Agrega el insumo elegido en el buscador, con la unidad más cómoda para su magnitud.
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_insumo(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			let articulo = resultado.model
			let ya_esta = this.value.some(function(insumo) {
				return insumo.article_id == articulo.id
			})
			if (ya_esta) {
				this.$toast.warning(articulo.name + ' ya está en la fórmula')
				this.clave_del_buscador++
				return
			}
			let unidades = this.$store.state.unidad_medida.models || []
			let unidad_de_stock = null
			unidades.forEach(function(unidad) {
				if (unidad.id == articulo.unidad_medida_id) {
					unidad_de_stock = unidad
				}
			})
			let lista = this.value.slice()
			lista.push({
				article_id: articulo.id,
				name: articulo.name,
				formula_amount: '',
				formula_unit: unidad_inicial_para_magnitud(magnitud_de_unidad_medida(unidad_de_stock)),
				unidad_medida_id: articulo.unidad_medida_id,
				medida: articulo.medida,
			})
			this.$emit('input', lista)
			this.clave_del_buscador++
		},
		/**
		 * Cambia la cantidad de una línea (no pide el costo hasta que el campo pierde el foco).
		 *
		 * @param {Number} index Posición de la línea.
		 * @param {String} cantidad Lo que se escribió.
		 * @returns {void}
		 */
		cambiar_cantidad(index, cantidad) {
			let lista = this.value.slice()
			lista[index] = Object.assign({}, lista[index], { formula_amount: cantidad })
			this.$emit('input', lista)
		},
		/**
		 * Cambia la unidad de una línea y vuelve a calcular el costo.
		 *
		 * @param {Number} index Posición de la línea.
		 * @param {String} unidad Clave de unidad de fórmula.
		 * @returns {void}
		 */
		cambiar_unidad(index, unidad) {
			let lista = this.value.slice()
			lista[index] = Object.assign({}, lista[index], { formula_unit: unidad })
			this.$emit('input', lista)
			this.avisar_cambio()
		},
		/**
		 * Saca una línea de la fórmula.
		 *
		 * @param {Number} index Posición de la línea.
		 * @returns {void}
		 */
		quitar(index) {
			let lista = this.value.slice()
			lista.splice(index, 1)
			this.$emit('input', lista)
			this.avisar_cambio()
		},
		/**
		 * Le avisa al formulario que tiene que recalcular el costo.
		 *
		 * @returns {void}
		 */
		avisar_cambio() {
			this.$emit('cambio')
		},
	},
}
</script>
<style lang="sass">
.fp-insumos
	&__vacio
		color: var(--color-text-secondary)

	/* El scroll lateral es de la tabla, no de la página. */
	&__contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 8px 10px
			border-top: 1px solid var(--color-border-secondary)
			vertical-align: middle
			white-space: nowrap
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem

	&__nombre
		min-width: 140px
		white-space: normal

	&__cantidad
		min-width: 110px

	&__unidad
		min-width: 150px

	&__numero
		text-align: right
</style>
