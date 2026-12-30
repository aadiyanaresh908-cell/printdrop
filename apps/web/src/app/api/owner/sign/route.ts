import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import { NextResponse, type NextRequest } from "next/server";
import { formatINR } from "@printdrop/shared";
import { buildCustomerShopUrlInfo } from "@/lib/app-url";
import { jsonError } from "@/lib/api-utils";
import { getAuthenticatedOwner } from "@/lib/owner-auth";
import { getOwnerShopById } from "@/lib/store";

export async function GET(request: NextRequest) {
  const owner = await getAuthenticatedOwner();
  if (!owner) {
    return jsonError(401, "errors.unauthorized");
  }

  const shop = await getOwnerShopById(owner.shopId);
  if (!shop) {
    return jsonError(404, "customer.shopNotFoundTitle");
  }

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "http";
  const reqOrigin = host ? `${proto}://${host}` : new URL(request.url).origin;

  // Allow optional ?baseUrl= override (already displayed in Settings) or use priority order
  const urlInfo = buildCustomerShopUrlInfo(
    shop.slug,
    shop.publicBaseUrl,
    reqOrigin
  );

  const customerUrl = urlInfo.shopUrl;
  const qrPngBuffer = await QRCode.toBuffer(customerUrl, {
    width: 600,
    margin: 2,
    color: { dark: "#1B3848", light: "#F5EFEB" },
  });

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 595]);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);

  page.drawRectangle({ x: 0, y: 0, width: 420, height: 595, color: rgb(0.961, 0.937, 0.922) });
  page.drawRectangle({ x: 0, y: 490, width: 420, height: 105, color: rgb(0.106, 0.22, 0.282) });
  page.drawRectangle({ x: 0, y: 484, width: 420, height: 6, color: rgb(0.722, 0.345, 0.204) });

  page.drawText("PrintDrop", { x: 34, y: 548, size: 16, font: fontBold, color: rgb(0.788, 0.608, 0.427) });
  page.drawText(shop.name.slice(0, 34), { x: 34, y: 514, size: 22, font: fontBold, color: rgb(0.961, 0.937, 0.922) });
  page.drawText("Scan to print without WhatsApp", { x: 42, y: 438, size: 19, font: fontBold, color: rgb(0.106, 0.22, 0.282) });

  page.drawRectangle({
    x: 85,
    y: 175,
    width: 250,
    height: 245,
    color: rgb(0.98, 0.965, 0.949),
    borderColor: rgb(0.788, 0.608, 0.427),
    borderWidth: 2,
  });

  const qrImage = await pdf.embedPng(qrPngBuffer);
  page.drawImage(qrImage, { x: 100, y: 190, width: 220, height: 220 });

  if (shop.bwPricePaise > 0 || shop.colorPricePaise > 0) {
    const rateLine = `B&W ${formatINR(shop.bwPricePaise)}/pg   |   Color ${formatINR(shop.colorPricePaise)}/pg`;
    page.drawText(rateLine, { x: 108, y: 140, size: 13, font: fontBold, color: rgb(0.722, 0.345, 0.204) });
  }

  page.drawText("Your file is deleted right after printing.", {
    x: 84,
    y: 108,
    size: 12,
    font: fontBold,
    color: rgb(0.106, 0.22, 0.282),
  });

  page.drawText(customerUrl, { x: 34, y: 44, size: 9, font: fontRegular, color: rgb(0.36, 0.32, 0.3) });

  if (urlInfo.isLocalhost) {
    page.drawText("Note: localhost link only opens on this computer.", {
      x: 34,
      y: 26,
      size: 9,
      font: fontBold,
      color: rgb(0.42, 0.26, 0.09),
    });
  }

  const pdfBytes = await pdf.save();
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="printdrop-sign-${shop.slug}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
