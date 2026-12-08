import Vue from 'vue'
import VueRouter from 'vue-router'
import store from '@/store'

Vue.use(VueRouter)

const routes = [
    {
        path: '/',
        name: 'root',
        redirect: { name: 'login' },
    },
    {
        path: '/login',
        name: 'login',
        component: () => import('@/common-vue/views/Login')
    },
    {
        // Ruta pública de ingreso a la demo: el lead entra con un token en la query
        // string (`?t=`) y la vista canjea ese token por una sesión ya iniciada.
        path: '/demo/ingreso',
        name: 'demoIngreso',
        component: () => import('@/views/DemoIngreso'),
    },
    {
        // Ingreso con acceso de soporte (misión acceso-soporte-firmado, 30/10/2026). Ruta PÚBLICA:
        // el agente (Claude Code, Codex) o quien da soporte llega con un token de un solo uso
        // en el FRAGMENTO de la dirección (`/acceso-soporte#t=<token>`, no en la query: el
        // fragmento no viaja al servidor ni queda en sus logs) y la vista lo canjea por una
        // sesión ya iniciada, igual que `demoIngreso`. Va listada abajo en `public_route_names`,
        // y App.vue la excluye de su arranque autenticado por el mismo motivo que a `demoIngreso`.
        path: '/acceso-soporte',
        name: 'accesoSoporte',
        component: () => import('@/views/AccesoSoporte'),
    },
    {
        // Informe del mostrador abierto desde el link que llegó por WhatsApp (misión
        // asistente-por-whatsapp, 16/9/2026). Ruta PÚBLICA: el dueño la abre desde el
        // teléfono, en la calle, sin tipear usuario ni contraseña — decisión de Lucas en la
        // Fase 2. Lo que la sostiene es el token de la URL: 64 caracteres al azar que el
        // backend guarda solo hasheado, vencen a los 7 días y abren UN informe de solo
        // lectura. Va listada abajo en `public_route_names`, y App.vue la excluye de su
        // arranque autenticado por el mismo motivo que a `demoIngreso`.
        path: '/informe/:token',
        name: 'informeCompartido',
        component: () => import('@/views/InformeCompartido'),
    },
    {
        path: '/recuperar-clave/:view?/:sub_view?',
        name: 'passwordReset',
        component: () => import('@/common-vue/views/PasswordReset')
    },
    {
        path: '/configuracion/:view?/:sub_view?',
        name: 'configuration',
        component: () => import('@/common-vue/views/Configuration')
    },
    {
        path: '/abm/:view?/:sub_view?',
        name: 'abm',
        component: () => import('@/common-vue/views/Abm')
    },
    {
        path: '/empleados',
        name: 'employee',
        component: () => import('@/common-vue/views/Employee')
    },
    {
        // Misión categorizacion-tres-modelos (5/10/2026): la solapa "Imágenes" pasó a ser "Catálogo"
        // y lleva sub-solapas (Imágenes y Categorías), así que la ruta suma un segundo nivel
        // opcional: /alertas/catalogo/imagenes y /alertas/catalogo/categorias. Todo lo que
        // matcheaba antes sigue matcheando (el segmento nuevo es opcional), incluida la URL de
        // antes, /alertas/imagenes, que views/Alertas.vue lleva a la nueva con un `replace` y que
        // sigue siendo la que usan los links viejos. Qué combinación es válida se decide en
        // components/alertas/solapas.js; acá no hace falta ningún guard ni `redirect` (un
        // `redirect` no se consulta al navegar por `name`, que es como entran casi todos).
        path: '/alertas/:view?/:sub_view?',
        name: 'alertas',
        component: () => import('@/views/Alertas')
    },
    {
        path: '/implementacion',
        name: 'implementacion',
        component: () => import('@/components/implementacion/LineaDeTiempo'),
    },
    {
        path: '/vender/:view?',
        name: 'vender',
        component: () => import('@/views/Vender')
    },
    {
        path: '/gastos',
        name: 'expense',
        component: () => import('@/views/Expense')
    },
    {
        // Misión cheques-endoso-y-bancos (21/9/2026): el módulo de Cheques sale de Reportes y
        // pasa a Tesorería > Cheques con ruta propia.
        //
        // Misión cheques-solapa-endosados (2/10/2026): sub_view es recibido|emitido|endosado.
        // sub_sub_view es el estado dentro de recibido/emitido (pendientes,
        // disponibles-para-cobrar, pronto-a-vencerse, vencidos, cobrados, rechazados) y
        // `endosado` NO lo lleva (es una sola lista). La vista (views/Cheques.vue) normaliza la
        // ruta con components/cheques/solapas.js: completa lo que falte, descarta lo que sobre
        // y redirige la URL vieja /cheques/recibido/endosados a /cheques/endosado.
        path: '/cheques/:sub_view?/:sub_sub_view?',
        name: 'cheque',
        component: () => import('@/views/Cheques')
    },
    {
        // Redirect de la ruta vieja del módulo de Cheques. Va ANTES que la de Reportes porque
        // vue-router matchea en orden y `/reportes/:view?/...` se la comería: un acceso directo
        // viejo (PWA, favorito, tour) caería en un Reportes vacío en vez de en el módulo.
        path: '/reportes/cheques/:sub_view?/:sub_sub_view?',
        redirect: to => ({ name: 'cheque', params: to.params }),
    },
    {
        path: '/reportes/:view?/:sub_view?/:sub_sub_view?',
        name: 'reportes',
        component: () => import('@/views/Reportes')
    },
    {
        path: '/panel-de-control/:view?/:sub_view?',
        name: 'panel',
        component: () => import('@/views/PanelDeControl')
    },
    {
        path: '/listado-de-articulos/:view?',
        name: 'article',
        component: () => import('@/views/Listado')
    },
    {
        /*
            «Tu prueba terminó» (misión prueba-experiencia-empresa, 3/11/2026): la pantalla a la que manda el
            403 `prueba_vencida` de la API. Pública: no hay usuario detrás (ver public_route_names).
        */
        path: '/prueba-terminada',
        name: 'pruebaTerminada',
        component: () => import('@/views/PruebaTerminada'),
    },
    {
        /*
            «Tu sistema fue bloqueado» (misión cobranza-sincronia-y-bloqueo, 30/11/2026): la pantalla a la que
            manda el 403 `sistema_bloqueado` de la API. Pública: la sesión ya está cerrada (ver public_route_names).
        */
        path: '/sistema-bloqueado',
        name: 'sistemaBloqueado',
        component: () => import('@/views/SistemaBloqueado'),
    },
    {
        path: '/por-entregar/:view',
        name: 'por-entregar',
        component: () => import('@/views/PorEntregar')
    },
    {
        path: '/por-estado/:view',
        name: 'por-estado',
        component: () => import('@/views/PorEstado')
    },
    {
        path: '/rutas',
        name: 'rutas',
        component: () => import('@/views/Rutas')
    },
    {
        path: '/ventas/:view?/:sub_view?',
        name: 'sale',
        component: () => import('@/views/Ventas')
    },
    {
        path: '/ventas-completas/:view?/:sub_view?',
        name: 'VentasAll',
        component: () => import('@/views/Ventas')
    },
    {
        path: '/proveedores/:view?/:sub_view?',
        name: 'provider',
        component: () => import('@/views/Provider')
    },
    {
        path: '/clientes/:view?/:sub_view?',
        name: 'client',
        component: () => import('@/views/Client')
    },
    {
        path: '/presupuestos/:view?/:sub_view?',
        name: 'budget',
        component: () => import('@/views/Budget')
    },
    {
        path: '/produccion/:view?/:sub_view?',
        name: 'produccion',
        component: () => import('@/views/Produccion')
    },
    {
        path: '/produccionV2/:view?/:sub_view?',
        name: 'produccionV2', 
        component: () => import('@/views/ProduccionV2')
    },
    {
        path: '/caja/:view?/:sub_view?',
        name: 'caja',
        component: () => import('@/views/Caja')
    },
    {
        path: '/online/:view?/:sub_view?/:chat_id?',
        name: 'online',
        component: () => import('@/views/Online')
    },
    {
        path: '/whatsapp/:chat_id?',
        name: 'whatsapp',
        component: () => import('@/views/Whatsapp')
    },
    {
        path: '/tienda-nube/:view?/:sub_view?/',
        name: 'tienda_nube',
        component: () => import('@/views/TiendaNube')
    },
    {
        path: '/mercado-libre/:view?',
        name: 'mercado_libre',
        component: () => import('@/views/MercadoLibre')
    },
    {
        // Lotes y vencimientos (extensión 'lotes_vencimientos'): /lotes/vencimientos y /lotes/articulos.
        path: '/lotes/:view?',
        name: 'lotes',
        component: () => import('@/views/Lotes')
    },
    {
        // Contabilidad por partida doble (extensión 'contabilidad'): /contabilidad/diario, /mayor, /sumas-y-saldos,
        // /plan-de-cuentas, /pendientes y /cierre.
        path: '/contabilidad/:view?',
        name: 'contabilidad',
        component: () => import('@/views/Accounting')
    },
    {
        // Bienes de uso y amortizaciones (extensión 'bienes_de_uso'): /bienes-de-uso/bienes y /bienes-de-uso/rubros.
        path: '/bienes-de-uso/:view?',
        name: 'bienes_de_uso',
        component: () => import('@/views/FixedAssets')
    },
    {
        // Centros de costo (extensión 'centros_de_costo'): /centros-de-costo/centros, /imputaciones y /resultados.
        path: '/centros-de-costo/:view?',
        name: 'centros_de_costo',
        component: () => import('@/views/CostCenters')
    },
    {
        // Unidades de negocio (extensión 'multiempresa'): /unidades-de-negocio/tablero y /unidades-de-negocio/unidades.
        path: '/unidades-de-negocio/:view?',
        name: 'unidades_de_negocio',
        component: () => import('@/views/BusinessUnits')
    },
    {
        // Fórmulas y producción (extensión 'formulas_produccion'): /formulas-produccion/ordenes y /formulas-produccion/formulas.
        path: '/formulas-produccion/:view?',
        name: 'formulas_produccion',
        component: () => import('@/views/FormulasProduccion')
    },
    {
        // Remitos y entregas (extensión 'remitos_entregas'): /remitos/emitidos y /remitos/pendientes.
        path: '/remitos/:view?',
        name: 'remitos',
        component: () => import('@/views/Remitos')
    },
    {
        // Facturas de crédito MiPyME (extensión 'fce_mipyme'): seguimiento de las FCE emitidas.
        path: '/facturas-de-credito',
        name: 'facturas_de_credito',
        component: () => import('@/views/FacturasDeCredito')
    },
    {
        // Tableros externos (extensión 'api_datos'): claves de solo lectura para Power BI, Excel y Looker Studio.
        path: '/tableros-externos',
        name: 'tableros_externos',
        component: () => import('@/views/TablerosExternos')
    },
    {
        path: '/agenda/:view?',
        name: 'pending',
        component: () => import('@/views/Pending')
    },
    {
        path: '/comprobantes/:view?/:sub_view?',
        name: 'comprobantes',
        component: () => import('@/views/Comprobantes')
    },
    {
        path: '/consultora-de-precios/:view?',
        name: 'consultora_de_precios',
        component: () => import('@/views/ConsultoraDePrecios')
    },
    {
        path: '/papelera/:view?',
        name: 'papelera',
        component: () => import('@/views/Papelera')
    },
    {
        path: '/devoluciones/:view?',
        name: 'devoluciones',
        component: () => import('@/views/Devoluciones')
    },
    {
        // Módulo IA: el mostrador (misión "modulo-ia-mostrador", 14/9/2026). Sin :id
        // muestra el escritorio con las carpetas; con :id abre directamente ese
        // informe (es el puente "Ver el informe" de una conversación del chat,
        // components/asistente-ia/Conversation.vue). El router no procesa
        // extensiones ni dueño: el gate vive en el menú (routes.js), en el
        // componente (aviso si no corresponde) y en el backend (403).
        //
        // Las rutas /sugerencias-de-stock y /sugerencias-de-compra que vivían acá
        // se quitaron en la misma misión, junto con sus vistas: las carpetas Stock y
        // Compras del mostrador las reemplazan.
        path: '/ia/:id?',
        name: 'ia',
        component: () => import('@/views/Ia')
    },
    {
        // El anfitrión del App renderiza esta vista para conservar el compositor al expandir.
        path: '/agentes',
        name: 'agentes',
    },
    {
        // Motor de ofertas por cliente (extension 'motor_de_ofertas'). Sin :id
        // muestra el listado; con :id, el detalle de esa corrida. El MISMO
        // componente se monta ademas en /online/promociones (Tienda Online ->
        // Promociones), que desde el 14/9/2026 es su unica entrada del menu; esta
        // ruta queda porque el puente "Ver las ofertas sugeridas" del chat la usa.
        path: '/ofertas/:id?',
        name: 'ofertas',
        component: () => import('@/views/Ofertas')
    },
    // {
    //     path: '/ventas',
    //     name: 'ventas',
    //     component: () => import('@/views/Ventas')
    // },
]

const router = new VueRouter({
    mode: 'history',
    base: process.env.BASE_URL,
    routes
})

/**
 * Guardia global de navegación.
 *
 * - Si el usuario no está autenticado, redirige automáticamente a `login` para cualquier ruta privada.
 * - Permite rutas públicas (por ejemplo recuperación de clave) sin sesión.
 *
 * @param {Object} to destino de navegación (VueRouter route).
 * @param {Object} from origen de navegación (VueRouter route).
 * @param {Function} next callback para continuar / redirigir.
 * @returns {void}
 */
router.beforeEach((to, from, next) => {
    // Rutas públicas que deben poder accederse sin sesión iniciada.
    // 'demoIngreso' es el ingreso a la demo vía token: la vista maneja su propia autenticación.
    // 'informeCompartido' es el informe del mostrador abierto desde el link que llegó por
    // WhatsApp (misión asistente-por-whatsapp): no inicia ninguna sesión y el que la autoriza es
    // el token de la URL, contra la ruta pública informe-compartido/{token} del API.
    // 'accesoSoporte' es el ingreso con acceso de soporte (misión acceso-soporte-firmado): igual
    // que la demo, la vista canjea su token por una sesión y maneja su propia autenticación;
    // sin esta entrada la guarda la rebotaría a `login` antes de que el canje termine.
    // 'pruebaTerminada' es la pantalla de la prueba gratuita vencida: la API ya cortó la sesión con 403.
    // 'sistemaBloqueado' es la pantalla del sistema bloqueado por cobranza: la API ya cortó la sesión con 403.
    const public_route_names = ['login', 'passwordReset', 'demoIngreso', 'informeCompartido', 'accesoSoporte', 'pruebaTerminada', 'sistemaBloqueado']

    // Estado de sesión: `null` se trata como no autenticado (hasta que `auth/me` resuelva).
    const is_authenticated = store && store.state && store.state.auth && store.state.auth.authenticated

    if (!is_authenticated && public_route_names.indexOf(to.name) === -1) {
        return next({
            name: 'login',
            query: {
                redirect: to.fullPath,
            },
        })
    }

    next()
})

export default router
