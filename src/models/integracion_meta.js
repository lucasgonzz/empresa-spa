/**
 * Solapa "Facebook e Instagram" del ABM de Integraciones (misión meta-conexion-clientes).
 *
 * 🔴 Esto NO es un modelo: no tiene tabla, ni store, ni endpoint de ABM. Existe sólo para
 * declarar el nombre de la solapa --de ahí salen la etiqueta y el segmento de la URL
 * (/abm/integraciones/facebook-e-instagram)-- y para que el buscador de recursos del ABM la
 * encuentre igual que a cualquier otro recurso.
 *
 * Lo que se renderiza no es el ABM genérico sino el componente propio que la view declara en
 * `componentes` (src/mixins/abm.js): components/abm/integraciones/meta/Index.vue.
 */
export default {
	properties: [],
	abm_descripcion: {
		para_que_sirve: 'Conecta la cuenta de Facebook e Instagram del comercio con el sistema, para que el asistente de IA pueda trabajar con la Página, la cuenta de Instagram vinculada y la cuenta publicitaria que elijas.',
		implicancias: 'La conexión se hace con el inicio de sesión de Facebook: el sistema nunca ve ni guarda tu contraseña. Sólo el dueño del negocio puede conectar o desconectar. Vos elegís qué Página y qué cuenta publicitaria usa el sistema, y podés desconectar cuando quieras: al desconectar el sistema deja de acceder a tus cuentas de Meta. Mientras Meta no habilite la función para todos los comercios, la solapa muestra "Disponible muy pronto".',
		como_se_utiliza: 'Entrá a ABM → Integraciones → Facebook e Instagram y tocá Conectar. Se abre Facebook en otra pestaña: aceptá los permisos y volvé acá. Después elegí la Página (con su Instagram vinculado) y la cuenta publicitaria y tocá Guardar. Si la conexión vence o Meta pide volver a autorizar, tocá Reconectar.',
		// Las palabras clave van sin tilde a propósito: es lo que el dueño tipea en el buscador del ABM.
		palabras_clave: ['facebook', 'instagram', 'meta', 'pagina de facebook', 'cuenta publicitaria', 'anuncios', 'publicidad', 'publicar', 'redes sociales', 'conectar', 'integraciones'],
	},
	singular_model_name_spanish: 'Facebook e Instagram',
	plural_model_name_spanish: 'Facebook e Instagram',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'la',
}
