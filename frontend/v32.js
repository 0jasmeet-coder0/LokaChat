/* Coordinate the Home bottom navigation with the floating player. */
(() => {
  "use strict";
  const body = document.body;
  if (!body) return;
  const sync = () => body.classList.toggle("v32-mini-home", body.dataset.route === "home" && !!document.querySelector(".vplayer.mini"));
  const observer = new MutationObserver(sync);
  observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-route"] });
  window.addEventListener("hashchange", sync, { passive: true });
  window.addEventListener("resize", sync, { passive: true });
  sync();
})();
