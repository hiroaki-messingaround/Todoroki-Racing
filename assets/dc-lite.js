/* Minimal runtime: renders {{ }} placeholders from the page's Component logic. */
(function () {
  var RX = /\{\{\s*([\s\S]+?)\s*\}\}/g;
  function evalExpr(vals, expr) {
    try { return Function('v', 'with(v){return (' + expr + ')}')(vals); } catch (e) { return undefined; }
  }
  function fill(tpl, vals) {
    return tpl.replace(RX, function (_, expr) { var r = evalExpr(vals, expr); return r == null ? '' : String(r); });
  }
  function collect(root) {
    var b = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var n = root;
    while (n) {
      if (n.nodeType === 1) {
        if (n.tagName === 'SC-IF') {
          b.push({ kind: 'if', el: n, expr: (n.getAttribute('value') || '').replace(/^\s*\{\{\s*|\s*\}\}\s*$/g, '') });
          n.removeAttribute('hint-placeholder-val');
        } else {
          for (var i = 0; i < n.attributes.length; i++) {
            var a = n.attributes[i];
            if (a.name.indexOf('data-dce-') === 0) b.push({ kind: 'event', el: n, type: a.name.slice(9), expr: a.value });
            else if (a.name === 'data-dct-text') b.push({ kind: 'text', el: n.firstChild || n.appendChild(document.createTextNode('')), tpl: a.value });
            else if (a.name.indexOf('data-dct-') === 0) b.push({ kind: 'attr', el: n, name: a.name.slice(9), tpl: a.value });
            else if (a.value.indexOf('{{') !== -1) b.push({ kind: 'attr', el: n, name: a.name, tpl: a.value });
          }
        }
      } else if (n.nodeType === 3 && n.nodeValue.indexOf('{{') !== -1) {
        b.push({ kind: 'text', el: n, tpl: n.nodeValue });
      }
      n = walker.nextNode();
    }
    return b;
  }
  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (u) {
    var patch = typeof u === 'function' ? u(this.state, this.props) : u;
    this.state = Object.assign({}, this.state, patch);
    var self = this;
    if (!self.__q) { self.__q = true; Promise.resolve().then(function () { self.__q = false; self.__render(); }); }
  };
  window.DCLogic = DCLogic;
  function start() {
    var root = document.getElementById('dc-root');
    var script = document.querySelector('script[data-dc-script]');
    var bindings = collect(root);
    var props = {};
    try {
      var spec = JSON.parse(script.getAttribute('data-props') || '{}');
      Object.keys(spec).forEach(function (k) { if (k[0] !== '$' && 'default' in spec[k]) props[k] = spec[k]['default']; });
    } catch (e) {}
    var Component = Function('DCLogic', script.textContent + '\n;return Component;')(DCLogic);
    var c = new Component(props);
    var latest = {};
    bindings.forEach(function (b) {
      if (b.kind === 'event') b.el.addEventListener(b.type, function (e) {
        var fn = evalExpr(latest, b.expr);
        if (typeof fn === 'function') fn(e);
      });
    });
    c.__render = function () {
      var vals = c.renderVals ? c.renderVals() : {};
      latest = vals;
      bindings.forEach(function (b) {
        if (b.kind === 'event') return;
        if (b.kind === 'attr') { var v = fill(b.tpl, vals); if (b.el.getAttribute(b.name) !== v) b.el.setAttribute(b.name, v); }
        else if (b.kind === 'text') { var t = fill(b.tpl, vals); if (b.el.nodeValue !== t) b.el.nodeValue = t; }
        else b.el.style.display = evalExpr(vals, b.expr) ? 'contents' : 'none';
      });
    };
    c.__render();
    root.style.visibility = '';
    if (c.componentDidMount) c.componentDidMount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
