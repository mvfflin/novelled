export function bindFocus(root: HTMLElement, toggle: HTMLButtonElement, onChange: (active: boolean) => void) {
  const muted: HTMLElement[] = [];
  let active = false;
  let scrollY = 0;

  function change(next: boolean) {
    if (active === next) return;
    active = next;
    if (active) {
      scrollY = window.scrollY;
      for (let node = root; node.parentElement && node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
            sibling.inert = true;
            muted.push(sibling);
          }
        }
      }
    } else {
      for (const node of muted.splice(0)) node.inert = false;
    }
    root.toggleAttribute("data-fullscreen", active);
    toggle.setAttribute("aria-pressed", String(active));
    onChange(active);
    if (!active) {
      toggle.focus({ preventScroll: true });
      window.scrollTo({ top: scrollY, behavior: "instant" });
    }
  }

  function leave() {
    change(false);
    if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
  }

  toggle.addEventListener("click", () => {
    if (active) return leave();
    change(true);
    // The fixed layout also covers mobile browsers that decline native fullscreen.
    if (document.fullscreenEnabled && root.requestFullscreen) {
      void root.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    }
  });
  document.addEventListener("fullscreenchange", () => {
    if (active && document.fullscreenElement !== root) change(false);
    else if (!active && document.fullscreenElement === root) leave();
  });
  document.addEventListener("keydown", event => {
    if (active && event.key === "Escape" && !root.querySelector("dialog[open]")) leave();
  });
}
