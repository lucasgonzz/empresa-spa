/** Mensaje cuando no se pudo verificar (o no se conservan) las cotizaciones por artículo. */
const MENSAJE_SIN_VERIFICAR = 'No se pudo verificar que el sistema conserve las cotizaciones por artículo. El comprobante no se guardó; volvé a intentar.'

/** Verifica la capacidad ANTES de escribir: una sesión puede sobrevivir a una rotación del sistema. */
export function instalar_guardia_cotizaciones(instancia, prefijo = '/api/') {
	if (instancia._guardia_cotizaciones_articulos) return
	instancia._guardia_cotizaciones_articulos = true
	instancia.interceptors.request.use(function (config) {
		let ruta = String(config.url || '')
		let escritura = ['post', 'put', 'patch'].indexOf(String(config.method).toLowerCase()) >= 0
		let datos = config.data
		let contrato = datos && typeof datos === 'object' && JSON.stringify(datos).indexOf('cotizacion_origen') >= 0
		if (!escritura || !contrato || !/(^|\/)(sale|budget)(\/|$)/.test(ruta)) return config
		/*
			Banderas del interceptor global de main.js para este GET de verificación. Los toasts rojos genéricos
			("No pudimos conectarnos...", "Volvé a intentar...") se callan SIEMPRE: quien llama (guardar la venta, la
			subida desde el equipo) ya avisa, y un "volvé a intentar" empuja al cajero a cargar la venta de nuevo
			cuando en realidad cayó al equipo (venta duplicada con otro uuid). `skip_navigation_cancel` se hereda
			del pedido original: la subida en segundo plano no se corta por cambiar de pantalla.
		*/
		let opciones = {
			skip_global_error_event: true,
			skip_global_validation_toast: true,
			skip_navigation_cancel: Boolean(config.skip_navigation_cancel),
		}
		return instancia.get(prefijo + 'vender/cotizaciones-articulos', opciones).then(function (res) {
			/*
				El servidor contestó OK pero no conserva cotizaciones por artículo: no es una falla de red (sin
				`causa_de_red`), la venta NO cae al equipo. El mensaje es el mismo de siempre.
			*/
			if (!res.data.supported) {
				let sin_soporte = new Error(MENSAJE_SIN_VERIFICAR)
				sin_soporte.config = config
				throw sin_soporte
			}
			return config
		}, function (causa) {
			/*
				El GET de verificación falló (sin respuesta, 5xx, sesión...). El POST de la venta NUNCA salió, así
				que la venta no se guardó. Se conserva el error original en `causa_de_red` para que
				offline/sale_save_errors.js::reason_to_save_on_device decida si cae al equipo (servidor/red/sesión)
				o no (un 404 de una API vieja, un 4xx de negocio). Sin esto el error no tenía forma de axios y la
				venta se perdía con el servidor caído (misión ventas-offline-ante-errores, ronda 2).
			*/
			let error = new Error(MENSAJE_SIN_VERIFICAR)
			error.causa_de_red = causa
			/*
				El rechazo de un interceptor de REQUEST recorre igual los manejadores de error de los interceptores de
				RESPONSE (main.js). Sin `config` ese manejador no ve `skip_global_error_event` del pedido original y
				muestra el toast rojo "No pudimos conectarnos...", que contradice el aviso de "guardada en este
				equipo". Con el config del POST (que ya trae la bandera) queda callado. NO se agrega `response` ni
				`isAxiosError`: la regla de sale_save_errors.js sigue decidiendo por `causa_de_red`.
			*/
			error.config = config
			throw error
		})
	})
}
