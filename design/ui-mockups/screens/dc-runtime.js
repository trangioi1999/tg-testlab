/*
 * Mini runtime for the TG TestLab UI mockups.
 *
 * The screens were drawn as canvas components (.dc.html). This file renders
 * the same templates in any browser without the canvas: templates are
 * pre-parsed into a JSON tree by tools/build.mjs and rendered here with
 * createElement, so tables and SVG come out exactly as written.
 *
 * Supported template features (all the mockups use):
 *   {{ a.b.c }}           dotted lookup in loop variables, then renderVals(), then props
 *   attr="{{ x }}"        raw value; null/undefined/false drops the attribute
 *   onClick / onChange    event listeners
 *   checked / value       set as DOM properties
 *   <sc-for list as>      loop, with $index
 *   <sc-if value>         conditional
 *   <dc-import name ...>  child component; kebab-case attributes become camelCase props
 */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\s*\{\{\s*([^}]*?)\s*\}\}\s*$/;
  var PROPS_AS_DOM = { checked: 1, value: 1, selected: 1, disabled: 1 };

  var DC = (window.DC = window.DC || {});
  DC.templates = DC.templates || {}; // name -> { tree, propsSpec }
  DC.logic = DC.logic || {};         // name -> Component class

  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.renderVals = function () { return {}; };
  DCLogic.prototype.setState = function (patch) {
    var next = typeof patch === 'function' ? patch(this.state, this.props) : patch;
    this.state = Object.assign({}, this.state, next);
    if (this.__rerender) this.__rerender();
  };
  window.DCLogic = DCLogic;

  function lookup(path, scopes) {
    if (path === '') return undefined;
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var parts = path.split('.');
    var head = parts[0];
    var cur;
    var found = false;
    for (var i = scopes.length - 1; i >= 0; i--) {
      var s = scopes[i];
      if (s != null && Object.prototype.hasOwnProperty.call(s, head)) {
        cur = s[head];
        found = true;
        break;
      }
    }
    if (!found) return undefined;
    for (var j = 1; j < parts.length; j++) {
      if (cur == null) return undefined;
      cur = cur[parts[j]];
    }
    return cur;
  }

  function interpolate(text, scopes) {
    return text.replace(HOLE, function (_, p) {
      var v = lookup(p, scopes);
      return v == null || v === false ? '' : String(v);
    });
  }

  function attrValue(raw, scopes) {
    var m = WHOLE.exec(raw);
    if (m) return lookup(m[1], scopes);
    return raw.indexOf('{{') >= 0 ? interpolate(raw, scopes) : raw;
  }

  function camel(name) {
    return name.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
  }

  function attrsOf(node) {
    var out = {};
    for (var i = 0; i < node.a.length; i++) out[node.a[i][0]] = node.a[i][1];
    return out;
  }

  function renderChildren(children, parent, scopes, inSvg) {
    for (var i = 0; i < children.length; i++) renderNode(children[i], parent, scopes, inSvg);
  }

  function renderNode(node, parent, scopes, inSvg) {
    if (node.t === 'tx') {
      parent.appendChild(document.createTextNode(node.v.indexOf('{{') >= 0 ? interpolate(node.v, scopes) : node.v));
      return;
    }
    var tag = node.n;

    if (tag === 'sc-for') {
      var a = attrsOf(node);
      var list = attrValue(a.list || '', scopes);
      var as = a.as || 'item';
      if (list && typeof list.length === 'number') {
        for (var i = 0; i < list.length; i++) {
          var frame = { $index: i };
          frame[as] = list[i];
          renderChildren(node.c, parent, scopes.concat([frame]), inSvg);
        }
      }
      return;
    }

    if (tag === 'sc-if') {
      if (attrValue(attrsOf(node).value || '', scopes)) renderChildren(node.c, parent, scopes, inSvg);
      return;
    }

    if (tag === 'dc-import') {
      var props = {};
      var name = null;
      node.a.forEach(function (kv) {
        if (kv[0] === 'name') name = kv[1];
        else if (kv[0].indexOf('hint-') !== 0) props[camel(kv[0])] = attrValue(kv[1], scopes);
      });
      var host = document.createElement('dc-host');
      host.setAttribute('data-component', name);
      host.style.display = 'contents';
      parent.appendChild(host);
      mount(name, host, props);
      return;
    }

    var svg = inSvg || tag === 'svg';
    var el = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    for (var k = 0; k < node.a.length; k++) {
      var key = node.a[k][0];
      var raw = node.a[k][1];
      if (key.indexOf('hint-') === 0) continue;
      var val = attrValue(raw, scopes);
      if (/^on[A-Z]/.test(key)) {
        if (typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
        continue;
      }
      if (!svg && PROPS_AS_DOM[key]) {
        var on = val === 'false' ? false : val;
        if (key === 'value') {
          if (val != null) { el.value = String(val); el.setAttribute('value', String(val)); }
        } else {
          el[key] = !!on;
          if (on) el.setAttribute(key, '');
        }
        continue;
      }
      if (val == null || val === false) continue;
      el.setAttribute(key, val === true ? '' : String(val));
    }
    renderChildren(node.c, el, scopes, svg && tag !== 'foreignObject');
    parent.appendChild(el);
  }

  function defaultProps(name) {
    var spec = (DC.templates[name] && DC.templates[name].propsSpec) || {};
    var out = {};
    Object.keys(spec).forEach(function (k) {
      if (k.charAt(0) !== '$' && spec[k] && 'default' in spec[k]) out[k] = spec[k].default;
    });
    return out;
  }

  function mount(name, host, props) {
    var tpl = DC.templates[name];
    if (!tpl) throw new Error('Unknown component: ' + name);
    var Logic = DC.logic[name] || DCLogic;
    var allProps = Object.assign(defaultProps(name), props || {});
    var inst = new Logic(allProps);
    inst.__rerender = function () {
      var vals = inst.renderVals() || {};
      var frag = document.createDocumentFragment();
      renderChildren(tpl.tree, frag, [allProps, vals], false);
      host.replaceChildren(frag);
    };
    inst.__rerender();
    return inst;
  }

  DC.mount = mount;
})();
