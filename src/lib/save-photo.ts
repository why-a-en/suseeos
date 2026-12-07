/**
 * Gets a product photo onto the phone so the Supplier can run it through a
 * shopping app's image search (docs/adr/0013-unsourced-and-buy-sheet.md).
 *
 * On phones this is the share sheet: "Save Image" puts it in Photos, or it
 * can go straight into an app. Where file sharing isn't supported (most
 * desktops) it downloads instead. Client-only.
 */
export type SaveOutcome = "shared" | "downloaded" | "dismissed";

async function fetchPhoto(url: string): Promise<Blob> {
  try {
    const direct = await fetch(url, { mode: "cors" });
    if (direct.ok) return await direct.blob();
  } catch {
    // R2 didn't allow a cross-origin read — fall through to our own copy.
  }
  const proxied = await fetch(`/api/photo?url=${encodeURIComponent(url)}`);
  if (!proxied.ok) throw new Error("Couldn't get the photo.");
  return proxied.blob();
}

function fileName(base: string, type: string): string {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "photo";
  const ext = type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
  return `${slug}.${ext}`;
}

export async function savePhoto(url: string, name: string): Promise<SaveOutcome> {
  const blob = await fetchPhoto(url);
  const file = new File([blob], fileName(name, blob.type), { type: blob.type || "image/jpeg" });

  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      // Closing the share sheet without picking anything isn't a failure.
      if (error instanceof DOMException && error.name === "AbortError") return "dismissed";
      throw error;
    }
  }

  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return "downloaded";
}
