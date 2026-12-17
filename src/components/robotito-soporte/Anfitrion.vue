<template>
	<div>
		<slot :pendiente="pendiente" :ocupado="ocupado" :iniciar="iniciar" :descartar="descartar" :visible="marcar_visible"></slot>
		<div ref="contenido_guardado" hidden>
			<cabecera-tarjeta
			v-if="activa"
			ref="cabecera"
			:paso="activa.paso || 1"
			:total="activa.total"></cabecera-tarjeta>
			<pregunta
			v-if="activa && !activa.welcome && hasExtencion('support_chat')"
			ref="pregunta"
			v-model="pregunta"
			:error="error_pregunta"
			:espera="esperando_guia"
			:bloqueada="pregunta_bloqueada"
			:enviando="enviando_pregunta"
			@cambio="refrescar_vineta"
			@enviar="enviar_pregunta"></pregunta>
		</div>
		<valoracion
		v-if="para_valorar && !modal_prioritario"
		:titulo="para_valorar.titulo"
		:guardando="guardando_valoracion"
		:error="error_valoracion"
		@guardar="guardar_valoracion"
		@cerrar="para_valorar = null"></valoracion>
	</div>
</template>

<script>
import CabeceraTarjeta from './CabeceraTarjeta'
import Pregunta from './Pregunta'
import Valoracion from './Valoracion'
import { pasos_de_soporte, tema_de_soporte_conocido } from '@/tours/soporte'
import { TEMA_GUIA_DINAMICA } from '@/tours/soporte-dinamico'
import { TEMA_REVERTIR_IMPORTACION } from '@/tours/importacion-soporte'
import { despejar_paso } from '@/tours/capas-de-soporte'
import { welcome_steps } from '@/tours/welcome'
import { recorrido_del_dueno, clave_del_recorrido, welcome_tour_pending, save_welcome_action } from '@/components/prueba/primer-recorrido'
import { tarjeta_va_arriba } from './posicion-tarjeta'

const RUTA = '/api/support-tour/'
const OPCIONES_HTTP = { skip_navigation_cancel: true, skip_global_error_event: true, timeout: 12000 }
const CLASE_TUTORIALES = 'robotito-tour-tutoriales'
const CLASE_CAPA_OCULTA = 'robotito-capa-con-borrador'
const CLASE_TARJETA_ARRIBA = 'tour-tarjeta-acoplada--arriba'
const ESPERA_GUIA_MS = 240000
const CONSULTA_GUIA_MS = 5000
const MODALES_ANTES_DE_VALORAR = {
	'confirm-rollback-import': 'article',
	'export-history': 'article',
	surchage: 'abm',
	discount: 'abm',
}

export default {
	components: { CabeceraTarjeta, Pregunta, Valoracion },
	props: {
		usuario_id: { type: [Number, String], default: null },
		/* Este identificador habilita solo la guía local del dueño que contrató durante la prueba. */
		local_welcome_id: { type: [Number, String], default: null },
	},
	data() {
		return {
			pendientes: [],
			activa: null,
			ocupado: false,
			pregunta: '',
			pregunta_bloqueada: false,
			enviando_pregunta: false,
			esperando_guia: '',
			error_pregunta: '',
			para_valorar: null,
			modal_prioritario: null,
			guardando_valoracion: false,
			error_valoracion: '',
		}
	},
	computed: {
		/** Espera a que la sesión sea propia y a que termine cualquier guía o valoración previa. */
		welcome_key() {
			const owner_id = this.usuario_id || this.local_welcome_id
			if (!owner_id || this.activa || this.para_valorar || this.ocupado || this.modal_prioritario) return null
			if (['login', 'passwordReset', 'pruebaTerminada'].includes(this.$route.name)) return null
			const user = this.$store.state.auth.user
			return user && user.id === owner_id && welcome_tour_pending(recorrido_del_dueno(user))
				? clave_del_recorrido(user) : null
		},
		pendiente() {
			return this.activa || this.para_valorar ? null : this.pendientes[0] || null
		},
	},
	watch: {
		/** Una confirmación del video o de su retiro puede llegar en cualquier pantalla. */
		welcome_key(key) {
			if (key) this.start_welcome()
		},
		'$route.name'(ruta, anterior) {
			// Al cambiar de pantalla el modal se puede desmontar sin emitir hidden.
			if (MODALES_ANTES_DE_VALORAR[this.modal_prioritario] === anterior && ruta !== anterior) {
				this.modal_prioritario = null
				this.para_valorar = null
			}
		},
	},
	created() {
		this._eventos = []
		this._vistos = new Set()
		this._retirados = new Set()
		this._capas_ocultas = new Set()
	},
	mounted() {
		if (!this.usuario_id && !this.local_welcome_id) return
		this.$root.$on('bv::modal::show', this.modal_mostrado)
		this.$root.$on('bv::modal::hidden', this.modal_cerrado)
		this.$root.$on('bv::modal::hidden', this.start_welcome)
		/* Sin permiso remoto, no pedir pendientes, abrir canales ni enviar eventos de guías. */
		if (!this.usuario_id) {
			window.addEventListener('focus', this.start_welcome)
			document.addEventListener('visibilitychange', this.start_welcome)
			this.start_welcome()
			return
		}
		this.refrescar()
		this._consulta = setInterval(this.refrescar, 45000)
		window.addEventListener('online', this.refrescar)
		window.addEventListener('focus', this.refrescar)
		document.addEventListener('visibilitychange', this.refrescar)
	},
	beforeDestroy() {
		this._detenido = true
		this.$root.$off('bv::modal::show', this.modal_mostrado)
		this.$root.$off('bv::modal::hidden', this.modal_cerrado)
		this.$root.$off('bv::modal::hidden', this.start_welcome)
		window.removeEventListener('focus', this.start_welcome)
		document.removeEventListener('visibilitychange', this.start_welcome)
		window.removeEventListener('online', this.refrescar)
		window.removeEventListener('focus', this.refrescar)
		document.removeEventListener('visibilitychange', this.refrescar)
		if (this._canal && this.Echo) this.Echo.leave(this._canal)
		clearTimeout(this._reintento)
		clearInterval(this._consulta)
		this.limpiar_espera()
		this.restaurar_capas()
		this.guardar_contenido_tarjeta()
		if (this.activa && this._motor) this._motor.cortar_tour()
		document.body.classList.remove(CLASE_TUTORIALES)
	},
	methods: {
		modal_mostrado(evento, id) {
			if (Object.prototype.hasOwnProperty.call(MODALES_ANTES_DE_VALORAR, id)) this.modal_prioritario = id
		},
		modal_cerrado(evento, id) {
			if (id === this.modal_prioritario) this.modal_prioritario = null
		},
		/** No inicia la bienvenida encima del reproductor, de otro modal ni de un recorrido activo. */
		welcome_available() {
			return !this._detenido && this.welcome_key && !document.hidden
				&& !document.querySelector('.modal.show, .modal-backdrop, .driver-popover, dialog[open]')
		},
		/** La guía vive en este cliente. No crea tickets, ofertas de soporte ni eventos de valoración. */
		start_welcome() {
			const key = this.welcome_key
			if (!key || this._welcome_started === key || this._welcome_loading) return
			let self = this
			this.$nextTick(function () {
				if (self._welcome_loading || self._welcome_started === key || self.welcome_key !== key || !self.welcome_available()) return
				self._welcome_loading = true
				const engine = self._motor ? Promise.resolve(self._motor) : import('@/tours/motor')
				engine.then(function (motor) {
					if (self.welcome_key !== key || !self.welcome_available()) return
					self._motor = motor
					self._welcome_started = key
					self.iniciar_motor({ titulo: 'Conocé la ayuda de ComercioCity' }, true)
				}).catch(function () {
					if (!self._detenido) self.$toast.error('No pudimos abrir la bienvenida de Robotito. Vamos a volver a intentar.')
				}).finally(function () {
					self._welcome_loading = false
				})
			})
		},
		refrescar() {
			if (!document.hidden) {
				this.cargar()
				this.start_welcome()
			}
			this.vaciar_eventos().catch(() => {})
		},
		cargar() {
			if (this._detenido || this._sin_api) return
			if (this._carga_en_curso) {
				this._recargar = true
				return
			}
			const self = this
			this._carga_en_curso = true
			return this.$axios.get(RUTA + 'pending', OPCIONES_HTTP).then(function ({ data }) {
				if (self._detenido || !data || !Array.isArray(data.model)) return
				const pendientes = data.model.filter(guia => guia && typeof guia.uuid === 'string'
					&& tema_de_soporte_conocido(guia.tema) && !self._retirados.has(guia.uuid))
				const sin_confirmar = self._aceptacion_por_confirmar
				if (sin_confirmar && !pendientes.some(guia => guia.uuid === sin_confirmar.uuid)) pendientes.unshift(sin_confirmar)
				self.pendientes = pendientes
				self.escuchar()
				self.reformular_si_llego()
			}).catch(function (error) {
				if (self._detenido) return
				const estado = error.response && error.response.status
				if (estado === 404 || estado === 403) {
					self.pendientes = []
					self._sin_api = true
					clearInterval(self._consulta)
				}
			}).then(function () {
				self._carga_en_curso = false
				if (self._recargar) {
					self._recargar = false
					self.cargar()
				}
			})
		},
		escuchar() {
			if (!this.Echo || this._canal) return
			this._canal = 'support-tour.user.' + this.usuario_id
			this.Echo.private(this._canal)
				.listen('.SupportTourOffered', this.cargar)
				.subscribed(this.cargar)
		},
		post(uuid, accion, cuerpo) {
			return this.$axios.post(RUTA + encodeURIComponent(uuid) + '/' + accion, cuerpo, OPCIONES_HTTP)
		},
		marcar_visible(uuid) {
			if (this._vistos.has(uuid)) return
			this._vistos.add(uuid)
			this.evento(uuid, { event: 'shown' })
		},
		evento(uuid, datos) {
			this._eventos.push({ uuid: uuid, datos: datos })
			this.vaciar_eventos().catch(() => {})
		},
		// Se conserva el orden incluso cuando se corta la red: cada paso viaja antes del cierre.
		vaciar_eventos() {
			if (this._envio) return this._envio
			if (this._detenido || !this._eventos.length) return Promise.resolve()
			const self = this
			const siguiente = this._eventos[0]
			this._envio = this.post(siguiente.uuid, 'event', siguiente.datos).then(function () {
				self._eventos.shift()
			}, function (error) {
				const estado = error.response && error.response.status
				if (estado && estado < 500 && estado !== 429) {
					self._eventos.shift()
					return
				}
				if (!self._detenido && navigator.onLine) {
					clearTimeout(self._reintento)
					self._reintento = setTimeout(() => self.vaciar_eventos().catch(() => {}), 5000)
				}
				throw error
			}).then(function () {
				self._envio = null
				return self.vaciar_eventos()
			}, function (error) {
				self._envio = null
				throw error
			})
			return this._envio
		},
		retirar(uuid) {
			this._retirados.add(uuid)
			if (this._aceptacion_por_confirmar && this._aceptacion_por_confirmar.uuid === uuid) this._aceptacion_por_confirmar = null
			this.pendientes = this.pendientes.filter(guia => guia.uuid !== uuid)
		},
		iniciar(guia) {
			if (this.ocupado || !this.pendiente || this.pendiente.uuid !== guia.uuid) return
			return this.aceptar_guia(guia)
		},
		aceptar_guia(guia) {
			const es_recargo = guia.tema === TEMA_GUIA_DINAMICA && Array.isArray(guia.pasos)
				&& guia.pasos.some(paso => paso && paso.clave === 'vender.recargos')
			if ((es_recargo || guia.tema.indexOf('buscar_articulo_') === 0)
				&& (!this.can('sale.store') || !this.hasExtencion('comerciocity_interno'))) {
				this.$toast.error('Tu usuario necesita acceso a Vender para hacer este recorrido.')
				return
			}
			if (es_recargo && !this.can('sale.discount_surchage.aplicar')) {
				this.$toast.error('Tu usuario necesita permiso para aplicar recargos.')
				return
			}
			const self = this
			this.ocupado = true
			this.marcar_visible(guia.uuid)
			return (this._motor ? Promise.resolve(this._motor) : import('@/tours/motor')).then(function (motor) {
				if (self._detenido) return null
				self._motor = motor
				// Si se pierde la respuesta, pending ya puede omitirla. El mismo UUID sigue disponible para reintentar.
				self._aceptacion_por_confirmar = guia
				return self.post(guia.uuid, 'accept', {})
			}).then(function (respuesta) {
				if (!self._detenido && respuesta) self.iniciar_motor(respuesta.data.model)
			}).catch(function (error) {
				if (self._detenido) return
				const estado = error.response && error.response.status
				if (estado && estado < 500 && estado !== 429) self._aceptacion_por_confirmar = null
				self.cargar()
				self.$toast.error('No pudimos iniciar el recorrido de Robotito. Volvé a intentar.')
			}).then(function () { self.ocupado = false })
		},
		iniciar_motor(guia, welcome = false) {
			const pasos = welcome ? welcome_steps(this.hasExtencion('support_chat'))
				: pasos_de_soporte(guia, Boolean(document.querySelector('[data-tour="soporte.encabezado"]')))
			const claves = guia.tema === TEMA_GUIA_DINAMICA && pasos.length ? guia.pasos.map(paso => paso.clave) : []
			if (!welcome) this.retirar(guia.uuid)
			const corrida = { welcome, guia: guia, paso: null, mostrados: new Set(), total: pasos.length, pregunta_registrada: false, fin_pendiente: null }
			this.activa = corrida
			this.pregunta = ''
			this.pregunta_bloqueada = false
			this.error_pregunta = ''
			this._tarjeta_arriba = false
			this._tarjeta_forzada = null
			if (welcome || guia.tema === 'centro_recursos' || claves.includes('tutoriales.abrir')) document.body.classList.add(CLASE_TUTORIALES)
			const self = this
			this.$nextTick(function () {
				if (self._detenido) return
				const iniciada = self._motor.iniciar_tour({ id: 'robotito-soporte', pasos: pasos }, {
					root: self.$root,
					router: self.$router,
					texto_plano: true,
					clase_popover: 'tour-soporte',
					reacomodar_en_resize: true,
					// Guía armada para la consulta: un paso sin control que señalar (o cuyo control no
					// apareció) va en una tarjeta acoplada, sin fondo y con el sistema usable. Los
					// guiones fijos no la usan: todos sus pasos tienen ancla.
					indicacion_acoplada: guia.tema === TEMA_GUIA_DINAMICA || welcome,
					preparar_capas: paso => {
						if (paso.ancla && paso.ancla.indexOf('soporte.') === 0) self.restaurar_capas()
					},
					despejar_paso: (elemento, vigente) => despejar_paso(elemento, self, vigente),
					pausado: () => self.enviando_pregunta || Boolean(self.esperando_guia),
					al_faltar_pasos: () => {},
					al_mostrar_paso: paso => self.mostrar_paso(corrida, paso),
					decorar_popover: self.decorar_tarjeta,
					al_terminar: resultado => self.terminar(corrida, resultado),
				})
				if (!iniciada) self.terminar(corrida, { motivo: 'cortado' })
			})
		},
		mostrar_paso(corrida, paso) {
			corrida.paso = paso
			if (corrida.mostrados.has(paso)) return
			corrida.mostrados.add(paso)
			if (corrida.welcome) {
				/* Confirmar al mostrar, no al descargar el motor. Una vuelta atrás no duplica el registro. */
				if (corrida.mostrados.size === 1) return save_welcome_action(this, 'tour_visto')
				return
			}
			this.evento(corrida.guia.uuid, { event: 'step', step: paso })
		},
		decorar_tarjeta(popover, refrescar, estado) {
			// driver.js arma una tarjeta nueva en cada paso: lo que vigilaba la anterior se suelta acá.
			this.soltar_vigia_tarjeta()
			const cabecera = this.$refs.cabecera
			const pregunta = this.$refs.pregunta
			if (cabecera) popover.wrapper.insertBefore(cabecera.$el, popover.title)
			if (pregunta) popover.wrapper.insertBefore(pregunta.$el, popover.footer)
			popover.title.textContent = this.activa.guia.titulo
			popover.closeButton.setAttribute('aria-label', 'Cerrar recorrido')
			// El botón conserva su lugar en la tarjeta aunque el primer paso no tenga anterior.
			popover.previousButton.disabled = popover.previousButton.style.display === 'none'
			popover.previousButton.style.display = ''
			this._refrescar_vineta = refrescar
			if (estado && estado.acoplada) this.vigilar_tarjeta(popover.wrapper, this.agregar_boton_mover(popover))
		},
		// La tarjeta acoplada no sabe de qué control habla: si justo lo tapa, la persona la corre.
		// `_tarjeta_arriba` es la posición que eligió la persona (abajo por defecto) y se conserva entre
		// pasos. Con un modal abierto la tarjeta se corre sola a donde no tape su pie (Guardar, Guardar y
		// cerrar), salvo que en esta misma tarjeta la persona la haya movido a mano (`_tarjeta_forzada`).
		// Devuelve la función que vuelve a decidir la posición.
		agregar_boton_mover(popover) {
			const anterior = popover.wrapper.querySelector('.robotito-tarjeta__mover')
			if (anterior) anterior.remove()
			const self = this
			const tarjeta = popover.wrapper
			const boton = document.createElement('button')
			boton.type = 'button'
			boton.className = 'robotito-tarjeta__mover'
			let arriba = false
			const pintar = function () {
				arriba = self._tarjeta_forzada === tarjeta ? Boolean(self._tarjeta_arriba)
					: tarjeta_va_arriba(tarjeta, arriba, self._tarjeta_arriba)
				tarjeta.classList.toggle(CLASE_TARJETA_ARRIBA, arriba)
				boton.textContent = arriba ? 'Mover abajo' : 'Mover arriba'
				boton.setAttribute('aria-label', arriba
					? 'Mover esta tarjeta abajo de la pantalla' : 'Mover esta tarjeta arriba de la pantalla')
			}
			boton.addEventListener('click', function () {
				self._tarjeta_arriba = !arriba
				self._tarjeta_forzada = tarjeta
				pintar()
			})
			pintar()
			tarjeta.insertBefore(boton, popover.footer)
			return pintar
		},
		// Vuelve a decidir la posición de la tarjeta acoplada mientras está en pantalla: cuando se abre o
		// se cierra un modal (también si se desmonta al cambiar de pantalla), al scrollear (el pie de un
		// modal largo entra en la vista), al cambiar el tamaño de la ventana o el alto de la tarjeta.
		vigilar_tarjeta(tarjeta, pintar) {
			const self = this
			let pedido = null
			const repintar = function () {
				if (pedido !== null) return
				pedido = window.requestAnimationFrame(function () {
					pedido = null
					if (tarjeta.isConnected) pintar()
				})
			}
			// Un modal que se abre o se cierra es otra situación: se vuelve a decidir aunque la persona
			// la haya movido a mano.
			const cambio_de_modal = function () {
				if (self._tarjeta_forzada === tarjeta) self._tarjeta_forzada = null
				repintar()
			}
			this.$root.$on('bv::modal::shown', cambio_de_modal)
			this.$root.$on('bv::modal::hidden', cambio_de_modal)
			const dejar_ruta = this.$watch('$route.fullPath', cambio_de_modal)
			window.addEventListener('resize', repintar)
			document.addEventListener('scroll', repintar, true)
			const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(repintar) : null
			if (observador) observador.observe(tarjeta)
			// Segunda medida con la tarjeta ya ubicada por driver.js y el contenido de Robotito adentro.
			repintar()
			this._soltar_vigia = function () {
				self.$root.$off('bv::modal::shown', cambio_de_modal)
				self.$root.$off('bv::modal::hidden', cambio_de_modal)
				dejar_ruta()
				window.removeEventListener('resize', repintar)
				document.removeEventListener('scroll', repintar, true)
				if (observador) observador.disconnect()
				if (pedido !== null) window.cancelAnimationFrame(pedido)
				pedido = null
			}
		},
		soltar_vigia_tarjeta() {
			if (!this._soltar_vigia) return
			this._soltar_vigia()
			this._soltar_vigia = null
		},
		refrescar_vineta() {
			if (this._refrescar_vineta) this._refrescar_vineta()
		},
		guardar_contenido_tarjeta() {
			this.soltar_vigia_tarjeta()
			this._refrescar_vineta = null
			const contenedor = this.$refs.contenido_guardado
			if (!contenedor) return
			if (this.$refs.cabecera) contenedor.appendChild(this.$refs.cabecera.$el)
			if (this.$refs.pregunta) contenedor.appendChild(this.$refs.pregunta.$el)
		},
		enviar_pregunta() {
			const corrida = this.activa
			const pregunta = this.pregunta.trim()
			if (!corrida || !pregunta || this.enviando_pregunta || this.esperando_guia) return
			const self = this
			const paso = corrida.paso
			this.enviando_pregunta = true
			this.error_pregunta = ''
			return this.vaciar_eventos().then(function () {
				if (self._detenido) return null
				self.pregunta_bloqueada = true
				return self.post(corrida.guia.uuid, 'question', { question: pregunta, step: paso })
			}).then(function (respuesta) {
				if (self._detenido || !respuesta || !respuesta.data.ok) return
				self.registrar_pregunta(corrida, true)
			}).catch(function (error) {
				if (self._detenido) return
				const respuesta = error.response
				if (respuesta && respuesta.status === 502 && respuesta.data && respuesta.data.ok === false
					&& respuesta.data.code === 'question_saved') {
					self.registrar_pregunta(corrida, false)
					return
				}
				self.error_pregunta = 'Todavía no pudimos confirmar el envío. Volvé a intentar.'
				self.$nextTick(self.refrescar_vineta)
			}).then(function () {
				self.enviando_pregunta = false
				if (corrida.fin_pendiente) self.terminar(corrida, corrida.fin_pendiente)
			})
		},
		registrar_pregunta(corrida, entregada) {
			corrida.pregunta_registrada = true
			if (corrida.fin_pendiente || this.activa !== corrida) return
			this.esperando_guia = entregada ? 'Robotito está preparando los pasos para tu pregunta.'
				: 'Tu pregunta quedó guardada. Vamos a reintentar el envío para preparar la guía.'
			this.$nextTick(this.refrescar_vineta)
			this._consulta_guia = setInterval(this.cargar, CONSULTA_GUIA_MS)
			this._plazo_guia = setTimeout(() => {
				if (this.activa !== corrida || corrida.reemplazo) return
				this.$toast.info('Robotito todavía no pudo abrir tu guía. Si queda lista más tarde, va a aparecer en la barra.')
				this._motor.cortar_tour()
			}, ESPERA_GUIA_MS)
			this.cargar()
		},
		reformular_si_llego() {
			const corrida = this.activa
			if (document.hidden || !corrida || !this.esperando_guia || corrida.fin_pendiente || corrida.reemplazo) return
			const guia = this.pendientes.find(pendiente => pendiente.previous_uuid === corrida.guia.uuid)
			if (!guia) return
			corrida.reemplazo = guia
			this._motor.cortar_tour()
		},
		limpiar_espera() {
			clearInterval(this._consulta_guia)
			clearTimeout(this._plazo_guia)
			this.esperando_guia = ''
		},
		ocultar_capa_con_borrador(capa) {
			capa.classList.add(CLASE_CAPA_OCULTA)
			this._capas_ocultas.add(capa)
		},
		restaurar_capas() {
			this._capas_ocultas.forEach(capa => capa.classList.remove(CLASE_CAPA_OCULTA))
			this._capas_ocultas.clear()
		},
		terminar(corrida, resultado) {
			if (this._detenido || this.activa !== corrida) return
			this.guardar_contenido_tarjeta()
			document.body.classList.remove(CLASE_TUTORIALES)
			if (this.enviando_pregunta) {
				corrida.fin_pendiente = resultado
				return
			}
			this.limpiar_espera()
			this.restaurar_capas()
			this.activa = null
			if (corrida.welcome) {
				if (!corrida.mostrados.size) this._welcome_started = null
				return
			}
			if (corrida.reemplazo) {
				this.aceptar_guia(corrida.reemplazo)
				return
			}
			if (corrida.pregunta_registrada) return
			const completo = resultado.motivo === 'listo' && corrida.mostrados.size === corrida.total
			this.evento(corrida.guia.uuid, { event: completo ? 'completed' : 'abandoned' })
			if (completo) {
				this.error_valoracion = ''
				this.para_valorar = corrida.guia
			} else if (resultado.motivo === 'listo' || resultado.incompleto || !corrida.mostrados.size) {
				if (corrida.guia.tema === TEMA_REVERTIR_IMPORTACION && !corrida.mostrados.has(3)) {
					this.$toast.error('No pudimos ubicar el botón de esa importación. Podés retomar la consulta con Soporte.')
				} else {
					this.$toast.error('Algunos pasos del recorrido no están disponibles en esta pantalla.')
				}
			}
		},
		descartar(guia) {
			if (this.ocupado || !this.pendiente || this.pendiente.uuid !== guia.uuid) return
			this.marcar_visible(guia.uuid)
			this.retirar(guia.uuid)
			this.evento(guia.uuid, { event: 'dismissed' })
		},
		guardar_valoracion(valoracion) {
			if (this.guardando_valoracion || !this.para_valorar) return
			const uuid = this.para_valorar.uuid
			const self = this
			this.guardando_valoracion = true
			this.error_valoracion = ''
			this.vaciar_eventos().then(function () {
				if (!self._detenido) return self.post(uuid, 'feedback', valoracion)
			}).then(function () {
				if (self._detenido) return
				self.para_valorar = null
				self.$toast.success('Gracias por contarnos cómo te fue con Robotito.')
			}).catch(function () {
				self.error_valoracion = 'No pudimos guardar tu valoración. Volvé a intentar.'
			}).then(function () { self.guardando_valoracion = false })
		},
	},
}
</script>

<style lang="sass">
@import './tarjeta'

.robotito-capa-con-borrador
	display: none !important

// Paso sin control que señalar: sin fondo oscurecido y con la tarjeta en una esquina, para que la
// persona siga la instrucción mirando su pantalla. Las clases las pone el motor (acoplar_tarjeta).
body.tour-tarjeta-acoplada .driver-overlay
	display: none !important

.driver-popover.tour-soporte.tour-tarjeta-acoplada
	// driver.js ubica la tarjeta con estilos en línea y los reescribe en cada resize.
	top: auto !important
	left: auto !important
	right: 16px !important
	bottom: 16px !important
	width: min(340px, calc(100vw - 32px))
	max-height: calc(100vh - 32px)
	max-height: calc(100dvh - 32px)
	overflow-y: auto

	&.tour-tarjeta-acoplada--arriba
		top: 16px !important
		bottom: auto !important

	.driver-popover-arrow
		display: none

	.driver-popover-description
		max-height: min(9rem, 22vh)

	.robotito-tarjeta__mover
		all: unset
		display: block
		margin-top: 10px
		color: var(--robotito-acento)
		font-size: 12px
		font-weight: 650
		text-decoration: underline
		cursor: pointer
		&:focus-visible
			outline: 2px solid var(--robotito-foco)
			outline-offset: 2px

	// En el teléfono ocupa el ancho, pegada abajo, y se achica para dejar ver la pantalla.
	@media (max-width: 575.98px)
		left: 8px !important
		right: 8px !important
		bottom: calc(8px + env(safe-area-inset-bottom, 0px)) !important
		width: auto
		max-height: 46vh
		max-height: 46dvh
		padding: 12px

		&.tour-tarjeta-acoplada--arriba
			top: 8px !important
			bottom: auto !important

		.driver-popover-title
			font-size: 15px

		.driver-popover-description
			max-height: 5.8rem

.tour-soporte:has(.robotito-pregunta__espera) .driver-popover-navigation-btns
	visibility: hidden

.driver-active:has(.tour-soporte .robotito-pregunta__espera) .driver-active-element,
.driver-active:has(.tour-soporte .robotito-pregunta__espera) .driver-active-element *
	pointer-events: none
</style>
