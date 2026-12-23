/* Yathin Looops: a small "pop" when you press a button. The pressed button grows a little (about 7%) and springs back.
   Uses the CSS `scale` property only, so layouts never move and an element's own transform keeps working.
   Off for people who ask for reduced motion. Skips play areas: anything inside [data-no-pop], canvas/svg drawing areas,
   and very large elements (game boards, drawing boards). Add data-pop to any element to opt it in. */
(function () {
  if (window.__ylPop) return; window.__ylPop = 1;
  var css = "@keyframes yl-pop{0%{scale:1}40%{scale:1.07}100%{scale:1}}" +
    ".yl-pop{animation:yl-pop 170ms cubic-bezier(.34,1.56,.64,1)}" +
    "@media (prefers-reduced-motion:reduce){.yl-pop{animation:none}}";
  var st = document.createElement("style"); st.id = "yl-pop-css"; st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
  var SEL = 'button,[role="button"],input[type="button"],input[type="submit"],input[type="reset"],summary,[data-pop],' +
    'a[class*="btn"],a[class*="cta"],a[class*="button"],a[class*="pill"],a[class*="chip"],a[class*="card"],a[class*="tile"],' +
    '.btn,.x-btn,.x-cta,.card[onclick],[class*="card"][tabindex]';
  var reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  function target(t) {
    if (!t || !t.closest) return null;
    if (t.closest("[data-no-pop]")) return null;
    var el = t.closest(SEL);
    if (!el && t.closest("a")) {
      var a = t.closest("a"), cs = getComputedStyle(a);
      // button-like links: block-ish with a background or a rounded border
      if (cs.display !== "inline" && (cs.backgroundColor !== "rgba(0, 0, 0, 0)" || cs.backgroundImage !== "none" || parseFloat(cs.borderTopLeftRadius) > 4)) el = a;
    }
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return null;
    if (el.closest("canvas,svg") && !el.matches("[data-pop]")) return null;
    var r = el.getBoundingClientRect();
    if (!r.width || r.width > innerWidth * 0.7 && r.height > innerHeight * 0.45) return null; // play / drawing areas
    if (getComputedStyle(el).display === "inline") return null;
    return el;
  }
  function pop(el) {
    if (reduce.matches) return;
    el.classList.remove("yl-pop"); void el.offsetWidth; el.classList.add("yl-pop");
  }
  var last = 0;
  document.addEventListener("pointerdown", function (e) {
    if (e.button > 0) return; var el = target(e.target); if (el) { last = Date.now(); pop(el); }
  }, { capture: true, passive: true });
  // keyboard presses (Enter / Space) arrive as clicks without a pointerdown
  document.addEventListener("click", function (e) {
    if (Date.now() - last < 600 || e.detail > 0) return; var el = target(e.target); if (el) pop(el);
  }, { capture: true, passive: true });
  document.addEventListener("animationend", function (e) {
    if (e.animationName === "yl-pop" && e.target.classList) e.target.classList.remove("yl-pop");
  }, true);
})();
