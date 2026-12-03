async function imageAsJpeg(file) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Gambar bukti pembayaran tidak dapat diproses.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);

    const jpeg = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Gambar bukti pembayaran tidak dapat dikonversi."));
      }, "image/jpeg", 0.96);
    });
    return jpeg.arrayBuffer();
  } finally {
    image.close();
  }
}

async function toProofPdf(file) {
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const signature = new TextDecoder().decode(header);
  if (signature.startsWith("%PDF-")) return new Blob([file], { type: "application/pdf" });

  const { PDFDocument, PageSizes } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const isPng = header[0] === 0x89 && signature.slice(1, 4) === "PNG";
  const image = isPng
    ? await pdf.embedPng(await file.arrayBuffer())
    : await pdf.embedJpg(await imageAsJpeg(file));

  const [width, height] = PageSizes.A4;
  const page = pdf.addPage(image.width > image.height ? [height, width] : [width, height]);
  const margin = 24;
  const size = image.scaleToFit(page.getWidth() - margin * 2, page.getHeight() - margin * 2);
  page.drawImage(image, {
    ...size,
    x: (page.getWidth() - size.width) / 2,
    y: (page.getHeight() - size.height) / 2,
  });
  return new Blob([await pdf.save()], { type: "application/pdf" });
}

export async function downloadPaymentProofPdf(proofUrl, orderNumber) {
  const response = await fetch(proofUrl);
  if (!response.ok) throw new Error("Berkas bukti pembayaran tidak dapat diakses.");
  const pdf = await toProofPdf(await response.blob());
  const reference = String(orderNumber || "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = `bukti-pembayaran-${reference || "pesanan"}.pdf`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
