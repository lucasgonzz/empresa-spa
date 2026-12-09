<template>
	<!-- Boton "Exportar Excel" de la tarjeta IVA de la Posicion Fiscal (misión iva-posicion-fiscal-pv). Baja un
	.xlsx con los mismos parametros que la pantalla (rango de fechas, moneda y punto de venta): un resumen y, por
	cada renglon de IVA, una hoja con el detalle de cada factura, nota de crédito, compra, percepción y retención.
	Mientras el servidor arma el archivo se ve el indicador global de carga (lo maneja el store).

	Usa la misma clase que los botones .txt de al lado (cascada-card__accion-txt, definida por Index.vue). -->
	<button
	type="button"
	class="cascada-card__accion-txt apretable"
	:data-testid="'posicion-fiscal-exportar-excel'"
	:disabled="exportando"
	@click="exportar">
		<i class="bi bi-file-earmark-excel" aria-hidden="true"></i>
		Exportar Excel
	</button>
</template>
<script>
export default {
	data() {
		return {
			/* true mientras el pedido esta en curso: evita pedir dos veces el mismo archivo */
			exportando: false,
		}
	},
	methods: {
		/**
		 * Pide el Excel al store y lo descarga. Si el servidor lo rechaza (por ejemplo, un rango de mas de
		 * 366 dias) muestra su mensaje en un aviso; el store ya apago el indicador global de carga.
		 */
		exportar() {
			if (this.exportando) {
				return
			}

			let self = this
			self.exportando = true

			self.$store.dispatch('reportes/exportarPosicionFiscal')
			.then(resultado => {
				self.exportando = false

				if (resultado && resultado.ok) {
					self.descargar(resultado.blob, resultado.nombre)
				} else {
					self.$toast.error((resultado && resultado.message) || 'No se pudo generar el Excel', { duration: 5000 })
				}
			})
			.catch(err => {
				console.log(err)
				self.exportando = false
				self.$toast.error('No se pudo generar el Excel', { duration: 5000 })
			})
		},
		/**
		 * Dispara la descarga de un blob con un link temporal (mismo patron que ventas/components/Total.vue).
		 *
		 * @param {Blob} blob - el .xlsx recibido
		 * @param {String} nombre - nombre del archivo a guardar
		 */
		descargar(blob, nombre) {
			let url = window.URL.createObjectURL(new Blob([blob]))
			let enlace = document.createElement('a')
			enlace.href = url
			enlace.download = nombre
			document.body.appendChild(enlace)
			enlace.click()
			enlace.remove()
			window.URL.revokeObjectURL(url)
		},
	},
}
</script>
