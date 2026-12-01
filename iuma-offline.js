/* IUMA - versione offline del sito (senza server).
   Ripristina: menu mobile, schede Impresa / Collaboratore, moduli (invio tramite
   e-mail) e contatore dei caratteri. Solo JavaScript ES5, nessuna libreria. */
(function () {
  'use strict';

  var isEn = (document.documentElement.getAttribute('lang') || '').toLowerCase().indexOf('en') === 0;

  function each(list, fn) {
    for (var i = 0; i < list.length; i++) {
      fn(list[i], i);
    }
  }

  function trim(s) {
    return String(s || '').replace(/^\s+|\s+$/g, '');
  }

  function getParam(name) {
    var query = window.location.search.replace(/^\?/, '');
    var parts = query ? query.split('&') : [];
    for (var i = 0; i < parts.length; i++) {
      var pair = parts[i].split('=');
      if (decodeURIComponent(pair[0].replace(/\+/g, ' ')) === name) {
        return decodeURIComponent((pair[1] || '').replace(/\+/g, ' '));
      }
    }
    return null;
  }

  function closest(el, nodeName) {
    while (el && el.nodeName !== nodeName) {
      el = el.parentNode;
    }
    return el || null;
  }

  function swapClasses(el, on, onClasses, offClasses) {
    each(onClasses, function (c) {
      if (on) { el.classList.add(c); } else { el.classList.remove(c); }
    });
    each(offClasses, function (c) {
      if (on) { el.classList.remove(c); } else { el.classList.add(c); }
    });
  }

  /* Menu mobile: il pulsante controlla il pannello indicato da aria-controls. */
  function setupMenu() {
    each(document.querySelectorAll('button[aria-controls]'), function (btn) {
      var target = document.getElementById(btn.getAttribute('aria-controls'));
      if (!target) { return; }
      btn.addEventListener('click', function () {
        var opening = target.hidden;
        target.hidden = !opening;
        btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
        var openLabel = btn.getAttribute('data-label-open');
        var closeLabel = btn.getAttribute('data-label-close');
        if (openLabel && closeLabel) {
          btn.setAttribute('aria-label', opening ? closeLabel : openLabel);
        }
        var path = btn.querySelector('path');
        if (path) {
          path.setAttribute('d', opening ? 'M6 18L18 6M6 6l12 12' : 'M3 12h18M3 6h18M3 18h18');
        }
      });
    });
  }

  /* Schede: mostra il pannello della scheda cliccata. */
  function activateTab(root, value) {
    each(root.querySelectorAll('[role="tab"][data-tab]'), function (tab) {
      var on = tab.getAttribute('data-tab') === value;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      swapClasses(tab, on, ['border-teal', 'text-teal'], ['border-transparent', 'text-muted']);
    });
    each(root.querySelectorAll('[data-tab-panel]'), function (panel) {
      panel.hidden = panel.getAttribute('data-tab-panel') !== value;
    });
  }

  function setupTabs() {
    each(document.querySelectorAll('[data-tabs]'), function (root) {
      each(root.querySelectorAll('[role="tab"][data-tab]'), function (tab) {
        tab.addEventListener('click', function () {
          activateTab(root, tab.getAttribute('data-tab'));
        });
      });
    });
    var tipo = getParam('tipo');
    var wanted = tipo === 'collaboratore' ? 'collaborator' : (tipo === 'impresa' ? 'business' : null);
    if (!wanted) { return; }
    each(document.querySelectorAll('[data-tabs]'), function (root) {
      if (root.querySelector('[role="tab"][data-tab="' + wanted + '"]')) {
        activateTab(root, wanted);
      }
    });
  }

  /* Contatore dei caratteri: aggiorna il testo tipo "123/800" mentre si scrive. */
  function findCounter(form, ta) {
    var label = ta.id ? form.querySelector('label[for="' + ta.id + '"]') : null;
    if (!label) { return null; }
    var spans = label.getElementsByTagName('span');
    for (var i = 0; i < spans.length; i++) {
      if (/^\s*\d+\/\d+\s*$/.test(spans[i].textContent)) { return spans[i]; }
    }
    return null;
  }

  function setupCounters(form) {
    each(form.querySelectorAll('textarea[maxlength]'), function (ta) {
      var max = parseInt(ta.getAttribute('maxlength'), 10);
      var min = parseInt(ta.getAttribute('minlength') || '0', 10);
      var counter = findCounter(form, ta);
      var update = function () {
        var len = ta.value.length;
        var ok = len >= min && len <= max;
        if (counter) {
          counter.textContent = len + '/' + max;
          swapClasses(counter, ok, ['text-teal'], ['text-coral']);
        }
        swapClasses(ta, ok, ['border-teal'], ['border-line']);
      };
      ta.addEventListener('input', update);
      update();
    });
  }

  /* Moduli: validazione, poi mailto verso ciao@iuma.eu, poi messaggio di ringraziamento. */
  var SUBJECTS = {
    request: ['Richiesta di verifica', 'Verification request'],
    apply: ['Candidatura collaboratore', 'Collaborator application'],
    contact: ['Contatto', 'Contact']
  };

  function formKind(form) {
    if (form.elements.namedItem('companyName')) { return 'request'; }
    if (form.elements.namedItem('fullName')) { return 'apply'; }
    return 'contact';
  }

  function cleanLabel(node) {
    if (!node) { return ''; }
    var text = '';
    each(node.childNodes, function (n) {
      if (n.nodeType === 3) { text += n.nodeValue; }
    });
    return trim(text.replace(/\s+/g, ' ').replace(/\s*\*\s*$/, ''));
  }

  function fieldLabel(el) {
    var label = el.id ? document.querySelector('label[for="' + el.id + '"]') : null;
    return cleanLabel(label) || el.name;
  }

  function buildLines(form) {
    var items = [];
    var groups = {};
    each(form.elements, function (el) {
      var name = el.name;
      var type = (el.type || '').toLowerCase();
      if (!name || el.disabled || name === 'privacy') { return; }
      if (type === 'submit' || type === 'button' || type === 'reset' || type === 'hidden') { return; }
      if (type === 'checkbox') {
        if (!el.checked) { return; }
        if (!groups[name]) {
          var fs = closest(el, 'FIELDSET');
          var legend = fs ? fs.getElementsByTagName('legend')[0] : null;
          groups[name] = { label: cleanLabel(legend) || name, values: [] };
          items.push(groups[name]);
        }
        var opt = closest(el, 'LABEL');
        groups[name].values.push(trim((opt ? opt.textContent : el.value).replace(/\s+/g, ' ')));
        return;
      }
      var value = '';
      if (type === 'select-one') {
        if (el.selectedIndex >= 0 && el.value) { value = el.options[el.selectedIndex].text; }
      } else {
        value = el.value || '';
      }
      value = trim(value);
      if (!value) { return; }
      items.push({ label: fieldLabel(el), values: [value] });
    });
    return items.map(function (item) {
      return item.label + ': ' + item.values.join(', ');
    });
  }

  function showThanks(form) {
    var parent = form.parentNode;
    var block = parent ? parent.querySelector('[data-offline-success]') : null;
    var shown;
    if (block) {
      if (!form.contains(block)) { form.hidden = true; }
      block.hidden = false;
      shown = block;
    } else {
      var p = document.createElement('p');
      p.setAttribute('role', 'status');
      p.className = 'text-sm';
      p.textContent = isEn
        ? 'Thank you. Your e-mail program should open: send the message to complete your request.'
        : 'Grazie. Si apre il tuo programma di posta: invia il messaggio per completare la richiesta.';
      form.parentNode.insertBefore(p, form.nextSibling);
      form.hidden = true;
      shown = p;
    }
    if (shown.scrollIntoView) { shown.scrollIntoView({ block: 'center' }); }
  }

  function handleSubmit(form) {
    if (form.reportValidity && !form.reportValidity()) { return; }

    var kind = formKind(form);
    var nameField = form.elements.namedItem(kind === 'request' ? 'companyName' : (kind === 'apply' ? 'fullName' : 'name'));
    var who = nameField && nameField.value ? ' - ' + trim(nameField.value) : '';
    var subject = 'IUMA - ' + SUBJECTS[kind][isEn ? 1 : 0] + who;
    var lines = buildLines(form);
    lines.push('');
    lines.push(isEn ? 'Site language: English' : 'Lingua del sito: italiano');
    window.location.href = 'mailto:ciao@iuma.eu?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(lines.join('\r\n'));
    showThanks(form);
  }

  /* Gruppi di caselle obbligatori (argomenti, competenze): errore nativo del browser
     finche' non ne e' selezionata almeno una. */
  function syncGroup(fs) {
    var boxes = fs.querySelectorAll('input[type="checkbox"]');
    var any = false;
    each(boxes, function (b) {
      if (b.checked) { any = true; }
      b.setCustomValidity('');
    });
    if (!any && boxes.length) {
      boxes[0].setCustomValidity(fs.getAttribute('data-required-msg'));
    }
  }

  function setupForms() {
    each(document.querySelectorAll('form'), function (form) {
      form.removeAttribute('novalidate');
      setupCounters(form);
      each(form.querySelectorAll('fieldset[data-required-msg]'), function (fs) {
        syncGroup(fs);
        each(fs.querySelectorAll('input[type="checkbox"]'), function (b) {
          b.addEventListener('change', function () { syncGroup(fs); });
        });
      });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        handleSubmit(form);
      });
    });
  }

  function init() {
    setupMenu();
    setupTabs();
    setupForms();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
