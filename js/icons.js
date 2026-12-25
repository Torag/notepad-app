const SVG_NS = 'http://www.w3.org/2000/svg';

/** An icon from the sprite at the top of index.html, e.g. createIcon('trash'). */
export function createIcon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'icon ic');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.appendChild(use);
    return svg;
}
