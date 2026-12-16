<template>
    <div class="cc-text-editor">
        <vue-editor
            ref="editor"
            v-model="local_value"
            @text-change="on_text_change"
            :editor-toolbar="custom_toolbar"
            :editor-options="editor_options"
        />
    </div>
</template>

<script>
import { VueEditor } from "vue2-editor"

/**
 * Indica si la persona tiene el foco en el editor: en el área de edición de Quill o, durante un
 * pegado, en su contenedor auxiliar del portapapeles. Quill 1.3.7 (clipboard.onPaste) enfoca ese
 * contenedor y aplica el delta con source 'user' ANTES de devolver el foco al editor, así que en
 * ese instante hasFocus() es false aunque la persona esté pegando. La carga por `value` y la
 * normalización ocurren sin foco en ninguno de los dos, por eso siguen sin contar.
 * Es una función suelta (no un método) para no depender de `this`.
 *
 * @param {Object} quill Instancia de Quill del editor.
 * @returns {boolean} true si el foco está en el editor o en el portapapeles de Quill.
 */
function is_user_editing(quill) {
    if (quill.hasFocus()) {
        return true
    }
    // Contenedor auxiliar donde Quill recibe el pegado (puede no existir en otras versiones).
    const clipboard_container = quill.clipboard && quill.clipboard.container
    if (!clipboard_container || typeof document === "undefined") {
        return false
    }
    return document.activeElement === clipboard_container
}

export default {
    name: "TextEditor",
    components: { VueEditor },
    props: {
        value: {
            type: String,
            default: ""
        },
        toolbar_options: {
            type: Array,
            default: () => null
        },
        /**
         * Aditivo y opcional. En false (default) se comporta como siempre: cualquier cambio del contenido
         * emite `input`. En true sólo emite `input` cuando la persona cambió el texto (teclado, pegado,
         * barra de herramientas): el contenido que llega por `value` y la normalización de Quill al
         * cargarlo no emiten, así el modelo no se toca por abrir el editor.
         * El pegado cuenta como cambio de la persona aunque Quill lo aplique con el foco todavía en su
         * contenedor auxiliar del portapapeles (ver is_user_editing).
         */
        solo_cambio_de_usuario: {
            type: Boolean,
            default: false
        }
    },
    data() {
        return {
            local_value: this.value,
            default_toolbar: [
                ["bold", "italic", "underline"],
                [{ 'header': [1, 2, 3, false] }],
                [{ 'align': [] }],
                [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                [{ 'size': ['small', false, 'large', 'huge'] }],
                [{ 'color': [] }, { 'background': [] }],
                ['link', 'image'],
                ['clean']
            ],
            editor_options: {
                placeholder: "Escribí tu contenido..."
            }
        }
    },
    computed: {
        custom_toolbar() {
            return this.toolbar_options || this.default_toolbar
        }
    },
    methods: {
        /**
         * Atiende el cambio de texto de Quill. Sólo actúa en modo solo_cambio_de_usuario: emite `input`
         * con el HTML cuando el cambio lo hizo la persona (teclado, barra, pegado).
         *
         * @param {Object} delta Cambio aplicado.
         * @param {Object} old_delta Contenido anterior.
         * @param {string} source Origen del cambio ('user', 'api' o 'silent').
         * @returns {void}
         */
        on_text_change(delta, old_delta, source) {
            if (!this.solo_cambio_de_usuario) {
                return
            }
            const quill = this.$refs.editor && this.$refs.editor.quill
            // source 'user' solo no alcanza: Quill también lo usa al reescribir el HTML recién cargado.
            // Un cambio real de la persona ocurre con el foco en el editor o en el portapapeles de Quill.
            if (source !== "user" || !quill || !is_user_editing(quill)) {
                return
            }
            const html = quill.root.innerHTML
            // Editor vacío: getLength() cuenta el salto de línea final (1 = sin contenido) y una imagen
            // sola cuenta como 1 más, así que no se toma por vacío. Con Ctrl+A + Supr el párrafo puede
            // conservar sus clases (<p class="ql-align-center"><br></p>), por eso no alcanza comparar el
            // HTML. Sin getLength (quill reducido) se usa la comparación exacta de siempre.
            const is_empty = typeof quill.getLength === "function"
                ? quill.getLength() <= 1
                : html === "<p><br></p>"
            this.$emit("input", is_empty ? "" : html)
        }
    },
    watch: {
        value(val) {
            this.local_value = val
        },
        local_value(val) {
            if (!this.solo_cambio_de_usuario) {
                this.$emit("input", val)
            }
        }
    }
}
</script>

<style scoped>
/* Podés ajustar el alto del editor si querés */
.ql-editor {
    min-height: 200px;
}
</style>

<style lang="sass">
// Quill agrega estos nodos después del montaje. La clase del componente limita
// las reglas al editor compartido y el tema oscuro activa los colores del sistema.
html.dark-mode .cc-text-editor
	.ql-editor
		color: var(--color-text-primary)

	.ql-editor.ql-blank::before
		color: var(--color-text-secondary)

	.ql-editor a
		color: var(--color-primary)

	.ql-container.ql-snow,
	.ql-toolbar.ql-snow
		border-color: var(--color-border)

	.ql-toolbar.ql-snow
		button,
		.ql-picker
			color: var(--color-text-secondary)

		.ql-picker-label,
		.ql-picker-item
			color: inherit

		button:hover,
		button:focus-visible,
		button.ql-active,
		.ql-picker.ql-expanded .ql-picker-label,
		.ql-picker-label:hover,
		.ql-picker-label:focus-visible,
		.ql-picker-label.ql-active,
		.ql-picker-item:hover,
		.ql-picker-item.ql-selected
			color: var(--color-primary)

		button:focus-visible,
		.ql-picker-label:focus-visible
			outline: 2px solid var(--color-primary)
			outline-offset: -2px

		// Los iconos siguen al control. Quill conserva los colores de la paleta
		// y los que asigna en línea al aplicar un formato.
		.ql-stroke-miter,
		.ql-stroke
			stroke: currentColor

		.ql-fill
			fill: currentColor

		.ql-picker-options
			background: var(--bg-card)
			border-color: var(--color-border)

		.ql-color-picker .ql-picker-item:hover,
		.ql-color-picker .ql-picker-item.ql-selected
			border-color: var(--color-text-primary)

	.ql-snow .ql-tooltip
		background: var(--bg-card)
		color: var(--color-text-primary)
		border-color: var(--color-border)
		box-shadow: 0 1px 4px var(--shadow-color)

		a
			color: var(--color-primary)

		input[type=text]
			background: var(--bg-section)
			color: var(--color-text-primary)
			border-color: var(--color-border)
</style>
