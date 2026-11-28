/* AlienWeb fast client runtime: theme, fixed mobile drawer, 1-click launcher,
   recent tools, copy helper, unfilled ad collapse & legacy nav sanitization */
(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "alienweb-theme";
  var RECENT_KEY = "alienweb-recent";

  function applyTheme(t) {
    if (t === "dark" || t === "light") root.setAttribute("data-theme", t);
    else root.removeAttribute("data-theme");
  }
  try { applyTheme(localStorage.getItem(THEME_KEY)); } catch (e) {}

  function currentTheme() {
    var a = root.getAttribute("data-theme");
    if (a) return a;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  document.addEventListener("DOMContentLoaded", function () {
    var yr = document.getElementById("year");
    if (yr) yr.textContent = String(new Date().getFullYear());

    var themeBtn = document.querySelector("[data-theme-toggle]");
    if (themeBtn) {
      themeBtn.addEventListener("click", function () {
        var next = currentTheme() === "dark" ? "light" : "dark";
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      });
    }

    /* Clean any legacy header/footer links on tool pages */
    var nav = document.querySelector("[data-main-nav]");
    if (nav) {
      nav.querySelectorAll("a").forEach(function (a) {
        var h = a.getAttribute("href") || "";
        if (h.indexOf("/blog") === 0 || h.indexOf("adca.alienweb.in") !== -1 || h.indexOf("social.alienweb.in") !== -1) {
          a.remove();
        } else if (h.endsWith(".html")) {
          a.setAttribute("href", h.slice(0, -5));
        }
      });
    }
    document.querySelectorAll(".site-footer a").forEach(function (a) {
      var h = a.getAttribute("href") || "";
      if (h.indexOf("/blog") === 0) {
        var li = a.closest("li");
        if (li) li.remove(); else a.remove();
      } else if (h.endsWith(".html")) {
        a.setAttribute("href", h.slice(0, -5));
      }
    });

    /* Fixed Mobile Drawer */
    var menuBtn = document.querySelector("[data-menu-toggle]");
    if (menuBtn && nav) {
      var backdrop = document.querySelector(".nav-backdrop");
      if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.className = "nav-backdrop";
        document.body.appendChild(backdrop);
      }
      function setNav(open) {
        nav.classList.toggle("open", open);
        backdrop.classList.toggle("open", open);
        document.body.classList.toggle("nav-open", open);
        menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
        menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      }
      menuBtn.addEventListener("click", function () { setNav(!nav.classList.contains("open")); });
      backdrop.addEventListener("click", function () { setNav(false); });
      nav.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function () {
          setNav(false);
          var href = a.getAttribute("href") || "";
          if (href.indexOf("/#") === 0 && document.querySelector("[data-cat-tab]")) {
            var tab = document.querySelector('[data-cat-tab="' + href.slice(2) + '"]');
            if (tab) tab.click();
          }
        });
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && nav.classList.contains("open")) setNav(false);
      });
      window.addEventListener("resize", function () {
        if (window.innerWidth > 768 && nav.classList.contains("open")) setNav(false);
      });
    }

    /* Recently Used 1-click bar */
    var p = window.location.pathname.replace(/\.html$/, "");
    if (p.indexOf("/tools/") === 0) {
      var h1 = document.querySelector("h1");
      var title = h1 ? h1.textContent.trim() : document.title.split("—")[0].trim();
      try {
        var list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
        list = list.filter(function (x) { return x && x.href !== p; });
        list.unshift({ href: p, title: title });
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
      } catch (e) {}
    }
    var recentBar = document.querySelector("[data-recent-bar]");
    if (recentBar) {
      try {
        var rec = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
        if (rec.length) {
          recentBar.innerHTML = "<span>Recent:</span>" + rec.map(function (item) {
            var a = document.createElement("a");
            a.href = item.href;
            a.textContent = item.title;
            return a.outerHTML;
          }).join("");
          recentBar.classList.add("show");
        }
      } catch (e) {}
    }

    var hSearch = document.querySelector("[data-header-search]");
    if (hSearch) {
      hSearch.addEventListener("submit", function (e) {
        e.preventDefault();
        var inp = hSearch.querySelector("input");
        var q = inp ? inp.value.trim() : "";
        window.location.href = "/" + (q ? "?q=" + encodeURIComponent(q) : "");
      });
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "")) {
        var target = document.querySelector("[data-tool-filter]") || document.querySelector("[data-header-search] input");
        if (target) { e.preventDefault(); target.focus(); }
      }
    });

    /* Home 1-or-2-click Instant Launcher */
    var filterInput = document.querySelector("[data-tool-filter]");
    var searchWrap = filterInput ? filterInput.closest(".launcher-search") : null;
    var clearBtn = document.querySelector("[data-search-clear]");
    var cards = document.querySelectorAll("[data-tool-card]");
    var sections = document.querySelectorAll("[data-tool-section]");
    var noResults = document.querySelector("[data-no-results]");
    var tabs = document.querySelectorAll("[data-cat-tab]");
    var activeCat = "all";

    function applyFilter() {
      var term = filterInput ? filterInput.value.toLowerCase().trim() : "";
      if (searchWrap) searchWrap.classList.toggle("has-val", !!term);
      if (clearBtn) clearBtn.classList.toggle("show", !!term);
      var shown = 0;
      cards.forEach(function (card) {
        var cat = card.getAttribute("data-cat") || "";
        var catOk = activeCat === "all" || cat === activeCat;
        var hay = ((card.getAttribute("data-keywords") || "") + " " + card.textContent).toLowerCase();
        var ok = catOk && (!term || hay.indexOf(term) !== -1);
        card.style.display = ok ? "" : "none";
        if (ok) shown++;
      });
      sections.forEach(function (sec) {
        var cnt = sec.querySelectorAll('[data-tool-card]:not([style*="display: none"])').length;
        sec.style.display = cnt ? "" : "none";
      });
      if (noResults) noResults.style.display = shown === 0 ? "block" : "none";
    }

    if (tabs.length) {
      tabs.forEach(function (tab) {
        tab.addEventListener("click", function () {
          activeCat = tab.getAttribute("data-cat-tab") || "all";
          tabs.forEach(function (t) {
            var isAct = t === tab;
            t.classList.toggle("active", isAct);
            t.setAttribute("aria-selected", isAct ? "true" : "false");
          });
          applyFilter();
        });
      });
    }

    if (filterInput) {
      var params = new URLSearchParams(window.location.search);
      var q0 = params.get("q") || "";
      var cat0 = params.get("cat") || window.location.hash.replace("#", "");
      if (cat0 && ["text-tools", "developer-tools", "calculators"].indexOf(cat0) !== -1) {
        var matchTab = document.querySelector('[data-cat-tab="' + cat0 + '"]');
        if (matchTab) matchTab.click();
      }
      if (q0) { filterInput.value = q0; applyFilter(); }
      filterInput.addEventListener("input", applyFilter);
      filterInput.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          var first = document.querySelector('[data-tool-card]:not([style*="display: none"])');
          if (first && filterInput.value.trim()) {
            e.preventDefault();
            window.location.href = first.getAttribute("href");
          }
        }
      });
    }
    if (clearBtn && filterInput) {
      clearBtn.addEventListener("click", function () {
        filterInput.value = "";
        applyFilter();
        filterInput.focus();
      });
    }

    /* Copy-to-clipboard buttons */
    document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = document.querySelector(btn.getAttribute("data-copy-target"));
        if (!target || !navigator.clipboard) return;
        var text = "value" in target ? target.value : target.textContent;
        navigator.clipboard.writeText(text).then(function () {
          var fb = btn.parentElement && btn.parentElement.querySelector(".copy-feedback");
          if (fb) {
            fb.classList.add("show");
            setTimeout(function () { fb.classList.remove("show"); }, 1500);
          }
        }).catch(function () {});
      });
    });

    /* Auto-hide unfilled AdSense wrappers */
    var ads = document.querySelectorAll(".ad-slot ins.adsbygoogle");
    if (ads.length && typeof MutationObserver !== "undefined") {
      var syncAd = function (ins) {
        var slot = ins.closest(".ad-slot");
        if (!slot) return;
        var st = ins.getAttribute("data-ad-status");
        if (st === "unfilled") slot.classList.add("is-unfilled");
        else if (st === "filled") slot.classList.remove("is-unfilled");
      };
      var obs = new MutationObserver(function (muts) {
        muts.forEach(function (m) { syncAd(m.target); });
      });
      ads.forEach(function (ins) {
        syncAd(ins);
        obs.observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
      });
    }
  });
})();
