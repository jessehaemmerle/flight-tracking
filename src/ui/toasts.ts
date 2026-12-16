export interface ToastOptions {
  kind?: "info" | "alert";
  action?: { label: string; run: () => void };
  timeoutMs?: number;
}

export class Toasts {
  constructor(private el: HTMLElement) {}

  /** `html` must already be escaped. */
  show(html: string, opts: ToastOptions = {}) {
    const t = document.createElement("div");
    t.className = "toast";
    t.dataset.kind = opts.kind ?? "info";
    t.setAttribute("role", opts.kind === "alert" ? "alert" : "status");
    const p = document.createElement("p");
    p.innerHTML = html;
    t.append(p);
    if (opts.action) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = opts.action.label;
      b.addEventListener("click", () => {
        opts.action!.run();
        t.remove();
      });
      t.append(b);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Schließen";
    close.addEventListener("click", () => t.remove());
    t.append(close);
    this.el.prepend(t);
    while (this.el.children.length > 3) this.el.lastElementChild?.remove();
    setTimeout(() => t.remove(), opts.timeoutMs ?? (opts.kind === "alert" ? 20_000 : 4_000));
  }
}
