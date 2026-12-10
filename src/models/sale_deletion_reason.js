export default {
	properties: [
		{
			text: 'Motivo',
			key: 'name',
			type: 'text',
			required: true,
		},
	],
	abm_descripcion: {
		para_que_sirve: 'Define las opciones de motivo que se ofrecen al eliminar una venta (por ejemplo: se canceló la venta, se cargó mal, el cliente se arrepintió).',
		implicancias: 'Al eliminar una venta el sistema pide elegir uno de estos motivos o escribir uno a mano, y lo guarda junto con la venta. Borrar un motivo de acá no cambia las ventas que ya lo usaron: siguen mostrando su motivo.',
		como_se_utiliza: 'Creá, editá o borrá los motivos con su nombre. También podés crear uno nuevo en el momento, desde el modal de eliminar una venta.',
		palabras_clave: ['eliminar venta', 'baja', 'cancelación', 'devolución', 'motivo', 'papelera'],
	},
	singular_model_name_spanish: 'Motivo de eliminación',
	plural_model_name_spanish: 'Motivos de eliminación de ventas',
	create_model_name_spanish: 'Nuevo motivo de eliminación',
	text_delete: 'el',
}
