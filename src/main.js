import Vue from 'vue'
import App from './App.vue'
import './registerServiceWorker'
import router from './router'
import store from './store'
import { apply_dark_mode_class, read_stored_dark_mode } from '@/utils/dark_mode'
import { get_tab_id } from '@/utils/tab_id'
import { registrar_llegada_por_redireccion } from '@/utils/version_de_direccion'
import { env } from '@/runtime_config'
import { envolver_echo } from '@/utils/canales_en_vivo'
import { iniciar_diagnostico_conexion } from '@/utils/diagnostico_conexion'
import { interceptor_cookie_xsrf_propia } from '@/utils/cookie_xsrf_propia'
import { es_respuesta_de_actualizacion, mensaje_de_actualizacion } from '@/utils/actualizacion_del_sistema'
import { es_respuesta_de_bloqueo, mensaje_de_bloqueo } from '@/utils/sistema_bloqueado'
import { borrar_sesion } from '@/offline/sesion_sin_conexion'

let diagnostico_de_conexion = null

// Vue Scrool
Vue.prototype.$scrollToTop = (() => {
  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }, 100)
}) 


// Vue Scroll To
var VueScrollTo = require('vue-scrollto');
Vue.use(VueScrollTo, {
  container: "body",
  duration: 1000,
  easing: "ease",
  offset: -50,
  force: true,
  cancelable: true,
  onStart: false,
  onDone: false,
  onCancel: false,
  x: false,
  y: true
 })

// Laravel-echo
window.Pusher = require('pusher-js');
import Echo from "laravel-echo"

/**
 * La instancia de Echo va ENVUELTA (misión pusher-canales-por-sistema, 19/10/2026).
 *
 * Toda la flota usa una sola app de Pusher, y desde esta misión empresa-api emite cada canal con el
 * sufijo `@{espacio}` del sistema: sin él, dos sistemas con el mismo id de dueño se escuchaban entre
 * sí (demo3 y Ferretotal, los dos con el 2600). `envolver_echo()` traduce en el momento de cada
 * llamada el nombre lógico que piden los componentes (`global_notification.2600`) al físico
 * (`global_notification.2600@26d5013a6846`), con el espacio que manda la API en
 * `user.canales_en_vivo`. Es el único punto central del lado del SPA: ningún componente se toca.
 *
 * La config de Echo no cambia. Contra una API vieja (sin `canales_en_vivo`) los nombres no se
 * traducen y todo queda como antes. Detalle en `src/utils/canales_en_vivo.js`.
 */
Vue.prototype.Echo = envolver_echo(new Echo({
    broadcaster: 'pusher',
    key: env('VUE_APP_PUSHER_KEY'),
    cluster: env('VUE_APP_PUSHER_CLUSTER'),
    // Alineado con Pusher (TLS); si usás túnel/HTTP local, podés setear VUE_APP_PUSHER_USE_TLS=false en .env
    forceTLS: env('VUE_APP_PUSHER_USE_TLS') === 'false' ? false : true,
    /**
     * Autorizador custom para canales PRIVADOS (ej: `whatsapp.{owner_id}`, grupo 137).
     * El fetch relativo por defecto de Echo pegaría a `/broadcasting/auth` en el dominio
     * del SPA (no de la API); acá se pega directo al dominio de la API con `axios`, que ya
     * manda las cookies de sesión de Sanctum (`withCredentials`) igual que el resto de los
     * requests autenticados de la app.
     */
    authorizer: (channel) => {
        return {
            authorize: (socket_id, callback) => {
                axios.post(env('VUE_APP_API_URL') + '/broadcasting/auth', {
                    socket_id: socket_id,
                    channel_name: channel.name,
                }, {
                    withCredentials: true,
                })
                .then(res => {
                    callback(false, res.data)
                })
                .catch(err => {
                    callback(true, err)
                })
            }
        }
    },
}));

/**
 * Estado de la conexión al broadcast, publicado en el store (misión procesos-en-segundo-plano,
 * 18/9/2026). Alimenta el punto verde/rojo junto al nombre del usuario y el respaldo por polling
 * de la píldora de procesos.
 *
 * Va acá y no en un componente porque es el ÚNICO lugar donde la conexión de Pusher existe
 * antes que cualquier componente: Echo se crea arriba y conecta mucho antes de que resuelva la
 * sesión. Un componente que se enganchara en su created() se perdería el estado inicial.
 *
 * Los estados de Pusher se reducen a los tres que muestra la interfaz: `connected` es
 * conectado; `connecting` e `initialized` son conectando; todo lo demás (`unavailable`,
 * `failed`, `disconnected`) es desconectado. Se chequea que el conector exista en vez de
 * asumirlo: si algún día cambia el broadcaster, lo único que se pierde es el punto, no la app.
 */
function observar_estado_del_broadcast(echo) {
    if (!echo || !echo.connector || !echo.connector.pusher || !echo.connector.pusher.connection) {
        return
    }

    /** Conexión de Pusher, la que emite los cambios de estado. */
    const connection = echo.connector.pusher.connection

    /**
     * @param {string} estado_pusher Estado tal como lo nombra pusher-js.
     * @returns {string} 'conectado' | 'conectando' | 'desconectado'
     */
    function traducir(estado_pusher) {
        if (estado_pusher === 'connected') {
            return 'conectado'
        }
        if (estado_pusher === 'connecting' || estado_pusher === 'initialized') {
            return 'conectando'
        }
        return 'desconectado'
    }

    store.commit('background_processes/setEstadoConexion', traducir(connection.state))

    connection.bind('state_change', (estados) => {
        store.commit('background_processes/setEstadoConexion', traducir(estados ? estados.current : null))
    })
}

observar_estado_del_broadcast(Vue.prototype.Echo)

/**
 * Cancelación de pedidos en curso al navegar entre pantallas (misión
 * cartel-sin-conexion-accesorios, 18/9/2026).
 *
 * Sin esto, un pedido lento disparado desde una pantalla que el usuario ya abandonó (cambió de
 * módulo mientras un GET pesado seguía en vuelo) resuelve igual más tarde con un error de red
 * genérico, y `global_api_error_interceptor` no tiene forma de distinguirlo de un corte real:
 * dispara el cartel "No pudimos conectarnos con el servidor" por algo que el usuario nunca llegó
 * a ver como error.
 *
 * El token vigente vive acá (variable de módulo). El interceptor de request de más abajo se lo
 * engancha a cualquier pedido que no traiga uno propio ya seteado; el `router.beforeEach` de acá
 * abajo lo cancela y renueva cuando se ABANDONA la pantalla (no cuando solo cambian los parámetros
 * de la misma ruta).
 */
let cancel_token_source = axios.CancelToken.source()

/**
 * Guarda de navegación NUEVA (no reemplaza la que valida sesión en `router/index.js`, se agrega
 * aparte): cancela los pedidos que quedaron colgados de la pantalla que el usuario abandona.
 *
 * El orden es crítico: cancelar y renovar el token ANTES de llamar a `next()`, nunca después. Si
 * se cancelara después de `next()`, la pantalla nueva ya habría montado sus componentes y
 * enganchado sus propios pedidos al token viejo — quedarían cancelados también. Yendo antes,
 * cuando la pantalla nueva monte va a enganchar sus pedidos al token ya renovado.
 *
 * @param {Object} to destino de navegación (se compara su `name` con el de `from`).
 * @param {Object} from origen de navegación (si tiene el mismo `name` que `to`, no se cancela nada).
 * @param {Function} next callback para continuar la navegación.
 * @returns {void}
 */
router.beforeEach((to, from, next) => {
    /*
     * 🔴 Solo se cancela si SE ABANDONA la pantalla. Una navegación que cambia únicamente los
     * parámetros dentro de la misma ruta (`$router.push({params: {view: ...}})` de los
     * horizontal-nav, `sub_view` de Comprobantes, etc.) deja al usuario donde estaba, y lo que
     * esa pantalla tiene en vuelo sigue siendo suyo. Sin esta excepción, entrar a Comprobantes
     * cancelaba el listado de Notas de crédito: la pantalla lanza los pedidos de sus listas y
     * enseguida empuja sus propios parámetros de ruta, y cada empujón cancelaba los pedidos
     * recién lanzados (axios devolvía el corte, el store lo dejaba en un console.log y el módulo
     * quedaba vacío aunque la NC estuviera guardada: Fenix, 3/10/2026, 499 en el nginx).
     * `from.name` es null en la primera navegación: ahí no hay pantalla previa, se cancela igual.
     */
    const misma_pantalla = !!from.name && to.name === from.name
    if (!misma_pantalla) {
        cancel_token_source.cancel('Navegación a otra pantalla')
        cancel_token_source = axios.CancelToken.source()
    }
    next()
})

// Notifications
import VueToast from 'vue-toast-notification';
import 'vue-toast-notification/dist/theme-sugar.css';
Vue.use(VueToast, {
  position: 'bottom'
});

// Bootstrap
import { BootstrapVue } from 'bootstrap-vue'
import '@/sass/_custom.scss'
import 'bootstrap-icons/font/bootstrap-icons.css'
Vue.use(BootstrapVue)

// Axios
import axios from 'axios'
import {
    is_laravel_validation_payload,
    show_laravel_validation_toast,
} from '@/utils/laravel_validation_toast'

/**
 * Interceptor de respuesta: muestra toasts devueltas por backend en `notifications`.
 *
 * Se usa para feedback inmediato cuando ciertas tareas (ej: recálculo de precios) se encolan
 * y continúan en segundo plano.
 *
 * Formato esperado:
 * - `response.data.notifications`: array de strings o de objetos { message, type }.
 *
 * @param {import('axios').AxiosResponse} response Respuesta exitosa de axios.
 * @returns {import('axios').AxiosResponse}
 */
function global_api_notifications_interceptor(response) {
    /** @type {any} data Payload devuelto por backend (puede variar por endpoint). */
    const data = response && response.data ? response.data : null

    /** @type {any[]} notifications Lista de notificaciones devueltas por backend. */
    const notifications = data && Array.isArray(data.notifications) ? data.notifications : []

    if (notifications.length) {
        notifications.forEach((notification) => {
            /** @type {string} message Texto principal a mostrar. */
            let message = ''
            /** @type {string} type Tipo de toast (success|error|warning|info). */
            let type = 'info'

            if (typeof notification === 'string') {
                message = notification
            } else if (notification && typeof notification === 'object') {
                message = notification.message ? String(notification.message) : ''
                type = notification.type ? String(notification.type) : 'info'
            }

            if (!message) {
                return
            }

            // Usamos el API del plugin (Vue.$toast) para poder llamar desde acá sin `this`.
            if (Vue && Vue.$toast && typeof Vue.$toast.open === 'function') {
                Vue.$toast.open({
                    message: message,
                    type: type,
                    duration: 8000,
                })
            } else if (Vue && Vue.$toast && typeof Vue.$toast[type] === 'function') {
                Vue.$toast[type](message, { duration: 8000 })
            }
        })
    }

    return response
}

/**
 * Muestra un toast desde afuera de un componente (los interceptores no tienen `this`).
 *
 * @param {string} tipo    'error' | 'warning' | 'info' | 'success'
 * @param {string} mensaje Texto a mostrar.
 * @returns {void}
 */
function mostrar_toast_global(tipo, mensaje) {
    if (!mensaje) {
        return
    }

    if (Vue && Vue.$toast && typeof Vue.$toast.open === 'function') {
        Vue.$toast.open({ message: mensaje, type: tipo, duration: 8000 })
    } else if (Vue && Vue.$toast && typeof Vue.$toast[tipo] === 'function') {
        Vue.$toast[tipo](mensaje, { duration: 8000 })
    }
}

/**
 * Ventana en la que un 401 tapa a los que vienen atrás.
 *
 * Cinco segundos. Cuando una sesión se cae, no se cae para un request: se cae para la ráfaga
 * entera del arranque (~15-18 llamadas que salen en el mismo tick y resuelven en menos de un
 * segundo, o en dos o tres si el servidor está cargado). Cinco segundos cubren la ráfaga con
 * margen. Y es corto a propósito: si el usuario vuelve a intentar algo unos segundos después y
 * también le da 401, se lo tiene que enterar de nuevo.
 */
const VENTANA_AVISO_401_MS = 5000

/**
 * Momento del último 401 que sí se avisó (epoch en ms). 0 = todavía no se avisó ninguno.
 */
let ultimo_aviso_401_en = 0

/**
 * ¿A este 401 le toca aviso, o llegó pegado a uno que ya se avisó?
 *
 * Marca el momento cuando devuelve `true`, así que se llama UNA sola vez por error.
 *
 * @returns {boolean}
 */
function debe_avisar_este_401() {
    const ahora = Date.now()

    if (ahora - ultimo_aviso_401_en < VENTANA_AVISO_401_MS) {
        return false
    }

    ultimo_aviso_401_en = ahora
    return true
}

/**
 * Interceptor de respuesta: errores de validación Laravel (422) → toast detallado;
 * el resto mantiene el evento global `errorEvent` (logo loading, modal legacy, etc.).
 *
 * @param {import('axios').AxiosError} error Error devuelto por axios.
 * @returns {Promise<never>}
 */
function global_api_error_interceptor(error) {
    const response = error.response
    if (!response) {
        /*
         * 🔴 Esta es la grieta de fondo de casi todos los "spinner infinito" del sistema.
         *
         * Un error de red (wifi cortado, servidor caído, DNS, CORS) y un timeout de axios NO
         * TIENEN `response`. Hasta acá este `if` devolvía el reject pelado: no disparaba
         * `errorEvent`, o sea que no se mostraba ningún toast Y —lo que de verdad duele— nadie
         * apagaba el loading global, porque el único lugar que hace `auth/setLoading = false`
         * ante un error es el handler de `errorEvent` (common-vue/components/error/Index.vue).
         * Resultado: el overlay tapando la aplicación entera hasta un F5.
         *
         * No se puede resolver despachando `errorEvent`: ese handler arranca con
         * `error.response.status`, así que con un error sin `response` tira TypeError adentro
         * del handler de errores y el problema queda igual. Por eso se atiende acá.
         *
         * El loading se apaga SIEMPRE (es el arreglo), y el mensaje se puede saltear con la
         * misma bandera `skip_global_error_event` que ya usa el resto del interceptor, para las
         * llamadas que manejan su propio error.
         */
        store.commit('auth/setLoading', false)
        store.commit('auth/setMessage', '')

        /* Un request cancelado a propósito no es un error que el usuario tenga que ver. */
        const fue_cancelado = typeof axios.isCancel === 'function' && axios.isCancel(error)

        /*
         * Aviso al mixin offline (src/offline/index.js) de que un pedido se quedó sin respuesta
         * (misión ingreso-sin-internet, 23/10/2026). Con wifi pero sin salida a internet
         * `navigator.onLine` sigue en true y el evento `offline` del navegador no llega nunca: este
         * es el único indicio. El mixin confirma con un pedido de prueba antes de pasar a trabajar
         * sin conexión, para que un error aislado no lo dispare.
         */
        if (!fue_cancelado && typeof window !== 'undefined' && typeof window.CustomEvent === 'function') {
            window.dispatchEvent(new window.CustomEvent('cc-sin-respuesta-del-servidor'))
        }

        /*
         * Con la sesión restaurada desde el equipo (se entró sin conexión, misión
         * ingreso-sin-internet) todo pedido falla por red y eso ya lo dice el aviso fijo de
         * "Sin conexión" (components/common/AvisoSinConexion.vue): un toast por cada pantalla que
         * intenta cargar algo sería ruido. El loading se apaga igual, arriba.
         */
        const silenciar = Boolean(
            (error.config && error.config.skip_global_error_event)
            || (store.state.auth && store.state.auth.sesion_sin_conexion)
        )

        if (!fue_cancelado && !silenciar) {
            /*
             * axios marca el timeout con code ECONNABORTED. Se distingue del corte de red
             * porque la acción del usuario es distinta: ante un timeout el pedido puede haber
             * llegado igual y conviene esperar, ante un corte de red hay que revisar la
             * conexión.
             */
            const es_timeout = Boolean(
                error.code === 'ECONNABORTED'
                || (error.message && String(error.message).indexOf('timeout') !== -1)
            )

            if (diagnostico_de_conexion) diagnostico_de_conexion.registrar_aviso(error)
            mostrar_toast_global(
                'error',
                es_timeout
                    ? 'El servidor tardó demasiado en responder. Lo que pediste puede haber quedado en curso: esperá un minuto antes de volver a intentar.'
                    : 'No pudimos conectarnos con el servidor. Revisá tu conexión a internet y volvé a intentar.'
            )
        }

        return Promise.reject(error)
    }
    /**
     * Estado actual de autenticación en Vuex.
     * Se usa para evitar notificaciones globales mientras la sesión todavía no existe.
     */
    const is_authenticated = store.state.auth && store.state.auth.authenticated === true

    const { status, data } = response

    /*
     * Sistema bloqueado por cobranza (misión cobranza-sincronia-y-bloqueo, 30/11/2026): empresa-api contesta
     * 403 `{error: 'sistema_bloqueado', message, whatsapp_soporte}` en toda ruta con sesión y en el login.
     * Va ANTES de la rama de `prueba_vencida` (ambas son 403) y de la guarda de `is_authenticated`. Se
     * guarda el texto y el contacto para la pantalla y se BORRA la sesión guardada en el equipo: sin eso el
     * modo sin conexión dejaría seguir entrando a un sistema bloqueado. No se toca `authenticated` (mismo
     * motivo que `prueba_vencida`: evitar la carrera con el watch de App.vue) y no hay toast: es un estado.
     */
    if (es_respuesta_de_bloqueo(error)) {
        store.commit('sistema_bloqueado/set_bloqueado', {
            mensaje: mensaje_de_bloqueo(error),
            whatsapp_soporte: data.whatsapp_soporte || null,
        })
        store.commit('auth/setLoading', false)
        store.commit('auth/setMessage', '')
        borrar_sesion()
        if (router.currentRoute.name !== 'sistemaBloqueado') {
            router.replace({ name: 'sistemaBloqueado' }).catch(() => {})
        }
        return Promise.reject(error)
    }

    /*
     * Prueba gratuita vencida (misión prueba-experiencia-empresa, 3/11/2026). La API contesta 403
     * `{error: 'prueba_vencida', whatsapp_soporte}` en toda ruta con sesión y en el login. Va ANTES de la
     * guarda de `is_authenticated` y de las banderas de skip: en el login todavía no hay sesión, y lo que
     * tiene que pasar es siempre lo mismo, mostrar «Tu prueba terminó» con el WhatsApp de soporte. No se
     * cierra la sesión del front a propósito: si el admin extiende los días, el negocio recarga y sigue.
     */
    if (status === 403 && data && typeof data === 'object' && data.error === 'prueba_vencida') {
        store.commit('prueba/set_vencida', data.whatsapp_soporte || null)
        store.commit('auth/setLoading', false)
        store.commit('auth/setMessage', '')
        if (router.currentRoute.name !== 'pruebaTerminada') {
            router.replace({ name: 'pruebaTerminada' }).catch(() => {})
        }
        return Promise.reject(error)
    }

    /*
     * Sistema en actualización (misión aviso-actualizacion-sistema, 25/11/2026): empresa-api contesta 503
     * `sistema_actualizando` en toda ruta con sesión, en el login y durante el `down` del deploy. No es un
     * error: se prende el bloqueo (lo muestra la tarjeta de la pantalla de ingreso) y, si había sesión, se
     * la cierra en el front para que el watch de App.vue lleve al login. Sin toast.
     */
    if (es_respuesta_de_actualizacion(error)) {
        store.commit('actualizacion_del_sistema/set_bloqueado', mensaje_de_actualizacion(error))
        store.commit('auth/setLoading', false)
        store.commit('auth/setMessage', '')
        // El servidor contestó: no se está sin conexión (el login no tiene que decir "Sin conexión").
        store.commit('auth/set_sesion_sin_conexion', null)
        store.commit('auth/set_online', true)
        if (is_authenticated) {
            store.commit('auth/setAuthenticated', false)
            store.commit('auth/setUser', null)
        }
        return Promise.reject(error)
    }

    const skip_validation_toast = Boolean(
        error.config && error.config.skip_global_validation_toast
    )
    /* Permite que llamadas puntuales (p. ej. batch de imágenes) manejen el error localmente. */
    const skip_global_error_event = Boolean(
        error.config && error.config.skip_global_error_event
    )
    const is_validation = is_laravel_validation_payload(status, data)

    if (is_validation && !skip_validation_toast) {
        show_laravel_validation_toast(data)
    } else if (response && is_authenticated && !skip_global_error_event) {
        if (status === 401 && !debe_avisar_este_401()) {
            /*
             * 🔴 Camino deduplicado: este 401 llegó pegado a otro que ya se avisó, así que NO
             * se despacha `errorEvent` y el usuario ve un solo aviso en vez de quince toasts
             * de 10 segundos apilados (lo que pasa cuando se cae la sesión y falla la ráfaga
             * entera del arranque).
             *
             * Pero el loading se apaga IGUAL, y acá está la trampa: el handler de `errorEvent`
             * (common-vue/components/error/Index.vue) es el ÚNICO lugar de toda la aplicación
             * que hace `auth/setLoading = false` ante un error. Si simplemente no se
             * despachara el evento, el overlay quedaría tapando la aplicación entera hasta un
             * F5. Es el mismo cuelgue que ya pasó con los errores sin `response`, atendido
             * arriba de la misma manera.
             */
            store.commit('auth/setLoading', false)
            store.commit('auth/setMessage', '')
        } else {
            // Solo emitimos el error global cuando ya hay sesión iniciada.
            // Esto evita alerts/toasts automáticos durante el arranque o antes del login.
            document.dispatchEvent(
                new CustomEvent('errorEvent', { detail: error })
            )
        }
    }
    return Promise.reject(error)
}

/**
 * Interceptor de request: engancha el CancelToken vigente (ver bloque de cancelación por
 * navegación, más arriba) a todo pedido que no traiga uno propio ya seteado.
 *
 * Excepción: `config.skip_navigation_cancel` (misma idea que `skip_global_error_event`, revisión
 * independiente de la misión cartel-sin-conexion-accesorios, 18/9/2026). Un pedido disparado
 * desde un componente global montado en `App.vue` —no desde la vista de una ruta— no tiene por
 * qué morir porque el usuario cambió de pantalla: el polling de background_processes, el polling
 * de pedidos sin confirmar de order.js, y el envío del chat de soporte son los tres casos
 * detectados. Sin esta bandera, esos pedidos se cancelaban con cualquier navegación ajena — en
 * el chat de soporte eso se veía como un "no se pudo enviar" falso sobre un mensaje que sí salió.
 *
 * @param {import('axios').AxiosRequestConfig} config Configuración del pedido saliente.
 * @returns {import('axios').AxiosRequestConfig}
 */
function global_api_cancel_token_interceptor(config) {
    if (!config.cancelToken && !config.skip_navigation_cancel) {
        config.cancelToken = cancel_token_source.token
    }
    if (diagnostico_de_conexion) diagnostico_de_conexion.observar_cancelacion(config)
    return config
}

/**
 * Interceptor de request: manda el id de esta pestaña en el header `X-Tab-Id` en TODAS las
 * requests (misión candado-sesion-por-pestana, 19/9/2026). `AuthHelper::checkUserLastActivity()`
 * lo usa, del lado del backend, solo cuando el owner activó el modo estricto -para cualquier
 * otro caso el backend lo ignora, así que mandarlo siempre es inocuo-.
 *
 * @param {import('axios').AxiosRequestConfig} config Configuración del pedido saliente.
 * @returns {import('axios').AxiosRequestConfig}
 */
function global_api_tab_id_interceptor(config) {
    config.headers = config.headers || {}
    config.headers['X-Tab-Id'] = get_tab_id()
    return config
}

/**
 * Interceptor de request: en una prueba gratuita la API emite el token CSRF en una cookie con nombre
 * propio (para no pisarle `XSRF-TOKEN` a la tienda del negocio, ronda 4 de la prueba, 14/11/2026). Si
 * esa cookie existe, axios lee el token de ella; si no, `XSRF-TOKEN` como siempre. Va en las tres
 * instancias y en el transporte del diagnóstico. Ver `src/utils/cookie_xsrf_propia.js`.
 */
const global_api_cookie_xsrf_interceptor = interceptor_cookie_xsrf_propia(() => env('VUE_APP_API_URL'))

// Instancia usada como Vue.prototype.$api (prefijo /api)
const apiInstance = axios.create({
    baseURL: env('VUE_APP_API_URL') + '/api',
    withCredentials: true
})

apiInstance.interceptors.response.use(
    global_api_notifications_interceptor,
    global_api_error_interceptor
)
apiInstance.interceptors.request.use(global_api_cancel_token_interceptor)
apiInstance.interceptors.request.use(global_api_tab_id_interceptor)
apiInstance.interceptors.request.use(global_api_cookie_xsrf_interceptor)

// ✅ Registramos $api como plugin (como hacías vos)
Vue.use({
  install(Vue) {
    Vue.prototype.$api = apiInstance
  }
})


const axiosInstance = axios.create({
    baseURL: env('VUE_APP_API_URL'),
    withCredentials: true
})

axiosInstance.interceptors.response.use(
    global_api_notifications_interceptor,
    global_api_error_interceptor
)
axiosInstance.interceptors.request.use(global_api_cancel_token_interceptor)
axiosInstance.interceptors.request.use(global_api_tab_id_interceptor)
axiosInstance.interceptors.request.use(global_api_cookie_xsrf_interceptor)

// Misma lógica para el axios por defecto (stores que importan `axios` sin `create`, como
// store/auth.js: es el que hace el GET /api/user de arranque, así que también necesita el
// header X-Tab-Id)
axios.interceptors.response.use(
    global_api_notifications_interceptor,
    global_api_error_interceptor
)
axios.interceptors.request.use(global_api_cancel_token_interceptor)
axios.interceptors.request.use(global_api_tab_id_interceptor)
axios.interceptors.request.use(global_api_cookie_xsrf_interceptor)

diagnostico_de_conexion = iniciar_diagnostico_conexion({
    axios,
    instancias: [apiInstance, axiosInstance, axios],
    store,
    router,
    api_url: env('VUE_APP_API_URL'),
    interceptor_xsrf: global_api_cookie_xsrf_interceptor,
})

Vue.use({
  install(Vue) {
    Vue.prototype.$axios = axiosInstance
  }
})
// import axios from 'axios'
// Vue.use({
//   install (Vue) {
//     Vue.prototype.$axios = axios.create({
//       baseURL: env('VUE_APP_API_URL'),
//       withCredentials: true
//     })
//   }
// })
// Vue.use({
//   install (Vue) {
//     Vue.prototype.$api = axios.create({
//       baseURL: env('VUE_APP_API_URL')+'/api',
//       withCredentials: true
//     })
//   }
// })

// VueCookies
import VueCookies from 'vue-cookies'
Vue.use(VueCookies)

// Mixins
import app from './common-vue/mixins/app'
Vue.mixin(app)
import generals from './mixins/generals'
Vue.mixin(generals)



Vue.config.productionTip = false

// Modo oscuro: aplicar el recuerdo de localStorage ANTES de montar, no en el created() de
// App.vue. El usuario recién se conoce cuando resuelve auth/me (csrf-cookie + GET api/user); sin
// esto, alguien con el modo oscuro prendido vería la aplicación en blanco durante todo ese ida y
// vuelta y después un salto a oscuro. App.vue corrige este recuerdo apenas llega el usuario real.
apply_dark_mode_class(read_stored_dark_mode())

/**
 * Si se llegó por una redirección previa al login (`?cc_vr=1`), la marca se saca de la barra de
 * direcciones ANTES de que el router lea la URL inicial (eso pasa en `new Vue({router})`, acá
 * abajo): si no, se colaría en el `?redirect=` que arma la guarda de navegación. El valor queda
 * guardado para `check_version.js`, que ya no lo puede leer de la URL.
 */
registrar_llegada_por_redireccion()

/**
 * Monta la aplicación.
 *
 * Se llama UNA sola vez, desde el bloque de abajo.
 */
function montar_aplicacion() {
    new Vue({
      router,
      store,
      render: h => h(App)
    }).$mount('#app')
}

/**
 * Arranque directo (misión quitar-animacion-de-actualizacion, 16/10/2026).
 *
 * La aplicación se monta apenas están listos los módulos, sin esperar a nadie. Hasta esta misión
 * acá se esperaba una promesa (`window.__CC_ARRANQUE__.listo`) del script inline de
 * `public/index.html`, que decidía si había que mostrar una pantalla de "descargando la versión
 * nueva" y, en ese caso, no montaba nada hasta recargar.
 *
 * Esa espera ya no tiene razón de ser: el service worker (ver `pwa.workboxOptions` de
 * `vue.config.js`) pide el `index.html` a la red en cada entrada, así que el documento y los
 * bundles que llegan hasta acá YA SON los de la última versión. No hay nada que descargar antes de
 * arrancar ni recarga posterior. NO volver a condicionar el montaje a una promesa de ese script:
 * si esa promesa no resolviera, la aplicación quedaría en blanco.
 *
 * `window.__CC_ARRANQUE__` sigue existiendo, pero solo con `version_activa` (la consulta anticipada
 * que usa `src/mixins/check_version.js`); no tiene nada que ver con el montaje.
 */
montar_aplicacion()
