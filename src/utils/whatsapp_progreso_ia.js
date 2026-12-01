/*
	Progreso del agente de WhatsApp en la conversación (misión whatsapp-progreso-modo-inicial).

	El backend marca en el chat en qué fase está el turno del agente y lo emite por broadcast:
	- `ai_progress`: 'esperando' (debounce de la cola), 'generando' (el job arrancó) o null (nada en curso).
	- `ai_progress_remaining`: segundos que faltan de la espera (null fuera de la espera).
	- `ai_schedule_token`: número del turno. Cada mensaje entrante nuevo lo sube.

	Este archivo son funciones puras (sin Vue ni store) para poder probarlas con node:
	- `aplicar_progreso_ia` decide qué parte de un chat recibido (broadcast, snapshot de la bandeja o respuesta
	  de un PUT) se puede aplicar sin retroceder el estado ya conocido.
	- `progreso_visible` dice qué dibuja la viñeta, a partir del chat y de la hora.

	Campos LOCALES (el backend no los manda; los calcula el navegador al recibir):
	- `ai_progress_deadline_ms`: hora (ms) en que termina la espera.
	- `ai_progress_recibido_ms`: hora (ms) en que llegó el último estado de progreso.
	- `ai_progress_limpio_token`: token del turno que ya se vio limpio, para que un evento viejo del MISMO
	  turno no lo reviva.
*/

// Claves de progreso que un evento viejo no puede aportar.
const CLAVES_DE_PROGRESO = [
	'ai_progress',
	'ai_progress_remaining',
	'ai_schedule_token',
	'ai_progress_deadline_ms',
	'ai_progress_recibido_ms',
	'ai_progress_limpio_token',
]

// Cuánto se sigue mostrando una espera vencida si nunca llegó el generando ni la limpieza (evento perdido).
const TTL_ESPERA_MS = 120 * 1000

// Cuánto se sigue mostrando una generación sin novedades (el job murió sin avisar).
const TTL_GENERANDO_MS = 180 * 1000

/**
 * ¿El valor es un token de turno usable (número finito)?
 *
 * @param {*} token Valor recibido.
 * @returns {boolean}
 */
function es_token(token) {
	return token !== null && token !== undefined && token !== '' && isFinite(Number(token))
}

/**
 * ¿El objeto trae esa clave (aunque sea con valor null)?
 *
 * @param {Object} objeto Objeto a mirar.
 * @param {string} clave Nombre de la clave.
 * @returns {boolean}
 */
function tiene(objeto, clave) {
	return Object.prototype.hasOwnProperty.call(objeto, clave)
}

/**
 * Decide si el progreso que trae un chat recibido está desactualizado frente a lo que ya se sabe.
 *
 * Reglas (el orden de las fases dentro de un token es esperando → generando → limpio):
 * - token menor al conocido: es de un turno viejo, se descarta todo (incluso un "limpio" viejo);
 * - mismo token: un "esperando" no puede reabrir una generación en curso; ni un "esperando" ni un "generando"
 *   pueden revivir un turno que ya se vio limpio; un "limpio" siempre se acepta;
 * - token mayor, sin token conocido o sin token recibido: se acepta.
 *
 * @param {Object|null|undefined} anterior Chat como lo tiene la bandeja.
 * @param {Object} nuevo Chat recibido.
 * @returns {boolean} true si el progreso recibido es viejo.
 */
function progreso_es_viejo(anterior, nuevo) {
	if (!anterior || !es_token(nuevo.ai_schedule_token)) {
		return false
	}
	if (es_token(anterior.ai_schedule_token) && Number(anterior.ai_schedule_token) > Number(nuevo.ai_schedule_token)) {
		return true
	}
	let fase_nueva = nuevo.ai_progress
	if (!tiene(nuevo, 'ai_progress') || !fase_nueva) {
		return false
	}
	let mismo_token = es_token(anterior.ai_schedule_token) && Number(anterior.ai_schedule_token) === Number(nuevo.ai_schedule_token)
	if (mismo_token && fase_nueva === 'esperando' && anterior.ai_progress === 'generando') {
		return true
	}
	// El turno ya se vio limpio: lo que llega tarde de ese turno (o de uno anterior) no lo reabre.
	if (es_token(anterior.ai_progress_limpio_token) && Number(anterior.ai_progress_limpio_token) >= Number(nuevo.ai_schedule_token)) {
		return true
	}
	return false
}

/**
 * Arma el parche que se mezcla sobre el chat de la bandeja cuando llega un chat (broadcast, carga de la bandeja
 * o respuesta de un PUT).
 *
 * No modifica `nuevo`. Contra una API que no manda los campos de progreso no agrega nada: el parche es el chat
 * recibido tal cual.
 *
 * @param {Object|null|undefined} anterior Chat como lo tiene la bandeja (puede no existir).
 * @param {Object} nuevo Chat recibido.
 * @param {number} ahora_ms Hora actual en ms (`Date.now()`).
 * @returns {Object} Parche a mezclar (copia de `nuevo`, sin el progreso si era viejo, con el deadline calculado).
 */
export function aplicar_progreso_ia(anterior, nuevo, ahora_ms) {
	let parche = Object.assign({}, nuevo)
	if (progreso_es_viejo(anterior, nuevo)) {
		CLAVES_DE_PROGRESO.forEach(clave => {
			delete parche[clave]
		})
		return parche
	}
	if (tiene(nuevo, 'ai_progress_remaining')) {
		let restante = nuevo.ai_progress_remaining
		parche.ai_progress_deadline_ms = restante === null || restante === undefined ? null : ahora_ms + Number(restante) * 1000
	}
	if (tiene(nuevo, 'ai_progress')) {
		parche.ai_progress_recibido_ms = ahora_ms
		// Un "limpio" deja anotado de qué turno fue, para descartar lo que llegue tarde de ese turno.
		if (!nuevo.ai_progress && es_token(nuevo.ai_schedule_token)) {
			parche.ai_progress_limpio_token = Number(nuevo.ai_schedule_token)
		}
	}
	return parche
}

/**
 * Qué tiene que mostrar la viñeta del agente para este chat a esta hora.
 *
 * - null: nada (sin chat, modo manual, sin progreso, o el estado venció localmente por TTL);
 * - `{tipo: 'esperando', segundos}`: cuenta regresiva (redondeada hacia arriba). Al llegar a 0 SIGUE siendo
 *   'esperando' con `segundos: 0`: pasar a "generando" lo decide únicamente el servidor;
 * - `{tipo: 'generando'}`: el servidor confirmó que el job arrancó.
 *
 * @param {Object|null|undefined} chat Chat de la bandeja.
 * @param {number} ahora_ms Hora actual en ms.
 * @returns {Object|null}
 */
export function progreso_visible(chat, ahora_ms) {
	if (!chat || chat.ai_mode === 'manual' || !chat.ai_progress) {
		return null
	}
	if (chat.ai_progress === 'generando') {
		let recibido = chat.ai_progress_recibido_ms
		if (typeof recibido === 'number' && ahora_ms - recibido > TTL_GENERANDO_MS) {
			return null
		}
		return { tipo: 'generando' }
	}
	if (chat.ai_progress === 'esperando') {
		let deadline = chat.ai_progress_deadline_ms
		if (typeof deadline !== 'number') {
			// Sin hora de fin conocida no hay cuenta que mostrar, pero la espera existe.
			return { tipo: 'esperando', segundos: 0 }
		}
		if (ahora_ms - deadline > TTL_ESPERA_MS) {
			return null
		}
		return { tipo: 'esperando', segundos: Math.max(0, Math.ceil((deadline - ahora_ms) / 1000)) }
	}
	return null
}

/**
 * Copia del chat anterior sólo con sus claves de progreso. Sirve para que una carga completa de la bandeja
 * (que reemplaza el chat entero) no pierda el estado local cuando el progreso recibido era viejo.
 *
 * @param {Object|null|undefined} anterior Chat de la bandeja.
 * @returns {Object}
 */
export function claves_de_progreso_de(anterior) {
	let copia = {}
	if (!anterior) {
		return copia
	}
	CLAVES_DE_PROGRESO.forEach(clave => {
		if (tiene(anterior, clave)) {
			copia[clave] = anterior[clave]
		}
	})
	return copia
}
