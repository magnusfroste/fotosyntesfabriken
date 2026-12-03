/* Röst från Shipholm: färdiga MP3-filer i /ljud, med webbläsarens röst som reserv.
 *
 * ljud/lines.js fyller window.__ROST = { "exakt mening": "filnamn" }.
 * Appens tal-funktion frågar __rost(text) med den exakta meningen. En mening
 * utan egen fil delas i bitar som har filer ("Rätt!" + frågan) och spelas som
 * en rad, bit för bit – men bara om bitarna täcker hela meningen, annars tyst.
 *
 * Kö: ingen rad klipps någonsin av. Kommer en ny rad medan en annan hörs
 * väntar den tills den som hörs är slut. Högst 2 rader väntar (den äldsta
 * som väntar släpps), och samma rad ställs aldrig två gånger i rad.
 * __rostStopp() (barnet lämnar skärmen, eller trycker på ljud av) stoppar
 * och tömmer kön.
 *
 *   window.__rost(text)       -> true om en fil spelas eller väntar på tur
 *   window.__rostStopp()      -> stoppar pågående fil och tömmer kön
 *   window.__rostFinns(text)  -> true om texten har en fil
 */
(function () {
  var ROST = (window.__ROST = window.__ROST || {});
  var inne = null, inneText = null;
  var ko = []; /* rader som väntar på att den som hörs ska bli klar */
  var vakt = null, delCache = {};

  function stopp() {
    ko = [];
    clearTimeout(vakt);
    if (inne) {
      try { inne.pause(); } catch (e) {}
      try { inne.currentTime = 0; } catch (e) {}
    }
    inne = null;
    inneText = null;
  }
  window.__rostStopp = stopp;

  /* Filerna som säger texten: en egen fil, annars bitar som tillsammans täcker
     hela meningen (färst möjliga bitar). Går inte hela texten att täcka sägs de
     meningar i den som går ("Rätt!" utan talet). null = ingen fil – tyst. */
  var BOKSTAV = /[0-9A-Za-zÀ-ÖØ-öø-ÿ]/;
  function tack(t) {
    var nycklar = Object.keys(ROST), n = t.length, bast = new Array(n + 1);
    bast[n] = [];
    for (var i = n - 1; i >= 0; i--) {
      /* mellanrum och skiljetecken mellan bitarna sägs inte */
      if (/[\s.,!?:;]/.test(t.charAt(i)) && bast[i + 1]) bast[i] = bast[i + 1];
      for (var k = 0; k < nycklar.length; k++) {
        var nk = nycklar[k], slut = i + nk.length;
        if (!nk || slut > n || t.substr(i, nk.length) !== nk) continue;
        /* en bit slutar aldrig mitt i ett ord */
        if (BOKSTAV.test(nk.charAt(nk.length - 1)) && BOKSTAV.test(t.charAt(slut))) continue;
        var rest = bast[slut];
        if (rest && (!bast[i] || rest.length + 1 < bast[i].length)) bast[i] = [ROST[nk]].concat(rest);
      }
    }
    return bast[0] && bast[0].length ? bast[0] : null;
  }
  function delar(text) {
    var t = String(text).trim();
    if (ROST[t]) return [ROST[t]];
    if (t in delCache) return delCache[t];
    var ids = tack(t);
    if (!ids) {
      ids = [];
      (t.match(/[^.!?]+[.!?]*/g) || []).forEach(function (m) {
        var d = tack(m.trim()) || tack('. ' + m.trim());
        if (d) ids = ids.concat(d);
      });
      if (!ids.length) ids = null;
    }
    return (delCache[t] = ids);
  }
  window.__rostFinns = function (text) { return !!(text && delar(text)); };

  function spelar() { return !!(inne && !inne.ended); }

  /* En bit är slut (eller gick inte att spela): nästa bit i samma rad,
     annars nästa rad i kön. */
  function klar(a, ids, i) {
    if (inne !== a) return;
    clearTimeout(vakt);
    if (i + 1 < ids.length) { spelaBit(ids, i + 1); return; }
    inne = null;
    inneText = null;
    var nasta = ko.shift();
    if (nasta) starta(nasta);
  }

  function spelaBit(ids, i) {
    var a = new Audio('ljud/' + ids[i] + '.mp3');
    a.preload = 'auto';
    inne = a;
    a.addEventListener('ended', function () { klar(a, ids, i); });
    a.addEventListener('error', function () { klar(a, ids, i); });
    /* En fil som aldrig hör av sig får inte hålla kön för alltid. */
    clearTimeout(vakt);
    vakt = setTimeout(function () { klar(a, ids, i); }, 20000);
    a.addEventListener('loadedmetadata', function () {
      if (inne === a && isFinite(a.duration)) {
        clearTimeout(vakt);
        vakt = setTimeout(function () { klar(a, ids, i); }, a.duration * 1000 + 3000);
      }
    });
    var p = a.play();
    /* tyst: ljud kräver ett tryck först – då går raden och kön vidare utan ljud */
    if (p && p.catch) p.catch(function () { klar(a, ids, i); });
  }

  function starta(text) {
    var ids = delar(text);
    if (!ids) return false;
    try {
      inneText = text;
      spelaBit(ids, 0);
      return true;
    } catch (e) {
      inne = null;
      inneText = null;
      return false;
    }
  }

  window.__rost = function (text) {
    if (!text) return false;
    text = String(text);
    if (!delar(text)) { return false; }
    if (spelar()) {
      /* en rad hörs: den nya väntar på tur, högst 2 väntar, aldrig samma två gånger i rad */
      var sista = ko.length ? ko[ko.length - 1] : inneText;
      if (sista !== text) {
        ko.push(text);
        if (ko.length > 2) ko.shift();
      }
      return true;
    }
    return starta(text);
  };

  /* Ett tryck på sidan låser upp ljudet i iOS/Safari: spela en tyst fil en gång. */
  function ljudStart() {
    try {
      var a = new Audio('ljud/' + (window.__ROST_TYST || Object.keys(ROST)[0] && ROST[Object.keys(ROST)[0]] || '') + '.mp3');
      a.volume = 0;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      setTimeout(function () { try { a.pause(); } catch (e) {} }, 60);
    } catch (e) {}
    window.removeEventListener('pointerdown', ljudStart);
  }
  window.addEventListener('pointerdown', ljudStart, { once: true });
})();