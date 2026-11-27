(() => {
  if (customElements.get('ion-icon')) return;
  const cache = {};
  const get = (n) => cache[n] || (cache[n] = fetch(`https://unpkg.com/ionicons@7.1.0/dist/svg/${n}.svg`).then((r) => (r.ok ? r.text() : '')).catch(() => ''));
  class IonIcon extends HTMLElement {
    static get observedAttributes() { return ['name']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { this.render(); }
    render() {
      const n = this.getAttribute('name');
      if (!n || n === this._n) return;
      this._n = n;
      const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      get(n).then((svg) => {
        if (this._n !== n || !svg) return;
        root.innerHTML = '<style>:host{display:block;width:1em;height:1em}svg{display:block;width:100%;height:100%}</style>' + svg.replace('<svg', '<svg fill="currentColor" aria-hidden="true"');
      });
    }
  }
  customElements.define('ion-icon', IonIcon);
})();
