export default {
	methods: {
		/**
		 * Marca una venta como terminada (pide confirmación).
		 *
		 * @param {Object} sale Venta a terminar.
		 * @returns {Promise|undefined} La promesa del PUT si se confirmó; undefined si se canceló
		 *   (las hojas de ruta dependen de este contrato).
		 */
		terminada(sale) {
			if (confirm('¿Esta seguro que quiere marcar la venta '+sale.num+' como terminada?')) {
				this.$store.commit('auth/setMessage', 'Finalizando venta')
				this.$store.commit('auth/setLoading', true)

				return this.$api.put('sale-set-terminada/'+sale.id)
				.then(res => {
					this.$store.commit('auth/setLoading', false)
					if (res.data.ya_estaba_terminada) {
						// Ya la habían terminado (otra persona u otra pantalla): se avisa sin repetir el éxito.
						this.$toast.info(res.data.message)
					} else {
						this.$toast.success('Venta actualizada')
					}
					// La API no devuelve venta si no existe: no se agrega nada al store.
					if (res.data.sale) {
						this.$store.commit('sale/add', res.data.sale)
					}
				})
				.catch(err => {
					console.log(err)
					this.$store.commit('auth/setLoading', false)
					// Si el servidor explicó el problema (venta inexistente, etc.) se muestra ese texto.
					if (err && err.response && err.response.data && err.response.data.message) {
						this.$toast.error(err.response.data.message)
					} else {
						this.$toast.error('No se pudo marcar la venta como terminada. Revisá la conexión y probá de nuevo.')
					}
				})

			}
		}
	}
}
