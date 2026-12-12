/**
 * Clones <template> elements from index.html.
 * Elements marked data-field="name" receive fields[name] as text (never as HTML),
 * and the marker attribute is removed so the rendered markup stays clean.
 */

/** Returns a DocumentFragment with the template's content and fields filled in. */
function renderTemplateFragment(templateId, fields = {}) {
    const template = document.getElementById(templateId);
    const fragment = template.content.cloneNode(true);
    fragment.querySelectorAll('[data-field]').forEach(el => {
        const name = el.dataset.field;
        if (name in fields) el.textContent = fields[name];
        el.removeAttribute('data-field');
    });
    return fragment;
}

/** Same as renderTemplateFragment, for templates with a single root element: returns that element. */
function renderTemplate(templateId, fields = {}) {
    return renderTemplateFragment(templateId, fields).firstElementChild;
}
