/* v32 final behavior layer: coordinate the Home bottom bar with the floating player. */
(() => {
  "use strict";
  const body = document.body;
  if (!body) return;
  const sync = () => {
    const route = body.dataset.route || "";
    const hasMini = !!document.querySelector(".vplayer.mini");
    body.classList.toggle("v32-mini-home", route === "home" && hasMini);
  };
  const observer = new MutationObserver(sync);
  observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-route"] });
  window.addEventListener("hashchange", sync, { passive: true });
  window.addEventListener("resize", sync, { passive: true });
  sync();
})();
