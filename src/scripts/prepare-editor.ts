import { bindFocus } from "./focus";

export function prepareEditor(root: HTMLElement) {
  const focus = root.querySelector<HTMLButtonElement>("#focus")!;
  const temporary = root.querySelector<HTMLTextAreaElement>("#story")!;
  const title = root.querySelector<HTMLTextAreaElement>("#title")!;
  const status = root.querySelector<HTMLElement>("#saved")!;
  const header = status.parentElement!;
  let pending: Promise<void> | undefined;
  let ready = false;

  function load() {
    return pending ??= import("./editor").then(({ startEditor }) => {
      const focused = document.activeElement === temporary;
      const text = temporary.value;
      temporary.remove();
      startEditor(root, text, focused);
      ready = true;
    }).catch(() => {
      status.textContent = "Editor belum siap. Periksa koneksi lalu muat ulang.";
      pending = undefined;
    });
  }

  bindFocus(root, focus, active => {
    const label = active ? "Keluar mode fokus" : "Mode fokus";
    focus.querySelector("span")!.textContent = label;
    focus.title = label;
    focus.setAttribute("aria-label", label);
    (active ? root.querySelector(".metrics")! : header).append(status);
    if (active) {
      void load();
      root.querySelector<HTMLElement>("#story")!.focus({ preventScroll: true });
    }
  });
  root.addEventListener("focusin", load, { once: true });
  root.addEventListener("pointerdown", load, { once: true });
  const notice = root.querySelector<HTMLElement>("#next-submission");
  const publish = root.querySelector<HTMLButtonElement>("#publish")!;
  if (notice) {
    const deadline = Date.parse(notice.querySelector("time")!.dateTime);
    window.setTimeout(() => {
      publish.disabled = false;
      notice.textContent = "Anda sudah bisa mengirim kisah berikutnya.";
    }, Math.max(0, deadline - Date.now()));
  }
  title.addEventListener("keydown", event => {
    if (!ready && event.key === "Enter") {
      event.preventDefault();
      temporary.focus();
    }
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>("#preview, #publish, [data-command]")) {
    if (!button.dataset.command && !(button === publish && notice)) button.disabled = false;
    button.addEventListener("click", event => {
      if (ready) return;
      event.stopImmediatePropagation();
      void load().then(() => { if (ready) button.click(); });
    }, true);
  }
  try {
    if (root.dataset.auth || sessionStorage.getItem("novelled-draft:guest")
      || (root.dataset.author && sessionStorage.getItem("novelled-draft:" + root.dataset.author))) {
      status.textContent = "Memuat draf…";
      title.readOnly = temporary.readOnly = true;
      void load().finally(() => { title.readOnly = temporary.readOnly = false; });
    }
  } catch {
    void load();
  }
}
