const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')

const component = readFileSync(join(__dirname, '../src/common-vue/components/model/form/TextEditor.vue'), 'utf8')

test('TextEditor aplica los colores del sistema a Quill Snow sólo en tema oscuro', () => {
	assert.match(component, /<div class="cc-text-editor">/)
	assert.match(component, /html\.dark-mode \.cc-text-editor\n/)
	assert.match(component, /\.ql-editor[^\S\n]*\n\s+color: var\(--color-text-primary\)/)
	assert.match(component, /\.ql-editor\.ql-blank::before\n\s+color: var\(--color-text-secondary\)/)
	assert.match(component, /\.ql-stroke[^\S\n]*\n\s+stroke: currentColor/)
	assert.match(component, /\.ql-fill[^\S\n]*\n\s+fill: currentColor/)
	assert.match(component, /\.ql-tooltip[^\S\n]*\n\s+background: var\(--bg-card\)/)
})
