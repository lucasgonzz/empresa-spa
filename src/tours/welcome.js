/**
 * Guion local de Robotito. Los anclajes viven en el acceso a Agentes y en el menú lateral.
 * Si faltan permisos, explica cómo llegar a Soporte sin pedirle al usuario que pulse un control ausente.
 */
export function welcome_steps(has_support = true) {
	const support = has_support ? { ancla: 'soporte.abrir', foco: false, techo_ms: 1800 } : { indicacion: true }
	const tutorials = { selector: '[data-nav-tutoriales]', foco: false, techo_ms: 1800 }
	return [
		Object.assign({}, support, {
			texto: has_support
				? '¡Te doy la bienvenida! Soy Robotito. Acá en Agentes, elegí Soporte para conversar con nosotros.'
				: '¡Te doy la bienvenida! Soy Robotito. Podés escribirle a Soporte por WhatsApp. Cuando tengas el chat habilitado, abrí Agentes y elegí Soporte.',
		}),
		{
			indicacion: true,
			texto: 'Preguntá con tus palabras, por ejemplo «¿Cómo cambio el precio de un artículo?». Podés pedir los pasos por texto o un video del Centro de recursos.',
		},
		{
			indicacion: true,
			texto: 'Para practicar acá mismo, pedile a Soporte «Guiame en pantalla para cambiar un precio». Aceptá el recorrido que te ofrezca y te acompaño paso a paso, como ahora.',
		},
		Object.assign({}, tutorials, {
			texto: 'Desde Tutoriales, en la barra de navegación, abrís el Centro de recursos en otra pestaña. En Cursos podés aprender un módulo desde cero y continuar donde quedaste.',
		}),
		Object.assign({}, tutorials, {
			texto: 'Para resolver una tarea puntual, buscala por nombre o abrí su módulo y sección en la Bitácora. Ahí están todos los videos individuales.',
		}),
	]
}
