/* =========================================================
   Convoyeur.autos — Scripts
   ========================================================= */
(function () {
  'use strict';

  /* ---------- Header au scroll ---------- */
  var header = document.getElementById('siteHeader');
  if (header) {
    var onScroll = function () {
      header.classList.toggle('scrolled', window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- Menu mobile ---------- */
  var toggle = document.getElementById('navToggle');
  var nav = document.getElementById('mainNav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    });
    nav.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Ouvrir le menu');
      });
    });
  }

  /* ---------- Apparition au scroll ---------- */
  var reveals = document.querySelectorAll('[data-reveal]');
  if (reveals.length) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
      reveals.forEach(function (el) { io.observe(el); });
    } else {
      reveals.forEach(function (el) { el.classList.add('is-visible'); });
    }
  }

  /* ---------- Compteurs ---------- */
  var counters = document.querySelectorAll('.counter');
  function animateCounter(el) {
    var target = parseFloat(el.dataset.target || '0');
    var duration = 1400;
    var start = performance.now();
    function step(now) {
      var p = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString('fr-FR');
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  if (counters.length) {
    if ('IntersectionObserver' in window) {
      var io2 = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            animateCounter(entry.target);
            io2.unobserve(entry.target);
          }
        });
      }, { threshold: 0.5 });
      counters.forEach(function (c) { io2.observe(c); });
    } else {
      counters.forEach(animateCounter);
    }
  }

  /* ---------- Barre de progression du hero ---------- */
  var progress = document.querySelector('.track-progress > div');
  if (progress) {
    setTimeout(function () {
      progress.style.width = progress.dataset.progress || '72%';
    }, 450);
  }

  /* ---------- Estimateur de tarif ---------- */
  var calc = document.getElementById('calc');
  if (calc) {
    var dist = document.getElementById('calcDistance');
    var distOut = document.getElementById('calcDistanceOut');
    var vehicle = document.getElementById('calcVehicle');
    var urgency = document.getElementById('calcUrgency');
    var trip = document.getElementById('calcTrip');
    var priceEl = document.getElementById('calcPrice');
    var detailEl = document.getElementById('calcDetail');

    var fmt = function (n) {
      return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n);
    };

    var update = function () {
      var km = Math.max(0, Number(dist.value) || 0);
      distOut.textContent = fmt(km) + ' km';

      var vehicleMult = Number(vehicle.value) || 1;
      var urgencyMult = Number(urgency.value) || 1;
      var tripMult = Number(trip.value) || 1;

      var total = (89 + km * 0.95 * vehicleMult) * urgencyMult * tripMult;
      total = Math.round(total / 5) * 5;

      var low = Math.max(89, Math.round((total * 0.94) / 5) * 5);
      var high = Math.round((total * 1.1) / 5) * 5;

      priceEl.textContent = fmt(low) + ' – ' + fmt(high) + ' €';

      var vLabel = vehicle.options[vehicle.selectedIndex].text.split('(')[0].trim();
      var uLabel = urgency.options[urgency.selectedIndex].text.split('(')[0].trim();
      detailEl.textContent = fmt(km) + ' km · ' + vLabel + ' · ' + uLabel;
    };

    [dist, vehicle, urgency, trip].forEach(function (el) {
      el.addEventListener('input', update);
      el.addEventListener('change', update);
    });
    update();
  }

  /* ---------- Formulaire de contact (mailto) ---------- */
  var form = document.getElementById('contactForm');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      var data = new FormData(form);
      var get = function (key) {
        return String(data.get(key) || '').trim();
      };

      var subject = 'Demande de devis — ' + (get('depart') || '?') + ' → ' + (get('arrivee') || '?');
      var body = [
        'Nom : ' + get('nom'),
        'Email : ' + get('email'),
        'Téléphone : ' + get('telephone'),
        'Départ : ' + get('depart'),
        'Arrivée : ' + get('arrivee'),
        'Date souhaitée : ' + get('date'),
        'Véhicule : ' + get('vehicule'),
        'Formule : ' + get('formule'),
        '',
        'Message :',
        get('message')
      ].join('\n');

      window.location.href = 'mailto:contact@convoyeur.autos'
        + '?subject=' + encodeURIComponent(subject)
        + '&body=' + encodeURIComponent(body);

      var ok = document.getElementById('formSuccess');
      if (ok) ok.hidden = false;
    });
  }

  /* ---------- Année du footer ---------- */
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
