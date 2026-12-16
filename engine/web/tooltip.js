// Tooltip text (the engine's tooltips come without game markup) -> safe HTML with numbers in bold; line breaks are
// kept by CSS (white-space: pre-line).

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const tooltipHtml = (text) => esc(text).trim().replace(/\d[\d.,]*%?/g, '<b>$&</b>');
