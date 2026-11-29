// On web, expo-print ignores the HTML it is given and calls window.print(),
// which prints the app screen instead of the invoice. This prints the invoice
// HTML itself: its body is placed in a container that only shows in print,
// everything else on the page is hidden for print, and its CSS (including the
// @page size for A4 or 80mm thermal) applies only while printing.
//
// The invoice is printed from the main page rather than an iframe because
// Chrome on Android prints the whole top page when an iframe calls print().

const ROOT_ID = "ezbz-print-root";
const STYLE_ID = "ezbz-print-style";
const IMAGE_WAIT_MS = 3000;

function cleanup() {
  document.getElementById(ROOT_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
}

function waitForImages(container: HTMLElement): Promise<void> {
  const pending = Array.from(container.querySelectorAll("img")).filter((img) => !img.complete);
  if (pending.length === 0) return Promise.resolve();
  const loaded = Promise.all(
    pending.map(
      (img) =>
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        }),
    ),
  );
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, IMAGE_WAIT_MS));
  return Promise.race([loaded.then(() => undefined), timeout]);
}

export async function printHtmlOnWeb(html: string): Promise<void> {
  // A previous print's container stays (hidden on screen) until afterprint,
  // since mobile browsers return from print() before the dialog closes.
  cleanup();

  const parsed = new DOMParser().parseFromString(html, "text/html");
  const invoiceCss = Array.from(parsed.querySelectorAll("style"))
    .map((s) => s.textContent ?? "")
    .join("\n");

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @media screen { #${ROOT_ID} { display: none !important; } }
    @media print {
      body > *:not(#${ROOT_ID}) { display: none !important; }
      html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
      #${ROOT_ID} { display: block !important; }
      ${invoiceCss}
    }
  `;

  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.innerHTML = parsed.body.innerHTML;

  document.head.appendChild(style);
  document.body.appendChild(root);

  await waitForImages(root);

  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
}
